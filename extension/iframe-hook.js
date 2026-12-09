// Hook executado dentro de iframes enquanto o PlayerModal está aberto, Watch Party ativo ou Audio Ducking ativo
(() => {
  if (window === window.top) return;
  if (window.__FF_IFRAME_HOOK_INSTALLED__) return;
  window.__FF_IFRAME_HOOK_INSTALLED__ = true;

  let playerOpen = false;
  let syncActive = false;
  let boundVideo = null;
  let suppressUntil = 0;
  let scanTimer = null;
  let progressTimer = null;
  let pauseTimer = null;
  let seekTimer = null;
  let observer = null;
  let observerDebounceTimer = null;

  let lastMetaSignature = '';
  let endingEmittedForSrc = '';
  let lastProgressEmitAt = 0;
  let pendingResumeTarget = null; // { time, applied }

  // Audio Ducking state
  let isDucked = false;
  let preDuckVolume = null;
  let duckRampTimer = null;

  let currentEnhancements = {
    boostPct: 100,
    nightMode: false,
    darkScene: false,
    playbackRate: 1,
    zoom219: false
  };

  // WebAudio chain por elemento de vídeo (inicializada sob demanda apenas se Boost > 100% ou Madrugada)
  let webAudioCtx = null;
  let webAudioSource = null;
  let webAudioCompressor = null;
  let webAudioGain = null;
  let webAudioVideoEl = null;

  const isActive = () => playerOpen || syncActive;

  const safeSendRuntime = (payload, callback = null) => {
    try {
      if (!chrome?.runtime?.id) return;
      if (callback) {
        chrome.runtime.sendMessage(payload, callback);
      } else {
        chrome.runtime.sendMessage(payload).catch(() => {});
      }
    } catch {
      // Ignore invalidated runtime
    }
  };

  const injectAccentStyle = () => {
    try {
      if (!document.head || document.getElementById('ff-plus-accent')) return;
      const style = document.createElement('style');
      style.id = 'ff-plus-accent';
      style.textContent = `
        :root { --ff-accent: #E50914; }
        video { accent-color: #E50914; }
        input[type="range"] { accent-color: #E50914; }
      `;
      document.head.appendChild(style);
    } catch {
      // Ignore style injection errors
    }
  };

  const removeAccentStyle = () => {
    try {
      const style = document.getElementById('ff-plus-accent');
      if (style) style.remove();
    } catch {
      // Ignore
    }
  };

  const getShadowRoot = (el) => {
    try {
      if (chrome?.dom?.openOrClosedShadowRoot) {
        return chrome.dom.openOrClosedShadowRoot(el);
      }
    } catch {
      // Fallback to open shadowRoot
    }
    return el.shadowRoot || null;
  };

  const collectVideos = (root, out = []) => {
    if (!root) return out;
    try {
      const direct = root.querySelectorAll('video');
      direct.forEach((v) => out.push(v));

      const allNodes = root.querySelectorAll('*');
      for (const el of allNodes) {
        const sr = getShadowRoot(el);
        if (sr) collectVideos(sr, out);
      }
    } catch {
      // Ignore closed/inaccessible nodes
    }
    return out;
  };

  const pickPrimaryVideo = () => {
    const videos = collectVideos(document);
    if (!videos.length) return null;

    let best = null;
    let bestScore = -1;
    for (const v of videos) {
      const rect = v.getBoundingClientRect();
      const area = rect.width * rect.height;
      let score = area;
      if (Number.isFinite(v.duration) && v.duration > 30) score += 200000;
      if (v.readyState >= 1) score += 50000;
      if (v.src || v.currentSrc || v.querySelector('source')) score += 10000;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  };

  const rampVideoVolume = (v, targetVol, durationMs = 260) => {
    if (!v) return;
    if (duckRampTimer) {
      clearInterval(duckRampTimer);
      duckRampTimer = null;
    }
    const clampedTarget = Math.max(0, Math.min(1, Number(targetVol)));
    const startVol = Math.max(0, Math.min(1, Number(v.volume ?? 1)));
    const steps = 10;
    const stepMs = Math.max(16, Math.round(durationMs / steps));
    let currentStep = 0;

    duckRampTimer = setInterval(() => {
      currentStep += 1;
      const ratio = Math.min(1, currentStep / steps);
      try {
        v.volume = Math.max(0, Math.min(1, startVol + (clampedTarget - startVol) * ratio));
      } catch {
        clearInterval(duckRampTimer);
        duckRampTimer = null;
        return;
      }
      if (currentStep >= steps) {
        clearInterval(duckRampTimer);
        duckRampTimer = null;
      }
    }, stepMs);
  };

  const restoreDuckVolumeImmediately = (v) => {
    if (duckRampTimer) {
      clearInterval(duckRampTimer);
      duckRampTimer = null;
    }
    if (isDucked && v && preDuckVolume !== null) {
      try {
        v.volume = Math.max(0, Math.min(1, preDuckVolume));
      } catch {
        // Ignore
      }
    }
    isDucked = false;
    preDuckVolume = null;
  };

  const applyDuckingState = (active, factor = 0.35) => {
    const v = boundVideo || pickPrimaryVideo();
    if (!v) return;

    if (active) {
      if (!isDucked) {
        preDuckVolume = Math.max(0, Math.min(1, Number(v.volume ?? 1)));
        isDucked = true;
      }
      const clampedFactor = Math.max(0.15, Math.min(0.7, Number(factor || 0.35)));
      const target = Math.max(0.05, (preDuckVolume ?? 1) * clampedFactor);
      rampVideoVolume(v, target, 240);
    } else if (isDucked) {
      const target = preDuckVolume ?? 1;
      isDucked = false;
      preDuckVolume = null;
      rampVideoVolume(v, target, 420);
    }
  };

  const emitVideoMeta = (v) => {
    if (!isActive() || !v) return;
    const width = Number(v.videoWidth || 0);
    const height = Number(v.videoHeight || 0);
    const duration = Number.isFinite(v.duration) ? Math.floor(v.duration) : 0;
    const sig = `${width}x${height}:${duration}`;
    if (sig === lastMetaSignature) return;
    if (width === 0 && height === 0 && duration === 0) return;

    lastMetaSignature = sig;
    safeSendRuntime({
      type: 'FF_VIDEO_META',
      videoWidth: width,
      videoHeight: height,
      duration: Number.isFinite(v.duration) ? v.duration : 0,
      currentTime: Number(v.currentTime || 0),
      paused: Boolean(v.paused)
    });
  };

  const emitProgress = (v, reason = 'tick') => {
    if (!playerOpen || !v) return;
    const duration = Number.isFinite(v.duration) ? v.duration : 0;
    const currentTime = Number(v.currentTime || 0);
    if (duration <= 30) return;

    safeSendRuntime({
      type: 'FF_VIDEO_PROGRESS',
      currentTime,
      duration,
      paused: Boolean(v.paused),
      reason,
      timestamp: Date.now()
    });
  };

  const checkEnding = (v) => {
    if (!playerOpen || !v) return;
    const duration = Number.isFinite(v.duration) ? v.duration : 0;
    const currentTime = Number(v.currentTime || 0);
    if (duration <= 60) return;

    const srcKey = v.currentSrc || v.src || `${Math.round(duration)}`;
    if (endingEmittedForSrc === srcKey) return;

    const remaining = duration - currentTime;
    if (v.ended || (remaining <= 30 && currentTime > 30)) {
      endingEmittedForSrc = srcKey;
      safeSendRuntime({
        type: 'FF_EPISODE_ENDING',
        currentTime,
        duration,
        remaining: Math.max(0, remaining)
      });
    }
  };

  const tryApplyPendingResume = (v) => {
    if (!v || !pendingResumeTarget || pendingResumeTarget.applied) return;
    if (v.readyState < 1 || !Number.isFinite(v.duration) || v.duration <= 60) return;

    const target = Number(pendingResumeTarget.time || 0);
    if (target <= 10 || target >= v.duration - 15) {
      pendingResumeTarget.applied = true;
      return;
    }

    if (Math.abs(Number(v.currentTime || 0) - target) <= 8) {
      pendingResumeTarget.applied = true;
      return;
    }

    try {
      suppressUntil = Date.now() + 1200;
      v.currentTime = target;
      pendingResumeTarget.applied = true;
      safeSendRuntime({ type: 'FF_RESUMED', resumedAt: target });
    } catch {
      // Retry on playing/loadedmetadata
    }
  };

  const canSafelyUseWebAudio = (v) => {
    const src = v?.currentSrc || v?.src || '';
    if (!src || src.startsWith('blob:') || src.startsWith('data:')) return true;
    if (v.crossOrigin) return true;
    try {
      const parsed = new URL(src, window.location.href);
      return parsed.origin === window.location.origin;
    } catch {
      return false;
    }
  };

  const cleanupWebAudio = () => {
    if (webAudioCtx) {
      webAudioCtx.close().catch(() => {});
    }
    webAudioCtx = null;
    webAudioSource = null;
    webAudioCompressor = null;
    webAudioGain = null;
    webAudioVideoEl = null;
  };

  const applyEnhancementsToVideo = (v, opts = currentEnhancements) => {
    if (!v) return;

    const rate = Number(opts.playbackRate || 1);
    if (Number.isFinite(rate)) {
      const clampedRate = Math.max(0.5, Math.min(2.5, rate));
      if (Math.abs(v.playbackRate - clampedRate) > 0.01) {
        try {
          v.playbackRate = clampedRate;
        } catch {
          // Ignore playbackRate error
        }
      }
    }

    v.style.filter = opts.darkScene ? 'brightness(1.3) contrast(1.12)' : '';
    v.style.objectFit = opts.zoom219 ? 'cover' : '';

    const boostPct = Number(opts.boostPct || 100);
    const nightMode = Boolean(opts.nightMode);
    const needsWebAudio = boostPct > 100 || nightMode || webAudioVideoEl === v;

    if (needsWebAudio) {
      if (webAudioVideoEl !== v) {
        if (!canSafelyUseWebAudio(v)) {
          safeSendRuntime({ type: 'FF_WEBAUDIO_UNSUPPORTED' });
          return;
        }
        cleanupWebAudio();
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            webAudioCtx = new AudioCtx();
            webAudioSource = webAudioCtx.createMediaElementSource(v);
            webAudioCompressor = webAudioCtx.createDynamicsCompressor();
            webAudioGain = webAudioCtx.createGain();
            webAudioSource.connect(webAudioCompressor);
            webAudioCompressor.connect(webAudioGain);
            webAudioGain.connect(webAudioCtx.destination);
            webAudioVideoEl = v;
          }
        } catch {
          cleanupWebAudio();
          safeSendRuntime({ type: 'FF_WEBAUDIO_UNSUPPORTED' });
          return;
        }
      }

      if (webAudioCtx && webAudioCtx.state === 'suspended') {
        webAudioCtx.resume().catch(() => {});
      }

      if (webAudioCompressor) {
        if (nightMode) {
          webAudioCompressor.threshold.value = -28;
          webAudioCompressor.knee.value = 24;
          webAudioCompressor.ratio.value = 10;
          webAudioCompressor.attack.value = 0.005;
          webAudioCompressor.release.value = 0.25;
        } else {
          webAudioCompressor.threshold.value = 0;
          webAudioCompressor.knee.value = 0;
          webAudioCompressor.ratio.value = 1;
        }
      }

      if (webAudioGain) {
        webAudioGain.gain.value = Math.max(1, Math.min(2, boostPct / 100));
      }
    }
  };

  const emitLocalEvent = (eventType, video) => {
    if (!syncActive || !video) return;
    if (Date.now() < suppressUntil) return;
    safeSendRuntime({
      type: 'FF_LOCAL_VIDEO_EVENT',
      eventType,
      paused: Boolean(video.paused),
      currentTime: Number(video.currentTime || 0),
      duration: Number.isFinite(video.duration) ? video.duration : 0,
      timestamp: Date.now()
    });
  };

  const detachVideo = () => {
    if (!boundVideo) return;
    restoreDuckVolumeImmediately(boundVideo);
    boundVideo.removeEventListener('play', onVideoPlay);
    boundVideo.removeEventListener('playing', onVideoPlaying);
    boundVideo.removeEventListener('pause', onVideoPause);
    boundVideo.removeEventListener('seeked', onVideoSeeked);
    boundVideo.removeEventListener('ended', onVideoEnded);
    boundVideo.removeEventListener('loadedmetadata', onVideoLoadedMetadata);
    boundVideo.removeEventListener('resize', onVideoResize);
    if (webAudioVideoEl === boundVideo) {
      cleanupWebAudio();
    }
    boundVideo = null;
    lastMetaSignature = '';
  };

  function onVideoLoadedMetadata() {
    if (!boundVideo) return;
    emitVideoMeta(boundVideo);
    tryApplyPendingResume(boundVideo);
    applyEnhancementsToVideo(boundVideo);
  }

  function onVideoResize() {
    if (!boundVideo) return;
    emitVideoMeta(boundVideo);
  }

  function onVideoPlaying() {
    if (!boundVideo) return;
    emitVideoMeta(boundVideo);
    tryApplyPendingResume(boundVideo);
    applyEnhancementsToVideo(boundVideo);
  }

  function onVideoPlay() {
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = null;
    }
    if (boundVideo) {
      emitVideoMeta(boundVideo);
      tryApplyPendingResume(boundVideo);
      applyEnhancementsToVideo(boundVideo);
    }
    emitLocalEvent('play', boundVideo);
  }

  function onVideoPause() {
    const v = boundVideo;
    if (!v || v.ended || v.seeking || v.readyState < 2) return;
    emitProgress(v, 'pause');
    if (pauseTimer) clearTimeout(pauseTimer);
    pauseTimer = setTimeout(() => {
      pauseTimer = null;
      if (boundVideo && boundVideo.paused && !boundVideo.ended && !boundVideo.seeking) {
        emitLocalEvent('pause', boundVideo);
      }
    }, 180);
  }

  function onVideoSeeked() {
    const v = boundVideo;
    if (!v || v.readyState < 1) return;
    checkEnding(v);
    if (seekTimer) clearTimeout(seekTimer);
    seekTimer = setTimeout(() => {
      seekTimer = null;
      if (boundVideo) emitLocalEvent('seeked', boundVideo);
    }, 220);
  }

  function onVideoEnded() {
    if (!boundVideo) return;
    emitProgress(boundVideo, 'ended');
    checkEnding(boundVideo);
  }

  const ensureVideoAttached = () => {
    if (!isActive()) return;
    if (boundVideo && !boundVideo.isConnected) {
      detachVideo();
    }
    const candidate = pickPrimaryVideo();
    if (candidate && candidate !== boundVideo) {
      detachVideo();
      boundVideo = candidate;
      boundVideo.addEventListener('play', onVideoPlay);
      boundVideo.addEventListener('playing', onVideoPlaying);
      boundVideo.addEventListener('pause', onVideoPause);
      boundVideo.addEventListener('seeked', onVideoSeeked);
      boundVideo.addEventListener('ended', onVideoEnded);
      boundVideo.addEventListener('loadedmetadata', onVideoLoadedMetadata);
      boundVideo.addEventListener('resize', onVideoResize);

      safeSendRuntime({
        type: 'FF_IFRAME_VIDEO_FOUND',
        paused: Boolean(boundVideo.paused),
        currentTime: Number(boundVideo.currentTime || 0),
        duration: Number.isFinite(boundVideo.duration) ? boundVideo.duration : 0
      });

      emitVideoMeta(boundVideo);
      tryApplyPendingResume(boundVideo);
      applyEnhancementsToVideo(boundVideo);
    }
  };

  const onProgressTimerTick = () => {
    if (!isActive()) return;
    ensureVideoAttached();
    const v = boundVideo;
    if (!v || v.readyState < 2 || !Number.isFinite(v.duration) || v.duration <= 30) return;

    emitVideoMeta(v);
    if (!v.paused) {
      checkEnding(v);
      const now = Date.now();
      if (now - lastProgressEmitAt >= 15000) {
        lastProgressEmitAt = now;
        emitProgress(v, 'tick');
      }
    }
  };

  const startWatching = () => {
    if (scanTimer) return;
    injectAccentStyle();
    ensureVideoAttached();
    scanTimer = setInterval(ensureVideoAttached, 900);
    progressTimer = setInterval(onProgressTimerTick, 2000);
    if (!observer && document.documentElement) {
      observer = new MutationObserver(() => {
        if (boundVideo && boundVideo.isConnected && boundVideo.readyState >= 1) return;
        if (observerDebounceTimer) return;
        observerDebounceTimer = setTimeout(() => {
          observerDebounceTimer = null;
          ensureVideoAttached();
        }, 250);
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  };

  const stopWatching = () => {
    if (scanTimer) {
      clearInterval(scanTimer);
      scanTimer = null;
    }
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = null;
    }
    if (seekTimer) {
      clearTimeout(seekTimer);
      seekTimer = null;
    }
    if (observerDebounceTimer) {
      clearTimeout(observerDebounceTimer);
      observerDebounceTimer = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    removeAccentStyle();
    detachVideo();
  };

  const syncWatchState = () => {
    if (isActive()) {
      startWatching();
    } else {
      pendingResumeTarget = null;
      endingEmittedForSrc = '';
      stopWatching();
    }
  };

  const applyRemote = (cmd) => {
    if (!syncActive) return;
    ensureVideoAttached();
    const v = boundVideo;
    if (!v) return;

    suppressUntil = Date.now() + 900;

    let targetTime = Number(cmd.currentTime || 0);
    if (!cmd.paused && cmd.updatedAt) {
      const driftCompensation = Math.max(0, Math.min(8, (Date.now() - cmd.updatedAt) / 1000));
      targetTime += driftCompensation;
    }

    const diff = Math.abs(Number(v.currentTime || 0) - targetTime);
    if (Number.isFinite(targetTime) && targetTime >= 0 && (cmd.forceSeek || diff > 1.6)) {
      try {
        v.currentTime = targetTime;
      } catch {
        // Ignore seek error before metadata loads
      }
    }

    if (cmd.paused) {
      if (!v.paused) {
        try {
          v.pause();
        } catch {
          // Ignore pause error
        }
      }
    } else if (v.paused) {
      v.play().catch((err) => {
        if (err?.name === 'NotAllowedError') {
          safeSendRuntime({ type: 'FF_AUTOPLAY_BLOCKED' });
        }
      });
    }
  };

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return false;

    if (msg.type === 'FF_TAB_STATE_CHANGED') {
      playerOpen = Boolean(msg.playerOpen);
      syncActive = Boolean(msg.syncActive);
      syncWatchState();
      return false;
    }

    if (msg.type === 'FF_SYNC_ACTIVE_CHANGED') {
      syncActive = Boolean(msg.active);
      syncWatchState();
      return false;
    }

    if (msg.type === 'FF_DUCK_MEDIA') {
      applyDuckingState(Boolean(msg.active), Number(msg.factor || 0.35));
      return false;
    }

    if (msg.type === 'FF_RESUME_SEEK') {
      const rawTime = Number(msg.currentTime || 0);
      if (rawTime >= 15) {
        pendingResumeTarget = { time: Math.max(0, rawTime - 5), applied: false };
        ensureVideoAttached();
        if (boundVideo) tryApplyPendingResume(boundVideo);
      }
      return false;
    }

    if (msg.type === 'FF_APPLY_ENHANCEMENTS') {
      currentEnhancements = {
        boostPct: Number(msg.boostPct ?? currentEnhancements.boostPct),
        nightMode: Boolean(msg.nightMode ?? currentEnhancements.nightMode),
        darkScene: Boolean(msg.darkScene ?? currentEnhancements.darkScene),
        playbackRate: Number(msg.playbackRate ?? currentEnhancements.playbackRate),
        zoom219: Boolean(msg.zoom219 ?? currentEnhancements.zoom219)
      };
      ensureVideoAttached();
      if (boundVideo) {
        applyEnhancementsToVideo(boundVideo, currentEnhancements);
        if (msg.requestPiP) {
          if (document.pictureInPictureElement) {
            document.exitPictureInPicture().catch(() => safeSendRuntime({ type: 'FF_PIP_ERROR' }));
          } else if (boundVideo.requestPictureInPicture) {
            boundVideo
              .requestPictureInPicture()
              .catch(() => safeSendRuntime({ type: 'FF_PIP_ERROR' }));
          } else {
            safeSendRuntime({ type: 'FF_PIP_ERROR' });
          }
        }
      }
      return false;
    }

    if (msg.type === 'FF_APPLY_REMOTE') {
      applyRemote(msg);
      return false;
    }

    if (msg.type === 'FF_QUERY_STATE' && syncActive) {
      ensureVideoAttached();
      if (boundVideo) {
        safeSendRuntime({
          type: 'FF_STATE_REPLY',
          paused: Boolean(boundVideo.paused),
          currentTime: Number(boundVideo.currentTime || 0),
          duration: Number.isFinite(boundVideo.duration) ? boundVideo.duration : 0,
          timestamp: Date.now()
        });
      }
      return false;
    }

    return false;
  });

  safeSendRuntime({ type: 'FF_IFRAME_HELLO' }, (res) => {
    if (chrome.runtime.lastError) return;
    if (res && (res.playerOpen || res.syncActive || res.active)) {
      playerOpen = Boolean(res.playerOpen);
      syncActive = Boolean(res.syncActive ?? res.active);
      syncWatchState();
    }
  });
})();

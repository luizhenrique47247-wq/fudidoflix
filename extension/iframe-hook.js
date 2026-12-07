// Hook executado dentro de iframes quando a aba do FudidoFlix ativa "Assistir Juntos"
(() => {
  if (window === window.top) return;

  let syncActive = false;
  let boundVideo = null;
  let suppressUntil = 0;
  let scanTimer = null;
  let pauseTimer = null;
  let seekTimer = null;
  let observer = null;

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
    boundVideo.removeEventListener('play', onVideoPlay);
    boundVideo.removeEventListener('pause', onVideoPause);
    boundVideo.removeEventListener('seeked', onVideoSeeked);
    boundVideo = null;
  };

  function onVideoPlay() {
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = null;
    }
    emitLocalEvent('play', boundVideo);
  }

  function onVideoPause() {
    const v = boundVideo;
    if (!v || v.ended || v.seeking || v.readyState < 2) return;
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
    if (seekTimer) clearTimeout(seekTimer);
    seekTimer = setTimeout(() => {
      seekTimer = null;
      if (boundVideo) emitLocalEvent('seeked', boundVideo);
    }, 220);
  }

  const ensureVideoAttached = () => {
    if (!syncActive) return;
    if (boundVideo && !boundVideo.isConnected) {
      detachVideo();
    }
    const candidate = pickPrimaryVideo();
    if (candidate && candidate !== boundVideo) {
      detachVideo();
      boundVideo = candidate;
      boundVideo.addEventListener('play', onVideoPlay);
      boundVideo.addEventListener('pause', onVideoPause);
      boundVideo.addEventListener('seeked', onVideoSeeked);
      safeSendRuntime({
        type: 'FF_IFRAME_VIDEO_FOUND',
        paused: Boolean(boundVideo.paused),
        currentTime: Number(boundVideo.currentTime || 0),
        duration: Number.isFinite(boundVideo.duration) ? boundVideo.duration : 0
      });
    }
  };

  const startWatching = () => {
    if (scanTimer) return;
    ensureVideoAttached();
    scanTimer = setInterval(ensureVideoAttached, 900);
    if (!observer && document.documentElement) {
      observer = new MutationObserver(() => ensureVideoAttached());
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  };

  const stopWatching = () => {
    if (scanTimer) {
      clearInterval(scanTimer);
      scanTimer = null;
    }
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = null;
    }
    if (seekTimer) {
      clearTimeout(seekTimer);
      seekTimer = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    detachVideo();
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

    if (msg.type === 'FF_SYNC_ACTIVE_CHANGED') {
      syncActive = Boolean(msg.active);
      if (syncActive) startWatching();
      else stopWatching();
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
    if (res && res.active) {
      syncActive = true;
      startWatching();
    }
  });
})();

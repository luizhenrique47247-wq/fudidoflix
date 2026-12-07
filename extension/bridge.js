// Ponte executada apenas nas abas do FudidoFlix e Cine Amor (frame 0)
(() => {
  const EXT_VERSION = '1.2.0';
  document.documentElement.dataset.fudidoFlixSyncExt = EXT_VERSION;

  let callKeepAliveActive = false;
  let keepAlivePort = null;
  let keepAliveTimer = null;

  const postToApp = (payload) => {
    window.postMessage({ source: 'FF_SYNC_EXT', ...payload }, '*');
  };

  const safeSendRuntime = (payload) => {
    try {
      if (!chrome?.runtime?.id) return;
      chrome.runtime.sendMessage(payload).catch(() => {});
    } catch {
      // Extension context invalidated after reload
    }
  };

  const stopKeepAlive = () => {
    callKeepAliveActive = false;
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer);
      keepAliveTimer = null;
    }
    if (keepAlivePort) {
      try {
        keepAlivePort.disconnect();
      } catch {
        // Ignore disconnect error
      }
      keepAlivePort = null;
    }
  };

  const ensureKeepAliveConnected = () => {
    if (!callKeepAliveActive) return;
    try {
      if (!chrome?.runtime?.id || keepAlivePort) return;
      const port = chrome.runtime.connect({ name: 'ff-call-keepalive' });
      keepAlivePort = port;
      port.onDisconnect.addListener(() => {
        if (keepAlivePort === port) keepAlivePort = null;
        if (callKeepAliveActive) {
          setTimeout(ensureKeepAliveConnected, 1000);
        }
      });
      if (!keepAliveTimer) {
        keepAliveTimer = setInterval(() => {
          if (!callKeepAliveActive) return;
          if (!keepAlivePort) {
            ensureKeepAliveConnected();
            return;
          }
          try {
            keepAlivePort.postMessage({ ping: Date.now() });
          } catch {
            keepAlivePort = null;
          }
        }, 25000);
      }
    } catch {
      // Ignore invalidated runtime
    }
  };

  const APP_TO_RUNTIME = new Set([
    'FF_SET_PLAYER_OPEN',
    'FF_SET_SYNC_ACTIVE',
    'FF_SET_POPUP_BLOCKER',
    'FF_APPLY_REMOTE',
    'FF_QUERY_STATE',
    'FF_RESUME_SEEK',
    'FF_APPLY_ENHANCEMENTS',
    'FF_CINE_CALL_STATE',
    'FF_CALL_SPEAKING'
  ]);

  const RUNTIME_TO_APP = new Set([
    'FF_LOCAL_VIDEO_EVENT',
    'FF_IFRAME_VIDEO_FOUND',
    'FF_AUTOPLAY_BLOCKED',
    'FF_STATE_REPLY',
    'FF_VIDEO_META',
    'FF_VIDEO_PROGRESS',
    'FF_EPISODE_ENDING',
    'FF_RESUMED',
    'FF_POPUP_BLOCKED',
    'FF_WEBAUDIO_UNSUPPORTED',
    'FF_PIP_ERROR',
    'FF_DUCK_MEDIA',
    'FF_SET_DUCKING'
  ]);

  postToApp({ type: 'FF_EXT_READY', version: EXT_VERSION });

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'FF_SYNC_APP') return;
    const msg = event.data;

    if (msg.type === 'FF_EXT_PING') {
      document.documentElement.dataset.fudidoFlixSyncExt = EXT_VERSION;
      postToApp({ type: 'FF_EXT_READY', version: EXT_VERSION });
      return;
    }

    if (msg.type === 'FF_CINE_CALL_STATE') {
      if (msg.inCall) {
        callKeepAliveActive = true;
        ensureKeepAliveConnected();
      } else {
        stopKeepAlive();
      }
    }

    if (APP_TO_RUNTIME.has(msg.type)) {
      safeSendRuntime(msg);
    }
  });

  window.addEventListener('pagehide', () => {
    if (callKeepAliveActive) {
      safeSendRuntime({ type: 'FF_CINE_CALL_STATE', inCall: false, isScreenSharing: false });
      stopKeepAlive();
    }
  });

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || !msg.type) return false;
      if (RUNTIME_TO_APP.has(msg.type)) {
        postToApp(msg);
      }
      return false;
    });
  } catch {
    // Ignore invalidated context
  }
})();

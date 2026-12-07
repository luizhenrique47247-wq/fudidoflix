// Ponte executada apenas na aba do FudidoFlix (frame 0)
(() => {
  const EXT_VERSION = '1.0.0';
  document.documentElement.dataset.fudidoFlixSyncExt = EXT_VERSION;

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

  // Avisa que a extensão está ativa assim que o DOM começar a carregar
  postToApp({ type: 'FF_EXT_READY', version: EXT_VERSION });

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'FF_SYNC_APP') return;
    const msg = event.data;

    if (msg.type === 'FF_EXT_PING') {
      document.documentElement.dataset.fudidoFlixSyncExt = EXT_VERSION;
      postToApp({ type: 'FF_EXT_READY', version: EXT_VERSION });
      return;
    }

    if (
      msg.type === 'FF_SET_SYNC_ACTIVE' ||
      msg.type === 'FF_APPLY_REMOTE' ||
      msg.type === 'FF_QUERY_STATE'
    ) {
      safeSendRuntime(msg);
    }
  });

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || !msg.type) return false;
      if (
        msg.type === 'FF_LOCAL_VIDEO_EVENT' ||
        msg.type === 'FF_IFRAME_VIDEO_FOUND' ||
        msg.type === 'FF_AUTOPLAY_BLOCKED' ||
        msg.type === 'FF_STATE_REPLY'
      ) {
        postToApp(msg);
      }
      return false;
    });
  } catch {
    // Ignore invalidated context
  }
})();

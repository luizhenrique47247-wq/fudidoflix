// Service Worker (Manifest V3) — Roteamento isolado por aba entre bridge.js e iframe-hook.js
const activeTabs = new Map();

chrome.tabs.onRemoved.addListener((tabId) => {
  activeTabs.delete(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url && !isFudidoOrigin(changeInfo.url)) {
    activeTabs.delete(tabId);
  }
});

function isFudidoOrigin(url) {
  if (!url) return false;
  return (
    url.startsWith('https://fudido-flix.web.app/') ||
    url.startsWith('https://fudido-flix.firebaseapp.com/') ||
    url.startsWith('http://localhost:5173/') ||
    url.startsWith('http://127.0.0.1:5173/')
  );
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = sender?.tab?.id;
  if (!tabId || !msg || !msg.type) return false;

  if (msg.type === 'FF_SET_SYNC_ACTIVE') {
    const active = Boolean(msg.active);
    activeTabs.set(tabId, active);
    chrome.tabs.sendMessage(tabId, { type: 'FF_SYNC_ACTIVE_CHANGED', active }).catch(() => {});
    sendResponse({ ok: true, active });
    return false;
  }

  if (msg.type === 'FF_IFRAME_HELLO') {
    sendResponse({ active: Boolean(activeTabs.get(tabId)) });
    return false;
  }

  // Comandos vindos da página do FudidoFlix (frame 0) -> todos os iframes da mesma aba
  if (msg.type === 'FF_APPLY_REMOTE' || msg.type === 'FF_QUERY_STATE') {
    chrome.tabs.sendMessage(tabId, msg).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }

  // Eventos vindos dos iframes -> estritamente para o frame principal (frameId: 0)
  if (
    msg.type === 'FF_LOCAL_VIDEO_EVENT' ||
    msg.type === 'FF_IFRAME_VIDEO_FOUND' ||
    msg.type === 'FF_AUTOPLAY_BLOCKED' ||
    msg.type === 'FF_STATE_REPLY'
  ) {
    chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }

  return false;
});

// Service Worker (Manifest V3) — Roteamento por aba, Anti-Popup, Anti-Sleep Cine Amor e Audio Ducking
const tabStates = new Map();
const pendingPopupTabs = new Map();
const keepAlivePorts = new Map();

function getTabState(tabId) {
  let st = tabStates.get(tabId);
  if (!st) {
    st = {
      playerOpen: false,
      syncActive: false,
      popupBlocker: true,
      inCall: false,
      isCineAmor: false,
      isScreenSharing: false,
      duckingEnabled: true
    };
    tabStates.set(tabId, st);
  }
  return st;
}

function isFudidoOrigin(url) {
  if (!url) return false;
  return (
    url.startsWith('https://fudido-flix.web.app/') ||
    url.startsWith('https://fudido-flix.firebaseapp.com/') ||
    url.startsWith('http://localhost:5173/') ||
    url.startsWith('http://127.0.0.1:5173/')
  );
}

function isCineAmorUrl(url) {
  if (!isFudidoOrigin(url)) return false;
  return /\/discord(?:\/|\?|#|$)/.test(url);
}

function isAllowedPopupUrl(url) {
  if (!url) return false;
  return (
    isFudidoOrigin(url) ||
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://')
  );
}

function clearPendingPopup(tabId) {
  const entry = pendingPopupTabs.get(tabId);
  if (entry?.timer) clearTimeout(entry.timer);
  if (entry?.cleanupTimer) clearTimeout(entry.cleanupTimer);
  pendingPopupTabs.delete(tabId);
}

function blockPopupTab(tabId, openerTabId, url) {
  clearPendingPopup(tabId);
  chrome.tabs.remove(tabId).catch(() => {});
  if (openerTabId) {
    chrome.tabs.update(openerTabId, { active: true }).catch(() => {});
    chrome.tabs
      .sendMessage(openerTabId, { type: 'FF_POPUP_BLOCKED', url: url || '' }, { frameId: 0 })
      .catch(() => {});
  }
}

function broadcastDuckToFudidoTabs(active, factor = 0.35) {
  chrome.tabs
    .query({})
    .then((tabs) => {
      for (const t of tabs) {
        if (!t?.id || !isFudidoOrigin(t.url) || isCineAmorUrl(t.url)) continue;
        chrome.tabs
          .sendMessage(t.id, {
            type: 'FF_DUCK_MEDIA',
            active: Boolean(active),
            factor: Number(factor || 0.35)
          })
          .catch(() => {});
      }
    })
    .catch(() => {});
}

async function resolveCineTabStatus() {
  const tabs = await chrome.tabs.query({}).catch(() => []);
  const cineTabs = tabs.filter((t) => t?.id && isCineAmorUrl(t.url));
  if (cineTabs.length === 0) {
    return {
      hasCineTab: false,
      cineTabId: null,
      inCall: false,
      isScreenSharing: false,
      duckingEnabled: true
    };
  }

  let chosen = cineTabs.find((t) => tabStates.get(t.id)?.inCall) || cineTabs[0];
  const st = tabStates.get(chosen.id);
  return {
    hasCineTab: true,
    cineTabId: chosen.id,
    inCall: Boolean(st?.inCall),
    isScreenSharing: Boolean(st?.isScreenSharing),
    duckingEnabled: st?.duckingEnabled !== false
  };
}

chrome.runtime.onConnect.addListener((port) => {
  if (!port || port.name !== 'ff-call-keepalive') return;
  const tabId = port.sender?.tab?.id;
  if (!tabId) return;

  keepAlivePorts.set(tabId, port);
  port.onMessage.addListener(() => {
    // Heartbeat keepalive ack while Cine Amor call is active
  });
  port.onDisconnect.addListener(() => {
    if (keepAlivePorts.get(tabId) === port) {
      keepAlivePorts.delete(tabId);
    }
  });
});

chrome.tabs.onCreated.addListener((tab) => {
  if (!tab?.id || !tab.openerTabId) return;
  const openerState = tabStates.get(tab.openerTabId);
  if (!openerState || !openerState.playerOpen || !openerState.popupBlocker) return;

  const initialUrl = tab.pendingUrl || tab.url || '';
  if (initialUrl && initialUrl !== 'about:blank') {
    if (!isAllowedPopupUrl(initialUrl)) {
      blockPopupTab(tab.id, tab.openerTabId, initialUrl);
    }
    return;
  }

  const popupTabId = tab.id;
  const openerTabId = tab.openerTabId;
  const timer = setTimeout(() => {
    const latestState = tabStates.get(openerTabId);
    if (!latestState || !latestState.playerOpen || !latestState.popupBlocker) {
      clearPendingPopup(popupTabId);
      return;
    }
    chrome.tabs
      .get(popupTabId)
      .then((currentTab) => {
        const currentUrl = currentTab?.pendingUrl || currentTab?.url || '';
        if (!currentUrl || currentUrl === 'about:blank' || !isAllowedPopupUrl(currentUrl)) {
          blockPopupTab(popupTabId, openerTabId, currentUrl || 'about:blank');
        } else {
          clearPendingPopup(popupTabId);
        }
      })
      .catch(() => {
        clearPendingPopup(popupTabId);
      });
  }, 600);

  const cleanupTimer = setTimeout(() => {
    clearPendingPopup(popupTabId);
  }, 3500);

  pendingPopupTabs.set(popupTabId, {
    openerTabId,
    createdAt: Date.now(),
    timer,
    cleanupTimer
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  const prev = tabStates.get(tabId);
  tabStates.delete(tabId);
  keepAlivePorts.delete(tabId);
  clearPendingPopup(tabId);
  if (prev?.inCall) {
    broadcastDuckToFudidoTabs(false);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) {
    const pending = pendingPopupTabs.get(tabId);
    if (pending) {
      const openerState = tabStates.get(pending.openerTabId);
      if (openerState?.playerOpen && openerState?.popupBlocker && !isAllowedPopupUrl(changeInfo.url)) {
        blockPopupTab(tabId, pending.openerTabId, changeInfo.url);
        return;
      }
      if (isAllowedPopupUrl(changeInfo.url)) {
        clearPendingPopup(tabId);
      }
    }

    if (tabStates.has(tabId) && !isFudidoOrigin(changeInfo.url)) {
      const prev = tabStates.get(tabId);
      tabStates.delete(tabId);
      if (prev?.inCall) {
        broadcastDuckToFudidoTabs(false);
      }
    }
  }
});

const APP_TO_IFRAME_TYPES = new Set([
  'FF_APPLY_REMOTE',
  'FF_QUERY_STATE',
  'FF_RESUME_SEEK',
  'FF_APPLY_ENHANCEMENTS'
]);

const IFRAME_TO_APP_TYPES = new Set([
  'FF_LOCAL_VIDEO_EVENT',
  'FF_IFRAME_VIDEO_FOUND',
  'FF_AUTOPLAY_BLOCKED',
  'FF_STATE_REPLY',
  'FF_VIDEO_META',
  'FF_VIDEO_PROGRESS',
  'FF_EPISODE_ENDING',
  'FF_RESUMED',
  'FF_WEBAUDIO_UNSUPPORTED',
  'FF_PIP_ERROR'
]);

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  // Mensagens vindas do Popup da Extensão (sem sender.tab)
  if (msg.type === 'FF_GET_CINE_STATUS') {
    resolveCineTabStatus().then((status) => sendResponse(status));
    return true;
  }

  if (msg.type === 'FF_TOGGLE_DUCKING_FROM_POPUP') {
    const consumerTabId = Number(msg.consumerTabId);
    const enabled = Boolean(msg.enabled);
    if (consumerTabId) {
      const st = getTabState(consumerTabId);
      st.duckingEnabled = enabled;
      if (!enabled) broadcastDuckToFudidoTabs(false);
      chrome.tabs
        .sendMessage(consumerTabId, { type: 'FF_SET_DUCKING', enabled }, { frameId: 0 })
        .catch(() => {});
    }
    sendResponse({ ok: true, enabled });
    return false;
  }

  const tabId = sender?.tab?.id;
  if (!tabId) return false;

  if (msg.type === 'FF_SET_PLAYER_OPEN') {
    const st = getTabState(tabId);
    st.playerOpen = Boolean(msg.open);
    if (typeof msg.popupBlocker === 'boolean') {
      st.popupBlocker = msg.popupBlocker;
    }
    chrome.tabs
      .sendMessage(tabId, {
        type: 'FF_TAB_STATE_CHANGED',
        playerOpen: st.playerOpen,
        syncActive: st.syncActive
      })
      .catch(() => {});
    sendResponse({ ok: true, playerOpen: st.playerOpen, syncActive: st.syncActive });
    return false;
  }

  if (msg.type === 'FF_SET_SYNC_ACTIVE') {
    const st = getTabState(tabId);
    st.syncActive = Boolean(msg.active);
    chrome.tabs
      .sendMessage(tabId, {
        type: 'FF_TAB_STATE_CHANGED',
        playerOpen: st.playerOpen,
        syncActive: st.syncActive
      })
      .catch(() => {});
    chrome.tabs
      .sendMessage(tabId, { type: 'FF_SYNC_ACTIVE_CHANGED', active: st.syncActive })
      .catch(() => {});
    sendResponse({ ok: true, active: st.syncActive });
    return false;
  }

  if (msg.type === 'FF_SET_POPUP_BLOCKER') {
    const st = getTabState(tabId);
    st.popupBlocker = Boolean(msg.enabled);
    sendResponse({ ok: true, popupBlocker: st.popupBlocker });
    return false;
  }

  if (msg.type === 'FF_CINE_CALL_STATE') {
    const st = getTabState(tabId);
    st.inCall = Boolean(msg.inCall);
    st.isCineAmor = true;
    st.isScreenSharing = Boolean(msg.isScreenSharing);
    if (typeof msg.duckingEnabled === 'boolean') {
      st.duckingEnabled = msg.duckingEnabled;
    }
    chrome.tabs.update(tabId, { autoDiscardable: !st.inCall }).catch(() => {});
    if (!st.inCall || !st.duckingEnabled) {
      broadcastDuckToFudidoTabs(false);
    }
    sendResponse({ ok: true, antiSleep: st.inCall });
    return false;
  }

  if (msg.type === 'FF_CALL_SPEAKING') {
    const st = getTabState(tabId);
    const shouldDuck = Boolean(msg.speaking) && Boolean(st.inCall) && msg.duckingEnabled !== false;
    broadcastDuckToFudidoTabs(shouldDuck, Number(msg.factor || 0.35));
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'FF_IFRAME_HELLO') {
    const st = tabStates.get(tabId);
    sendResponse({
      playerOpen: Boolean(st?.playerOpen),
      syncActive: Boolean(st?.syncActive),
      active: Boolean(st?.syncActive)
    });
    return false;
  }

  if (APP_TO_IFRAME_TYPES.has(msg.type)) {
    chrome.tabs.sendMessage(tabId, msg).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }

  if (IFRAME_TO_APP_TYPES.has(msg.type)) {
    chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }

  return false;
});

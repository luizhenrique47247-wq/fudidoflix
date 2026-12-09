// Service Worker (Manifest V3) — Roteamento por aba, Anti-Popup, Anti-Sleep Cine Amor, Audio Ducking e Injeção Sob Demanda
const tabStates = new Map();
const pendingPopupTabs = new Map();
const keepAlivePorts = new Map();
const SESSION_STATES_KEY = 'ff_tab_states';
let statesHydrated = false;
let hydratePromise = null;

function persistTabStates() {
  try {
    if (!chrome.storage?.session) return;
    const serialized = {};
    for (const [tid, st] of tabStates.entries()) {
      serialized[String(tid)] = st;
    }
    chrome.storage.session.set({ [SESSION_STATES_KEY]: serialized }).catch(() => {});
  } catch {
    // Ignore session storage errors
  }
}

function hydrateTabStates() {
  if (statesHydrated) return Promise.resolve();
  if (hydratePromise) return hydratePromise;
  if (!chrome.storage?.session) {
    statesHydrated = true;
    return Promise.resolve();
  }
  hydratePromise = chrome.storage.session
    .get(SESSION_STATES_KEY)
    .then((res) => {
      const saved = res?.[SESSION_STATES_KEY];
      if (saved && typeof saved === 'object') {
        for (const [tidStr, st] of Object.entries(saved)) {
          const tid = Number(tidStr);
          if (tid && st && !tabStates.has(tid)) {
            tabStates.set(tid, st);
          }
        }
      }
      statesHydrated = true;
    })
    .catch(() => {
      statesHydrated = true;
    });
  return hydratePromise;
}

hydrateTabStates();

function setupActionVisibility() {
  try {
    chrome.action?.disable?.();
  } catch {
    // Ignore if action API is unavailable
  }

  if (!chrome.declarativeContent?.onPageChanged) return;
  chrome.declarativeContent.onPageChanged.removeRules(undefined, () => {
    chrome.declarativeContent.onPageChanged.addRules([
      {
        conditions: [
          new chrome.declarativeContent.PageStateMatcher({
            pageUrl: { hostEquals: 'fudido-flix.web.app', schemes: ['https'] }
          }),
          new chrome.declarativeContent.PageStateMatcher({
            pageUrl: { hostEquals: 'fudido-flix.firebaseapp.com', schemes: ['https'] }
          }),
          new chrome.declarativeContent.PageStateMatcher({
            pageUrl: { hostEquals: 'localhost', ports: [5173], schemes: ['http'] }
          }),
          new chrome.declarativeContent.PageStateMatcher({
            pageUrl: { hostEquals: '127.0.0.1', ports: [5173], schemes: ['http'] }
          })
        ],
        actions: [new chrome.declarativeContent.ShowAction()]
      }
    ]);
  });
}

chrome.runtime.onInstalled.addListener(setupActionVisibility);
chrome.runtime.onStartup.addListener(setupActionVisibility);

function injectIframeHook(tabId, frameId = null) {
  const st = tabStates.get(tabId);
  if (!st || (!st.playerOpen && !st.syncActive)) return;

  const target =
    typeof frameId === 'number' ? { tabId, frameIds: [frameId] } : { tabId, allFrames: true };

  chrome.scripting
    ?.executeScript?.({
      target,
      files: ['iframe-hook.js']
    })
    ?.catch?.(() => {});
}

async function handleSubframeNavigation(details) {
  if (!details || details.frameId === 0) return;
  if (!details.url || (!details.url.startsWith('http://') && !details.url.startsWith('https://'))) {
    return;
  }
  await hydrateTabStates();
  const st = tabStates.get(details.tabId);
  if (!st || (!st.playerOpen && !st.syncActive)) return;
  injectIframeHook(details.tabId, details.frameId);
}

chrome.webNavigation?.onDOMContentLoaded?.addListener?.(handleSubframeNavigation);
chrome.webNavigation?.onCompleted?.addListener?.(handleSubframeNavigation);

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
  await hydrateTabStates();
  const tabs = await chrome.tabs.query({}).catch(() => []);
  const cineTabs = tabs.filter((t) => t?.id && isCineAmorUrl(t.url));
  if (cineTabs.length === 0) {
    return {
      hasCineTab: false,
      cineTabId: null,
      cineWindowId: null,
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
    cineWindowId: chosen.windowId ?? null,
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

async function inspectCreatedPopupTab(tab) {
  await hydrateTabStates();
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
    hydrateTabStates().then(() => {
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
}

chrome.tabs.onCreated.addListener((tab) => {
  if (!tab?.id || !tab.openerTabId) return;
  inspectCreatedPopupTab(tab);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await hydrateTabStates();
  const prev = tabStates.get(tabId);
  tabStates.delete(tabId);
  persistTabStates();
  keepAlivePorts.delete(tabId);
  clearPendingPopup(tabId);
  if (prev?.inCall) {
    broadcastDuckToFudidoTabs(false);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.url) {
    await hydrateTabStates();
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
      persistTabStates();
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
    hydrateTabStates().then(() => {
      if (consumerTabId) {
        const st = getTabState(consumerTabId);
        st.duckingEnabled = enabled;
        persistTabStates();
        if (!enabled) broadcastDuckToFudidoTabs(false);
        chrome.tabs
          .sendMessage(consumerTabId, { type: 'FF_SET_DUCKING', enabled }, { frameId: 0 })
          .catch(() => {});
      }
      sendResponse({ ok: true, enabled });
    });
    return true;
  }

  const tabId = sender?.tab?.id;
  if (!tabId) return false;

  if (msg.type === 'FF_SET_PLAYER_OPEN') {
    hydrateTabStates().then(() => {
      const st = getTabState(tabId);
      st.playerOpen = Boolean(msg.open);
      if (typeof msg.popupBlocker === 'boolean') {
        st.popupBlocker = msg.popupBlocker;
      }
      persistTabStates();
      if (st.playerOpen) {
        injectIframeHook(tabId);
      }
      chrome.tabs
        .sendMessage(tabId, {
          type: 'FF_TAB_STATE_CHANGED',
          playerOpen: st.playerOpen,
          syncActive: st.syncActive
        })
        .catch(() => {});
      sendResponse({ ok: true, playerOpen: st.playerOpen, syncActive: st.syncActive });
    });
    return true;
  }

  if (msg.type === 'FF_SET_SYNC_ACTIVE') {
    hydrateTabStates().then(() => {
      const st = getTabState(tabId);
      st.syncActive = Boolean(msg.active);
      persistTabStates();
      if (st.syncActive) {
        injectIframeHook(tabId);
      }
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
    });
    return true;
  }

  if (msg.type === 'FF_SET_POPUP_BLOCKER') {
    hydrateTabStates().then(() => {
      const st = getTabState(tabId);
      st.popupBlocker = Boolean(msg.enabled);
      persistTabStates();
      sendResponse({ ok: true, popupBlocker: st.popupBlocker });
    });
    return true;
  }

  if (msg.type === 'FF_CINE_CALL_STATE') {
    hydrateTabStates().then(() => {
      const st = getTabState(tabId);
      st.inCall = Boolean(msg.inCall);
      st.isCineAmor = true;
      st.isScreenSharing = Boolean(msg.isScreenSharing);
      if (typeof msg.duckingEnabled === 'boolean') {
        st.duckingEnabled = msg.duckingEnabled;
      }
      persistTabStates();
      chrome.tabs.update(tabId, { autoDiscardable: !st.inCall }).catch(() => {});
      if (!st.inCall || !st.duckingEnabled) {
        broadcastDuckToFudidoTabs(false);
      }
      sendResponse({ ok: true, antiSleep: st.inCall });
    });
    return true;
  }

  if (msg.type === 'FF_CALL_SPEAKING') {
    hydrateTabStates().then(() => {
      const st = getTabState(tabId);
      const shouldDuck =
        Boolean(msg.speaking) &&
        Boolean(st.inCall) &&
        st.duckingEnabled !== false &&
        msg.duckingEnabled !== false;
      broadcastDuckToFudidoTabs(shouldDuck, Number(msg.factor || 0.35));
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'FF_IFRAME_HELLO') {
    hydrateTabStates().then(() => {
      const st = tabStates.get(tabId);
      sendResponse({
        playerOpen: Boolean(st?.playerOpen),
        syncActive: Boolean(st?.syncActive),
        active: Boolean(st?.syncActive)
      });
    });
    return true;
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

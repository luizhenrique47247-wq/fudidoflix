import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';
import {
  getFirestore,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  deleteField
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  setPersistence,
  browserLocalPersistence
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';

// ============================================================================
// CONFIGURAÇÃO FIREBASE, ICE SERVERS, HYPERBEAM E MODO TESTE LOCALHOST
// ============================================================================
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAXpaUme6nz6uxlnHSB8BPFwgEMZkui58A',
  authDomain: 'fudido-flix.firebaseapp.com',
  projectId: 'fudido-flix',
  storageBucket: 'fudido-flix.firebasestorage.app',
  messagingSenderId: '567531221431',
  appId: '1:567531221431:web:16e997604d3ca8a83ff832'
};

const DATA_COLLECTION = 'fudidoflix_data';
const ADMIN_EMAIL = 'admin@fudidoflix.app';
const HYPERBEAM_DEFAULT_API_KEY = '';
const STALE_PEER_MS = 26000;
const HEARTBEAT_MS = 8000;
const TMDB_API_KEY = '04c35731a5ee918f014970082a0088b1';
const FIXED_ROOM_SLUG = 'meu-coracao';

const urlParams = new URLSearchParams(window.location.search);
const IS_LOCALHOST =
  window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const IS_LOOPBACK_TEST = IS_LOCALHOST && urlParams.get('testmode') === 'loopback';
const TEST_PEER_PARAM = (urlParams.get('peer') || '').replace(/[^a-zA-Z0-9_-]/g, '');

const RTC_CONFIG = {
  iceCandidatePoolSize: 6,
  iceServers: IS_LOOPBACK_TEST
    ? []
    : [
        {
          urls: [
            'stun:stun.l.google.com:19302',
            'stun:stun1.l.google.com:19302',
            'stun:stun2.l.google.com:19302',
            'stun:stun.cloudflare.com:3478'
          ]
        },
        {
          urls: 'turn:openrelay.metered.ca:80',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        },
        {
          urls: 'turn:openrelay.metered.ca:443',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        },
        {
          urls: 'turn:openrelay.metered.ca:443?transport=tcp',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        }
      ]
};

const fbApp = !getApps().length ? initializeApp(FIREBASE_CONFIG) : getApp();
const db = getFirestore(fbApp);
const auth = getAuth(fbApp);

// ============================================================================
// TRANSPORTE DE SINALIZAÇÃO DESACOPLADO (FIRESTORE / LOOPBACK LOCALHOST)
// ============================================================================
function createLoopbackTransport() {
  const CHANNEL_NAME = 'cine_amor_loopback_v3';
  const DELETE_SENTINEL = { __cineDeleteField: true };
  const docs = new Map();
  const listeners = new Map();
  const bc = new BroadcastChannel(CHANNEL_NAME);
  const mySenderTag = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const deepClone = (obj) => {
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(deepClone);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = deepClone(v);
    }
    return out;
  };

  const isPlainObj = (val) => val !== null && typeof val === 'object' && !Array.isArray(val);

  const applyDotAndMerge = (target, patch, merge = true) => {
    const base = merge && isPlainObj(target) ? deepClone(target) : {};
    for (const [rawKey, rawVal] of Object.entries(patch || {})) {
      if (rawKey.includes('.')) {
        const parts = rawKey.split('.');
        let cursor = base;
        for (let i = 0; i < parts.length - 1; i++) {
          if (!isPlainObj(cursor[parts[i]])) cursor[parts[i]] = {};
          cursor = cursor[parts[i]];
        }
        const leaf = parts[parts.length - 1];
        if (isPlainObj(rawVal) && rawVal.__cineDeleteField) {
          delete cursor[leaf];
        } else {
          cursor[leaf] = deepClone(rawVal);
        }
      } else if (isPlainObj(rawVal) && rawVal.__cineDeleteField) {
        delete base[rawKey];
      } else if (merge && isPlainObj(rawVal) && isPlainObj(base[rawKey])) {
        base[rawKey] = applyDotAndMerge(base[rawKey], rawVal, true);
      } else {
        base[rawKey] = deepClone(rawVal);
      }
    }
    return base;
  };

  const notify = (docKey) => {
    const set = listeners.get(docKey);
    if (!set) return;
    const raw = docs.get(docKey);
    const snap = {
      exists: () => raw !== undefined,
      data: () => (raw !== undefined ? deepClone(raw) : undefined)
    };
    set.forEach((fn) => {
      try {
        fn(snap);
      } catch (err) {
        console.warn('Loopback listener error:', err);
      }
    });
  };

  const applyRemoteOp = (docKey, value) => {
    if (value === undefined || value === null) {
      docs.delete(docKey);
    } else {
      docs.set(docKey, deepClone(value));
    }
    notify(docKey);
  };

  bc.onmessage = (ev) => {
    const msg = ev.data;
    if (!msg || msg.sender === mySenderTag) return;
    if (msg.kind === 'doc_update') {
      applyRemoteOp(msg.docKey, msg.value);
    } else if (msg.kind === 'sync_request') {
      const dump = [];
      docs.forEach((val, key) => dump.push([key, deepClone(val)]));
      if (dump.length > 0) {
        bc.postMessage({ kind: 'sync_snapshot', sender: mySenderTag, dump });
      }
    } else if (msg.kind === 'sync_snapshot' && Array.isArray(msg.dump)) {
      for (const [key, val] of msg.dump) {
        if (key.includes('_presence_') && isPlainObj(val?.peers) && isPlainObj(docs.get(key)?.peers)) {
          const merged = applyDotAndMerge(docs.get(key), val, true);
          applyRemoteOp(key, merged);
        } else if (!docs.has(key)) {
          applyRemoteOp(key, val);
        }
      }
    }
  };

  bc.postMessage({ kind: 'sync_request', sender: mySenderTag });

  return {
    isLoopback: true,
    deleteFieldSentinel: () => DELETE_SENTINEL,
    async setDoc(docKey, data, options = {}) {
      const next = applyDotAndMerge(docs.get(docKey), data, Boolean(options?.merge));
      docs.set(docKey, next);
      notify(docKey);
      bc.postMessage({ kind: 'doc_update', sender: mySenderTag, docKey, value: deepClone(next) });
    },
    async updateDoc(docKey, patch) {
      const cur = docs.get(docKey) || {};
      const next = applyDotAndMerge(cur, patch, true);
      docs.set(docKey, next);
      notify(docKey);
      bc.postMessage({ kind: 'doc_update', sender: mySenderTag, docKey, value: deepClone(next) });
    },
    async deleteDoc(docKey) {
      docs.delete(docKey);
      notify(docKey);
      bc.postMessage({ kind: 'doc_update', sender: mySenderTag, docKey, value: null });
    },
    onSnapshot(docKey, onNext) {
      if (!listeners.has(docKey)) listeners.set(docKey, new Set());
      listeners.get(docKey).add(onNext);
      queueMicrotask(() => {
        const raw = docs.get(docKey);
        onNext({
          exists: () => raw !== undefined,
          data: () => (raw !== undefined ? deepClone(raw) : undefined)
        });
      });
      return () => {
        const set = listeners.get(docKey);
        if (set) {
          set.delete(onNext);
          if (set.size === 0) listeners.delete(docKey);
        }
      };
    }
  };
}

function createFirestoreTransport() {
  return {
    isLoopback: false,
    deleteFieldSentinel: () => deleteField(),
    setDoc(docKey, data, options) {
      return setDoc(doc(db, DATA_COLLECTION, docKey), data, options);
    },
    updateDoc(docKey, patch) {
      return updateDoc(doc(db, DATA_COLLECTION, docKey), patch);
    },
    deleteDoc(docKey) {
      return deleteDoc(doc(db, DATA_COLLECTION, docKey));
    },
    onSnapshot(docKey, onNext, onErr) {
      return onSnapshot(doc(db, DATA_COLLECTION, docKey), onNext, onErr);
    }
  };
}

const transport = IS_LOOPBACK_TEST ? createLoopbackTransport() : createFirestoreTransport();

// Documentos isolados no Firestore para eliminar corridas de heartbeat vs SDP
const presenceDocKey = () => `cine_amor_presence_${FIXED_ROOM_SLUG}`;
const callOfferDocKey = () => `cine_amor_call_offer_${FIXED_ROOM_SLUG}`;
const callAnswerDocKey = () => `cine_amor_call_answer_${FIXED_ROOM_SLUG}`;
const screenTxDocKey = () => `cine_amor_screen_tx_${FIXED_ROOM_SLUG}`;
const screenRxDocKey = () => `cine_amor_screen_rx_${FIXED_ROOM_SLUG}`;

// ============================================================================
// PERFIL PADRÃO INTEGRADO AO FUDIDOFLIX
// ============================================================================
function getFudidoFlixActiveProfile() {
  try {
    const activeId = sessionStorage.getItem('fudidoFlixActiveProfileId');
    const profiles = JSON.parse(localStorage.getItem('fudidoFlixProfiles') || '[]');
    if (activeId && Array.isArray(profiles)) {
      return profiles.find((p) => p.id === activeId) || null;
    }
  } catch {
    // Ignore storage read error
  }
  return null;
}

function generateFreshPeerId() {
  const rand = Math.random().toString(36).slice(2, 7);
  const stamp = Date.now().toString(36);
  if (IS_LOOPBACK_TEST && TEST_PEER_PARAM) {
    return `test_${TEST_PEER_PARAM}_${stamp}_${rand}`;
  }
  return `p_${stamp}_${rand}`;
}

const ffProfile = getFudidoFlixActiveProfile();
const savedName = IS_LOOPBACK_TEST ? null : localStorage.getItem('cinema_user_name');
const savedAvatar = IS_LOOPBACK_TEST ? null : localStorage.getItem('cinema_avatar_url');

const initialDisplayName = (() => {
  if (IS_LOOPBACK_TEST && TEST_PEER_PARAM) {
    return TEST_PEER_PARAM.charAt(0).toUpperCase() + TEST_PEER_PARAM.slice(1);
  }
  return savedName !== null ? savedName : ffProfile?.name || '';
})();

// ============================================================================
// ESTADO GLOBAL (DUAL PEERCONNECTION: callPc + screenPc)
// ============================================================================
const state = {
  user: {
    id: generateFreshPeerId(),
    customName: initialDisplayName,
    avatarUrl: savedAvatar !== null ? savedAvatar : ffProfile?.avatar || '',
    color: (!IS_LOOPBACK_TEST && localStorage.getItem('cinema_user_color')) || '#e50914',
    room: FIXED_ROOM_SLUG
  },

  inCall: false,
  joinedAt: null,
  assignedRole: 'Usuário 1',

  // Local media flags
  isMuted: false,
  isDeafened: false,
  isCameraOn: false,
  isScreenSharing: false,
  hasScreenAudio: false,
  screenQuality: (!IS_LOOPBACK_TEST && localStorage.getItem('cinema_screen_quality')) || 'hd',
  isVirtualBrowserActive: false,
  virtualBrowserEmbedUrl: null,
  virtualBrowserSessionId: null,
  isSpeaking: false,
  isAlarmPlaying: false,
  pinnedUser: null,
  chatOpen: false,
  unreadChatCount: 0,

  // Volumes & Devices
  movieVolume: IS_LOOPBACK_TEST ? 100 : Number(localStorage.getItem('cinema_movie_vol') ?? 100),
  partnerVoiceVolume: IS_LOOPBACK_TEST ? 100 : Number(localStorage.getItem('cinema_voice_vol') ?? 100),
  selectedMicId: (!IS_LOOPBACK_TEST && localStorage.getItem('cinema_mic_id')) || '',
  selectedCamId: (!IS_LOOPBACK_TEST && localStorage.getItem('cinema_cam_id')) || '',
  selectedSpeakerId: (!IS_LOOPBACK_TEST && localStorage.getItem('cinema_speaker_id')) || '',
  mutedByDeafen: false,

  // Extensão Plus: Audio Ducking e Anti-Sleep
  extReady: Boolean(typeof document !== 'undefined' && document.documentElement.dataset.fudidoFlixSyncExt),
  audioDucking: IS_LOOPBACK_TEST ? true : localStorage.getItem('cinema_audio_ducking') !== 'false',
  remoteSpeakingDc: false,
  remoteSpeakingAudio: false,
  remoteSpeechAnalyserStop: null,
  duckingActive: false,

  // Media streams
  localMicStream: null,
  localCamStream: null,
  localScreenStream: null,
  precheckStream: null,
  precheckActive: false,

  // Received remote tracks (isolados por PC: callPc -> mic/cam, screenPc -> screenVideo/screenAudio)
  remoteTracks: { mic: null, cam: null, screenVideo: null, screenAudio: null },

  // Connection 1: callPc (Voz + Câmera + DataChannel via sessão determinística Offerer/Answerer)
  callPc: null,
  callRole: null, // 'offerer' | 'answerer' | null
  currentCallId: null,
  dataChannel: null,
  callSenders: { mic: null, cam: null },
  callTransceivers: { audio: null, video: null },
  callRemotePeerId: null,
  callRemoteWantsVideo: false,
  callRenegSeq: 0,
  handledOfferRenegSeq: 0,
  handledRenegReqSeq: 0,
  handledReconnectReqSeq: 0,
  answererRenegReqSeq: 0,
  answererReconnectReqSeq: 0,
  callPendingReneg: false,
  callPendingIceRestart: false,
  callIceRestartAttempted: false,
  callFullReconnectAttempts: 0,
  callIceGen: 1,
  callRemoteIceGen: 0,
  callLocalIceCandidates: [],
  callPendingRemoteCandidates: [],
  callAddedRemoteCandidates: new Set(),
  callIceFlushTimer: null,
  callIceDisconnectTimer: null,
  callIceFailTimer: null,
  callSignalingChain: Promise.resolve(),
  callSignalUnsub: null,

  // Connection 2: screenPc (Transmissão de Tela Dedicada Broadcaster -> Viewer)
  screenPc: null,
  screenRole: null, // 'broadcaster' | 'viewer' | null
  currentScreenId: null,
  screenTargetViewerId: null,
  screenVideoSender: null,
  screenRetryCount: 0,
  screenRetryTimer: null,
  screenLocalCandidates: [],
  screenAddedRemoteCandidates: new Set(),
  screenPendingRemoteCandidates: [],
  screenIceFlushTimer: null,
  screenSignalingChain: Promise.resolve(),
  screenTxUnsub: null,
  screenRxUnsub: null,
  screenLiveMetrics: null,

  // Presence & Room Listeners
  presenceUnsub: null,
  firebaseReady: false,
  lobbyPeers: {},
  remotePeerId: null,
  remotePeer: null,
  heartbeatInterval: null,
  callTimerInterval: null,
  callStartTime: null,
  statsInterval: null,
  pingInterval: null,
  lastRttMs: null,
  lastRouteType: '—',

  // WebAudio
  audioCtx: null,
  micAnalyserStop: null,
  voiceBoostSource: null,
  voiceBoostGain: null,
  alarmOscillators: [],
  alarmGainNode: null,
  alarmStopTimeout: null,
  alarmLoopTimers: [],

  // Synthetic stream cleanup refs (loopback QA only)
  syntheticStops: new Map(),
  runtimeErrors: []
};

if (IS_LOOPBACK_TEST) {
  window.addEventListener('error', (ev) => {
    state.runtimeErrors.push(String(ev.message || ev.error || 'Unknown error'));
  });
  window.addEventListener('unhandledrejection', (ev) => {
    state.runtimeErrors.push(String(ev.reason || 'Unhandled rejection'));
  });
}

// ============================================================================
// ELEMENTOS DOM
// ============================================================================
const $ = (id) => document.getElementById(id);

const el = {
  ambientBackdropImg: $('ambientBackdropImg'),
  audioUnlockBanner: $('audioUnlockBanner'),
  unlockAudioBtn: $('unlockAudioBtn'),
  antiSleepBadge: $('antiSleepBadge'),
  duckingToggleBtn: $('duckingToggleBtn'),
  signalingDot: $('signalingDot'),
  rtcStatusPill: $('rtcStatusPill'),
  rtcDot: $('rtcDot'),
  rtcStatusText: $('rtcStatusText'),
  callTimerBadge: $('callTimerBadge'),
  callTimerDigits: $('callTimerDigits'),
  openChatBtn: $('openChatBtn'),
  chatUnreadDot: $('chatUnreadDot'),
  openDevicesBtn: $('openDevicesBtn'),
  openProfileBtn: $('openProfileBtn'),
  topbarMyAvatar: $('topbarMyAvatar'),

  lobbySection: $('lobbySection'),
  lobbyRoomBadge: $('lobbyRoomBadge'),
  lobbyEditProfileBtn: $('lobbyEditProfileBtn'),
  lobbyMyAvatar: $('lobbyMyAvatar'),
  lobbyMyName: $('lobbyMyName'),
  lobbyHerAvatar: $('lobbyHerAvatar'),
  lobbyHerName: $('lobbyHerName'),
  herStatusDot: $('herStatusDot'),
  lobbyHerStatusText: $('lobbyHerStatusText'),
  precheckMicBtn: $('precheckMicBtn'),
  precheckMicLabel: $('precheckMicLabel'),
  precheckVuFill: $('precheckVuFill'),
  lobbyDeviceSettingsBtn: $('lobbyDeviceSettingsBtn'),
  enterCallBtn: $('enterCallBtn'),

  callGrid: $('callGrid'),
  mainStageSlot: $('mainStageSlot'),
  mainCinemaScreen: $('mainCinemaScreen'),
  screenVideo: $('screenVideo'),
  screenLivePill: $('screenLivePill'),
  screenLiveLabel: $('screenLiveLabel'),
  screenAudioTag: $('screenAudioTag'),
  fixScreenAudioBtn: $('fixScreenAudioBtn'),
  reactionsLayer: $('reactionsLayer'),
  virtualBrowserWrapper: $('virtualBrowserWrapper'),
  virtualBrowserIframe: $('virtualBrowserIframe'),
  closeVirtualBrowserBtn: $('closeVirtualBrowserBtn'),
  projectorStandby: $('projectorStandby'),
  standbyQualityGroup: $('standbyQualityGroup'),
  standbyScreenShareBtn: $('standbyScreenShareBtn'),
  standbyVirtualBrowserBtn: $('standbyVirtualBrowserBtn'),
  movieVolumeSlider: $('movieVolumeSlider'),
  movieVolPct: $('movieVolPct'),
  screenFullscreenBtn: $('screenFullscreenBtn'),
  screenExitFullscreenBtn: $('screenExitFullscreenBtn'),

  remoteSlot: $('remoteSlot'),
  remoteCamSlot: $('remoteCamSlot'),
  remoteCamVideo: $('remoteCamVideo'),
  remoteAvatarPlaceholder: $('remoteAvatarPlaceholder'),
  remoteBigAvatar: $('remoteBigAvatar'),
  remoteMetaName: $('remoteMetaName'),
  remoteMutedBadge: $('remoteMutedBadge'),
  partnerVoiceSlider: $('partnerVoiceSlider'),
  partnerVoicePct: $('partnerVoicePct'),
  waitingPartnerCard: $('waitingPartnerCard'),

  localSlot: $('localSlot'),
  localTile: $('localTile'),
  localVideo: $('localVideo'),
  localAvatarPlaceholder: $('localAvatarPlaceholder'),
  localBigAvatar: $('localBigAvatar'),
  localMetaName: $('localMetaName'),
  localMutedBadge: $('localMutedBadge'),
  activeMicVuFill: $('activeMicVuFill'),

  chatPanel: $('chatPanel'),
  closeChatBtn: $('closeChatBtn'),
  chatMessages: $('chatMessages'),
  chatForm: $('chatForm'),
  chatInput: $('chatInput'),

  remoteMicAudio: $('remoteMicAudio'),
  remoteScreenAudio: $('remoteScreenAudio'),

  toggleMicBtn: $('toggleMicBtn'),
  toggleDeafenBtn: $('toggleDeafenBtn'),
  toggleCameraBtn: $('toggleCameraBtn'),
  toggleScreenBtn: $('toggleScreenBtn'),
  screenBtnLabel: $('screenBtnLabel'),
  quickReactionsBar: $('quickReactionsBar'),
  wakeUpBtn: $('wakeUpBtn'),
  wakeUpBtnLabel: $('wakeUpBtnLabel'),
  disconnectBtn: $('disconnectBtn'),

  projectionChoiceModal: $('projectionChoiceModal'),
  closeProjectionChoiceModal: $('closeProjectionChoiceModal'),
  screenQualityGroup: $('screenQualityGroup'),
  chooseScreenShareCard: $('chooseScreenShareCard'),
  chooseVirtualBrowserCard: $('chooseVirtualBrowserCard'),

  hyperbeamConfigModal: $('hyperbeamConfigModal'),
  closeHyperbeamModal: $('closeHyperbeamModal'),
  cancelHyperbeamBtn: $('cancelHyperbeamBtn'),
  startHyperbeamBtn: $('startHyperbeamBtn'),
  hbApiKeyInput: $('hbApiKeyInput'),
  hbEmbedUrlInput: $('hbEmbedUrlInput'),

  devicesModal: $('devicesModal'),
  closeDevicesModal: $('closeDevicesModal'),
  closeDevicesOkBtn: $('closeDevicesOkBtn'),
  micSelect: $('micSelect'),
  camSelect: $('camSelect'),
  speakerSelect: $('speakerSelect'),
  reconnectPeerBtn: $('reconnectPeerBtn'),
  diagFirebase: $('diagFirebase'),
  diagIce: $('diagIce'),
  diagRtt: $('diagRtt'),
  diagSlot0: $('diagSlot0'),
  diagSlot1: $('diagSlot1'),
  diagSlot2: $('diagSlot2'),
  diagSlot3: $('diagSlot3'),
  diagRoute: $('diagRoute'),

  profileModal: $('profileModal'),
  closeProfileModal: $('closeProfileModal'),
  cancelProfileBtn: $('cancelProfileBtn'),
  saveProfileBtn: $('saveProfileBtn'),
  usernameInput: $('usernameInput'),
  avatarUrlInput: $('avatarUrlInput'),
  colorPickerGrid: $('colorPickerGrid'),

  authUnlockModal: $('authUnlockModal'),
  cinePasswordInput: $('cinePasswordInput'),
  cineAuthError: $('cineAuthError'),
  unlockRoomSubmitBtn: $('unlockRoomSubmitBtn'),

  toast: $('toast')
};

// ============================================================================
// UTILITÁRIOS DE UI E ÁUDIO
// ============================================================================
let toastTimer = null;
function showToast(msg) {
  if (!el.toast) return;
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 3800);
}

async function applySpeakerSink(deviceId = state.selectedSpeakerId) {
  if (!deviceId) return;
  for (const aud of [el.remoteMicAudio, el.remoteScreenAudio]) {
    if (aud && typeof aud.setSinkId === 'function') {
      try {
        await aud.setSinkId(deviceId);
      } catch {
        // Ignore sink switch errors
      }
    }
  }
  if (state.audioCtx && typeof state.audioCtx.setSinkId === 'function') {
    try {
      await state.audioCtx.setSinkId(deviceId);
    } catch {
      // Ignore AudioContext sink errors
    }
  }
}

function getAudioCtx() {
  if (!state.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      state.audioCtx = new Ctx();
      if (state.selectedSpeakerId && typeof state.audioCtx.setSinkId === 'function') {
        state.audioCtx.setSinkId(state.selectedSpeakerId).catch(() => {});
      }
    }
  }
  if (state.audioCtx && state.audioCtx.state === 'suspended') {
    state.audioCtx.resume().catch(() => {});
  }
  return state.audioCtx;
}

function playSfx(type) {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const playTone = (freqStart, freqEnd, dur, delay = 0, wave = 'sine', vol = 0.08) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freqStart, now + delay);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, now + delay + dur);
      }
      gain.gain.setValueAtTime(vol, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    if (type === 'join') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, f, 0.28, i * 0.07));
    } else if (type === 'leave') {
      [783.99, 587.33, 440].forEach((f, i) => playTone(f, f, 0.26, i * 0.08));
    } else if (type === 'mute') {
      playTone(340, 170, 0.08, 0, 'triangle', 0.09);
    } else if (type === 'unmute') {
      playTone(260, 580, 0.09, 0, 'triangle', 0.09);
    } else if (type === 'screen_on') {
      [523.25, 783.99].forEach((f, i) => playTone(f, f, 0.25, i * 0.06));
    } else if (type === 'screen_off') {
      playTone(540, 240, 0.11, 0, 'triangle', 0.08);
    } else if (type === 'click') {
      playTone(880, 880, 0.035, 0, 'sine', 0.045);
    }
  } catch {
    // Ignore audio context errors before gesture
  }
}

function playAlarmSound() {
  if (state.isAlarmPlaying) return;
  state.isAlarmPlaying = true;
  if (el.wakeUpBtn) el.wakeUpBtn.classList.add('ringing');
  if (el.wakeUpBtnLabel) el.wakeUpBtnLabel.textContent = 'PARAR!';

  try {
    const ctx = getAudioCtx();
    if (!ctx) return;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.75, ctx.currentTime);
    masterGain.connect(ctx.destination);
    state.alarmGainNode = masterGain;

    const siren1 = ctx.createOscillator();
    siren1.type = 'sawtooth';
    siren1.frequency.setValueAtTime(520, ctx.currentTime);
    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.45, ctx.currentTime);
    siren1.connect(g1).connect(masterGain);
    siren1.start();

    const sweep = () => {
      if (!state.isAlarmPlaying) return;
      const t = ctx.currentTime;
      siren1.frequency.linearRampToValueAtTime(1180, t + 0.45);
      siren1.frequency.linearRampToValueAtTime(520, t + 0.9);
      state.alarmLoopTimers.push(setTimeout(sweep, 900));
    };
    sweep();

    const beep = ctx.createOscillator();
    beep.type = 'square';
    beep.frequency.setValueAtTime(1500, ctx.currentTime);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0, ctx.currentTime);
    beep.connect(bg).connect(masterGain);
    beep.start();

    const pulse = () => {
      if (!state.isAlarmPlaying) return;
      const t = ctx.currentTime;
      bg.gain.linearRampToValueAtTime(0.28, t + 0.05);
      bg.gain.linearRampToValueAtTime(0, t + 0.14);
      state.alarmLoopTimers.push(setTimeout(pulse, 240));
    };
    pulse();

    state.alarmOscillators = [siren1, beep];
    state.alarmStopTimeout = setTimeout(stopAlarmSound, 10000);
  } catch (err) {
    console.warn('Erro no alarme:', err);
    stopAlarmSound();
  }
}

function stopAlarmSound() {
  state.isAlarmPlaying = false;
  state.alarmLoopTimers.forEach((id) => clearTimeout(id));
  state.alarmLoopTimers = [];
  if (state.alarmStopTimeout) {
    clearTimeout(state.alarmStopTimeout);
    state.alarmStopTimeout = null;
  }
  state.alarmOscillators.forEach((osc) => {
    try {
      osc.stop();
    } catch {
      // Ignore
    }
  });
  state.alarmOscillators = [];
  if (state.alarmGainNode) {
    try {
      state.alarmGainNode.disconnect();
    } catch {
      // Ignore
    }
    state.alarmGainNode = null;
  }
  if (el.wakeUpBtn) el.wakeUpBtn.classList.remove('ringing');
  if (el.wakeUpBtnLabel) el.wakeUpBtnLabel.textContent = 'ACORDAR';
}

async function safePlayAudio(audioEl) {
  if (!audioEl || !audioEl.srcObject) return;
  try {
    await audioEl.play();
    if (
      el.audioUnlockBanner &&
      (!el.remoteMicAudio?.srcObject || !el.remoteMicAudio.paused) &&
      (!el.remoteScreenAudio?.srcObject || !el.remoteScreenAudio.paused)
    ) {
      el.audioUnlockBanner.style.display = 'none';
    }
  } catch (err) {
    if (err?.name === 'NotAllowedError' && el.audioUnlockBanner) {
      el.audioUnlockBanner.style.display = 'flex';
    }
  }
}

function unlockAllAudio() {
  getAudioCtx();
  if (el.audioUnlockBanner) el.audioUnlockBanner.style.display = 'none';
  safePlayAudio(el.remoteMicAudio);
  safePlayAudio(el.remoteScreenAudio);
  showToast('🔊 Áudio da sessão ativado!');
}

function postToExt(payload) {
  window.postMessage({ source: 'FF_SYNC_APP', ...payload }, '*');
}

function syncCallStateToExtension() {
  postToExt({
    type: 'FF_CINE_CALL_STATE',
    inCall: Boolean(state.inCall),
    isScreenSharing: Boolean(state.isScreenSharing),
    duckingEnabled: Boolean(state.audioDucking)
  });
  if (el.antiSleepBadge) {
    el.antiSleepBadge.style.display = state.inCall && state.extReady ? 'inline-flex' : 'none';
  }
  if (el.duckingToggleBtn) {
    el.duckingToggleBtn.style.display = state.inCall ? 'inline-flex' : 'none';
    el.duckingToggleBtn.classList.toggle('active', Boolean(state.audioDucking));
  }
}

function attachRemoteSpeechMonitor(stream) {
  if (state.remoteSpeechAnalyserStop) {
    state.remoteSpeechAnalyserStop();
    state.remoteSpeechAnalyserStop = null;
  }
  if (!stream || !stream.getAudioTracks().length) {
    state.remoteSpeakingAudio = false;
    updatePartnerSpeakingState();
    return;
  }
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.frequencyBinCount);
    let speaking = false;
    let silenceTimer = null;

    const timer = setInterval(() => {
      if (!state.inCall || state.isDeafened) {
        if (speaking) {
          speaking = false;
          state.remoteSpeakingAudio = false;
          updatePartnerSpeakingState();
        }
        return;
      }
      analyser.getByteFrequencyData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i];
      const avg = sum / buf.length;
      if (avg > 10) {
        if (silenceTimer) {
          clearTimeout(silenceTimer);
          silenceTimer = null;
        }
        if (!speaking) {
          speaking = true;
          state.remoteSpeakingAudio = true;
          updatePartnerSpeakingState();
        }
      } else if (speaking && !silenceTimer) {
        silenceTimer = setTimeout(() => {
          speaking = false;
          silenceTimer = null;
          state.remoteSpeakingAudio = false;
          updatePartnerSpeakingState();
        }, 450);
      }
    }, 100);

    state.remoteSpeechAnalyserStop = () => {
      clearInterval(timer);
      if (silenceTimer) clearTimeout(silenceTimer);
      try {
        src.disconnect();
        analyser.disconnect();
      } catch {
        // Ignore
      }
    };
  } catch {
    // Fallback remains DataChannel speaking events
  }
}

function updatePartnerSpeakingState() {
  const speaking =
    state.inCall && !state.isDeafened && Boolean(state.remoteSpeakingDc || state.remoteSpeakingAudio);
  if (el.remoteCamSlot) {
    el.remoteCamSlot.classList.toggle('speaking', speaking);
  }
  const shouldDuck = Boolean(speaking && state.audioDucking);
  if (shouldDuck !== state.duckingActive) {
    state.duckingActive = shouldDuck;
    postToExt({
      type: 'FF_CALL_SPEAKING',
      speaking: shouldDuck,
      duckingEnabled: state.audioDucking,
      factor: 0.35
    });
    applyAudioVolumes();
  }
}

function attachStreamToVideo(videoEl, stream) {
  if (!videoEl || !stream) return;
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.autoplay = true;
  if (videoEl.srcObject !== stream) {
    videoEl.srcObject = stream;
    videoEl.onloadedmetadata = () => {
      videoEl.play().catch(() => {});
    };
  }
  videoEl.play().catch(() => {});
}

function attachVuMeter(stream, barEl, onSpeechChange = null) {
  if (!stream || !stream.getAudioTracks().length) return null;
  try {
    const ctx = getAudioCtx();
    if (!ctx) return null;

    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);

    const buf = new Uint8Array(analyser.frequencyBinCount);
    let speaking = false;
    let silenceTimer = null;

    const interval = setInterval(() => {
      if (state.isMuted && onSpeechChange) {
        if (barEl) barEl.style.width = '0%';
        if (speaking) {
          speaking = false;
          onSpeechChange(false);
        }
        return;
      }
      analyser.getByteFrequencyData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i];
      const avg = sum / buf.length;
      if (barEl) {
        barEl.style.width = `${Math.min(100, Math.round(avg * 2.4))}%`;
      }
      if (onSpeechChange) {
        if (avg > 12) {
          if (!speaking) {
            speaking = true;
            onSpeechChange(true);
          }
          if (silenceTimer) {
            clearTimeout(silenceTimer);
            silenceTimer = null;
          }
        } else if (speaking && !silenceTimer) {
          silenceTimer = setTimeout(() => {
            speaking = false;
            silenceTimer = null;
            onSpeechChange(false);
          }, 320);
        }
      }
    }, 90);

    return () => {
      clearInterval(interval);
      if (silenceTimer) clearTimeout(silenceTimer);
      try {
        src.disconnect();
        analyser.disconnect();
      } catch {
        // Ignore
      }
      if (barEl) barEl.style.width = '0%';
    };
  } catch {
    return null;
  }
}

function renderAvatar(container, name, avatarUrl, bgColor) {
  if (!container) return;
  if (avatarUrl) {
    container.innerHTML = '';
    const img = document.createElement('img');
    img.src = avatarUrl;
    img.alt = name || 'Avatar';
    container.appendChild(img);
    container.style.background = 'transparent';
  } else {
    const initials = (name || 'U')
      .trim()
      .split(/\s+/)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    container.textContent = initials || 'U';
    container.style.background = bgColor || '#e50914';
  }
}

// ============================================================================
// PRESETS DE QUALIDADE & OTIMIZAÇÃO DE SDP PARA TELA (1080P NÍTIDO + ESTÉREO)
// ============================================================================
const SCREEN_QUALITY_PRESETS = {
  hd: {
    width: 1920,
    height: 1080,
    fps: 30,
    maxBitrate: 8_000_000,
    startKbps: 3500,
    minKbps: 1800,
    maxKbps: 8500
  },
  ultra: {
    width: 1920,
    height: 1080,
    fps: 60,
    maxBitrate: 12_000_000,
    startKbps: 4500,
    minKbps: 2500,
    maxKbps: 12500
  },
  eco: {
    width: 1280,
    height: 720,
    fps: 30,
    maxBitrate: 3_500_000,
    startKbps: 1800,
    minKbps: 900,
    maxKbps: 4000
  }
};

function getScreenQualityPreset(qualityKey = state.screenQuality) {
  return SCREEN_QUALITY_PRESETS[qualityKey] || SCREEN_QUALITY_PRESETS.hd;
}

function preferHardwareVideoCodecs(pc, videoSender) {
  try {
    const caps = typeof RTCRtpSender !== 'undefined' && RTCRtpSender.getCapabilities?.('video');
    if (!caps || !Array.isArray(caps.codecs) || caps.codecs.length === 0) return;
    const transceiver = pc.getTransceivers().find((t) => t.sender === videoSender);
    if (!transceiver || typeof transceiver.setCodecPreferences !== 'function') return;

    const rank = (mime) => {
      const m = (mime || '').toLowerCase();
      if (m === 'video/h264') return 0;
      if (m === 'video/vp9') return 1;
      if (m === 'video/av1') return 2;
      if (m === 'video/vp8') return 3;
      return 4;
    };

    const sorted = [...caps.codecs].sort((a, b) => rank(a.mimeType) - rank(b.mimeType));
    transceiver.setCodecPreferences(sorted);
  } catch (err) {
    console.warn('Aviso ao priorizar codecs de hardware:', err);
  }
}

function optimizeScreenSdp(sdp, qualityKey = state.screenQuality) {
  if (!sdp) return sdp;
  const lineSep = sdp.includes('\r\n') ? '\r\n' : '\n';
  const preset = getScreenQualityPreset(qualityKey);
  const videoBitrateParams = `x-google-start-bitrate=${preset.startKbps};x-google-min-bitrate=${preset.minKbps};x-google-max-bitrate=${preset.maxKbps}`;

  const sections = sdp.split(/(?=^m=)/m);
  const rewritten = sections.map((section) => {
    const lines = section.split(/\r?\n/);
    const header = lines[0] || '';

    if (header.startsWith('m=audio ')) {
      let opusPt = null;
      for (const line of lines) {
        const m = line.match(/^a=rtpmap:(\d+)\s+opus\/48000\/2/i);
        if (m) {
          opusPt = m[1];
          break;
        }
      }
      if (!opusPt) return lines.join(lineSep);
      return lines
        .map((line) => {
          if (!line.startsWith(`a=fmtp:${opusPt} `)) return line;
          let cleaned = line
            .replace(/;?stereo=\d+/g, '')
            .replace(/;?sprop-stereo=\d+/g, '')
            .replace(/;?maxaveragebitrate=\d+/g, '');
          if (!cleaned.endsWith(' ') && !cleaned.endsWith(';')) cleaned += ';';
          return `${cleaned}stereo=1;sprop-stereo=1;maxaveragebitrate=160000`;
        })
        .join(lineSep);
    }

    if (header.startsWith('m=video ')) {
      const videoCodecPts = new Set();
      for (const line of lines) {
        const m = line.match(/^a=rtpmap:(\d+)\s+(?:H264|VP9|AV1|VP8)\/\d+/i);
        if (m) videoCodecPts.add(m[1]);
      }

      const existingFmtpPts = new Set();
      let hasBandwidthLine = false;
      const updated = lines.map((line) => {
        if (/^b=AS:\d+/.test(line)) {
          hasBandwidthLine = true;
          return `b=AS:${preset.maxKbps}`;
        }
        const fmtpMatch = line.match(/^a=fmtp:(\d+)\s+(.*)$/);
        if (fmtpMatch && videoCodecPts.has(fmtpMatch[1])) {
          existingFmtpPts.add(fmtpMatch[1]);
          let body = fmtpMatch[2]
            .replace(/;?x-google-start-bitrate=\d+/g, '')
            .replace(/;?x-google-min-bitrate=\d+/g, '')
            .replace(/;?x-google-max-bitrate=\d+/g, '')
            .replace(/^;+|;+$/g, '');
          return `a=fmtp:${fmtpMatch[1]} ${body ? `${body};` : ''}${videoBitrateParams}`;
        }
        return line;
      });

      const finalLines = [];
      let bInserted = hasBandwidthLine;
      const hasCLine = updated.some((l) => l.startsWith('c='));

      for (let i = 0; i < updated.length; i++) {
        const line = updated[i];
        finalLines.push(line);

        if (!bInserted && ((hasCLine && line.startsWith('c=')) || (!hasCLine && i === 0))) {
          finalLines.push(`b=AS:${preset.maxKbps}`);
          bInserted = true;
        }

        const rtpmapMatch = line.match(/^a=rtpmap:(\d+)\s+(?:H264|VP9|AV1|VP8)\/\d+/i);
        if (rtpmapMatch && !existingFmtpPts.has(rtpmapMatch[1])) {
          finalLines.push(`a=fmtp:${rtpmapMatch[1]} ${videoBitrateParams}`);
          existingFmtpPts.add(rtpmapMatch[1]);
        }
      }

      return finalLines.join(lineSep);
    }

    return lines.join(lineSep);
  });

  return rewritten.join('');
}

// ============================================================================
// STREAMS SINTÉTICOS PARA QA AUTOMATIZADO EM LOCALHOST (?testmode=loopback)
// ============================================================================
function stopSyntheticHelper(stream) {
  if (!stream) return;
  const fn = state.syntheticStops.get(stream);
  if (fn) {
    try {
      fn();
    } catch {
      // Ignore
    }
    state.syntheticStops.delete(stream);
  }
}

function createSyntheticMicStream() {
  const ctx = getAudioCtx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const dest = ctx.createMediaStreamDestination();
  osc.type = 'sine';
  osc.frequency.value = 210;
  gain.gain.value = 0.004;
  osc.connect(gain).connect(dest);
  osc.start();
  state.syntheticStops.set(dest.stream, () => {
    try { osc.stop(); } catch {}
    try { gain.disconnect(); } catch {}
  });
  return dest.stream;
}

function createSyntheticCameraStream() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const c2d = canvas.getContext('2d');
  let frame = 0;
  const draw = () => {
    frame += 1;
    c2d.fillStyle = '#181020';
    c2d.fillRect(0, 0, canvas.width, canvas.height);
    const x = 120 + ((frame * 5) % 400);
    c2d.fillStyle = state.user.color || '#e50914';
    c2d.beginPath();
    c2d.arc(x, 180, 54, 0, Math.PI * 2);
    c2d.fill();
    c2d.fillStyle = '#ffffff';
    c2d.font = 'bold 26px sans-serif';
    c2d.fillText(`CAM ${getMyDisplayName()} #${frame}`, 28, 52);
  };
  draw();
  const timer = setInterval(draw, 42);
  const stream = canvas.captureStream(24);
  state.syntheticStops.set(stream, () => clearInterval(timer));
  return stream;
}

function createSyntheticScreenStream() {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const c2d = canvas.getContext('2d');
  let frame = 0;
  const draw = () => {
    frame += 1;
    c2d.fillStyle = '#090b14';
    c2d.fillRect(0, 0, canvas.width, canvas.height);
    c2d.fillStyle = '#e50914';
    c2d.fillRect((frame * 8) % (canvas.width - 220), 220, 220, 260);
    c2d.fillStyle = '#46d369';
    c2d.font = 'bold 44px sans-serif';
    c2d.fillText(`CINE AMOR TELA • ${getMyDisplayName()} • F${frame}`, 60, 110);
  };
  draw();
  const timer = setInterval(draw, 34);
  const videoStream = canvas.captureStream(30);

  const ctx = getAudioCtx();
  const oscL = ctx.createOscillator();
  const gain = ctx.createGain();
  const dest = ctx.createMediaStreamDestination();
  dest.channelCount = 2;
  oscL.type = 'triangle';
  oscL.frequency.value = 330;
  gain.gain.value = 0.015;
  oscL.connect(gain).connect(dest);
  oscL.start();

  const combined = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...dest.stream.getAudioTracks()
  ]);

  state.syntheticStops.set(combined, () => {
    clearInterval(timer);
    try { oscL.stop(); } catch {}
    try { gain.disconnect(); } catch {}
  });
  return combined;
}

// ============================================================================
// ATUALIZAÇÃO DA UI (LOBBY, AUDITÓRIO, RÓTULOS, VOLUMES)
// ============================================================================
function getMyDisplayName() {
  return state.user.customName?.trim() || state.assignedRole;
}

function getActivePeersFromSnapshot(peersObj) {
  const now = Date.now();
  const active = {};
  Object.entries(peersObj || {}).forEach(([pid, p]) => {
    if (!p || !p.inCall) return;
    if (p.lastSeen && now - p.lastSeen > STALE_PEER_MS) return;
    active[pid] = p;
  });
  return active;
}

function updateProfileVisuals() {
  const myName = getMyDisplayName();
  if (el.lobbyMyName) el.lobbyMyName.textContent = myName;
  if (el.localMetaName) el.localMetaName.textContent = `${myName} (Você)`;
  renderAvatar(el.topbarMyAvatar, myName, state.user.avatarUrl, state.user.color);
  renderAvatar(el.lobbyMyAvatar, myName, state.user.avatarUrl, state.user.color);
  renderAvatar(el.localBigAvatar, myName, state.user.avatarUrl, state.user.color);

  const remote = state.remotePeer;
  if (remote) {
    const rName = remote.name || 'Seu Amor';
    if (el.lobbyHerName) el.lobbyHerName.textContent = rName;
    if (el.herStatusDot) el.herStatusDot.className = 'inline-dot online';
    if (el.lobbyHerStatusText) {
      el.lobbyHerStatusText.textContent = 'Na sala esperando você!';
      el.lobbyHerStatusText.style.color = '#46d369';
    }
    if (el.lobbyRoomBadge) el.lobbyRoomBadge.textContent = 'Parceiro online';
    renderAvatar(el.lobbyHerAvatar, rName, remote.avatarUrl, remote.color || '#f59e0b');
    renderAvatar(el.remoteBigAvatar, rName, remote.avatarUrl, remote.color || '#f59e0b');

    if (el.remoteMetaName) el.remoteMetaName.textContent = rName;
    if (el.remoteMutedBadge) el.remoteMutedBadge.style.display = remote.isMuted ? 'inline-block' : 'none';
    if (el.remoteCamSlot) el.remoteCamSlot.style.display = 'block';
    if (el.waitingPartnerCard) el.waitingPartnerCard.style.display = 'none';
  } else {
    if (el.lobbyHerName) el.lobbyHerName.textContent = 'Aguardando...';
    if (el.herStatusDot) el.herStatusDot.className = 'inline-dot waiting';
    if (el.lobbyHerStatusText) {
      el.lobbyHerStatusText.textContent = 'Ainda não entrou';
      el.lobbyHerStatusText.style.color = '#f59e0b';
    }
    if (el.lobbyRoomBadge) el.lobbyRoomBadge.textContent = 'Sala pronta';
    renderAvatar(el.lobbyHerAvatar, 'Usuário 2', '', '#27272e');
    if (el.remoteCamSlot) el.remoteCamSlot.style.display = 'none';
    if (el.waitingPartnerCard) el.waitingPartnerCard.style.display = 'flex';
  }

  if (el.localMutedBadge) el.localMutedBadge.style.display = state.isMuted ? 'inline-block' : 'none';
}

function applyAudioVolumes() {
  const baseMovieVol = Math.max(0, Math.min(1, state.movieVolume / 100));
  const duckFactor = state.duckingActive ? 0.35 : 1;
  const movieVol = Math.max(0, Math.min(1, baseMovieVol * duckFactor));
  if (el.movieVolPct) el.movieVolPct.textContent = `${state.movieVolume}%`;
  if (el.movieVolumeSlider) el.movieVolumeSlider.value = String(state.movieVolume);

  if (el.remoteScreenAudio) {
    el.remoteScreenAudio.muted = state.isDeafened || state.isScreenSharing;
    el.remoteScreenAudio.volume = movieVol;
  }

  const voicePct = Math.max(0, Math.min(200, state.partnerVoiceVolume));
  if (el.partnerVoicePct) el.partnerVoicePct.textContent = `${voicePct}%`;
  if (el.partnerVoiceSlider) el.partnerVoiceSlider.value = String(voicePct);

  if (el.remoteMicAudio) {
    const canBoost =
      voicePct > 100 && state.audioCtx && state.audioCtx.state === 'running' && state.voiceBoostGain;
    if (canBoost) {
      el.remoteMicAudio.muted = true; // Mantém buffer ativo no Chrome enquanto WebAudio amplifica >100%
      state.voiceBoostGain.gain.value = state.isDeafened ? 0 : voicePct / 100;
    } else {
      if (state.voiceBoostGain) state.voiceBoostGain.gain.value = 0;
      el.remoteMicAudio.muted = state.isDeafened;
      el.remoteMicAudio.volume = Math.min(1, voicePct / 100);
    }
  }
}

function ensureVoiceBoostGraph(micStream) {
  if (!micStream || !micStream.getAudioTracks().length) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    if (state.voiceBoostSource) {
      try { state.voiceBoostSource.disconnect(); } catch {}
      state.voiceBoostSource = null;
    }
    if (state.voiceBoostGain) {
      try { state.voiceBoostGain.disconnect(); } catch {}
      state.voiceBoostGain = null;
    }
    const src = ctx.createMediaStreamSource(micStream);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(ctx.destination);
    state.voiceBoostSource = src;
    state.voiceBoostGain = gain;
  } catch {
    // Ignore optional boost setup failure
  }
}

/**
 * Sincroniza todos os elementos de vídeo/áudio com os tracks isolados por PeerConnection.
 * callPc alimenta APENAS #remoteMicAudio e #remoteCamVideo.
 * screenPc alimenta APENAS #screenVideo e #remoteScreenAudio.
 */
function applyRemoteMediaRender() {
  if (!state.inCall) return;

  // 1. Voz do parceiro (callPc audio) -> SEMPRE em #remoteMicAudio
  if (state.remoteTracks.mic && state.remoteTracks.mic.readyState === 'live' && el.remoteMicAudio) {
    const curMic = el.remoteMicAudio.srcObject?.getAudioTracks?.()[0];
    if (curMic !== state.remoteTracks.mic) {
      const micStream = new MediaStream([state.remoteTracks.mic]);
      el.remoteMicAudio.srcObject = micStream;
      ensureVoiceBoostGraph(micStream);
      attachRemoteSpeechMonitor(micStream);
      applyAudioVolumes();
      safePlayAudio(el.remoteMicAudio);
    } else if (el.remoteMicAudio.paused) {
      safePlayAudio(el.remoteMicAudio);
    }
  } else {
    if (state.remoteSpeechAnalyserStop) {
      state.remoteSpeechAnalyserStop();
      state.remoteSpeechAnalyserStop = null;
    }
    state.remoteSpeakingAudio = false;
    updatePartnerSpeakingState();
    if (el.remoteMicAudio && el.remoteMicAudio.srcObject) {
      el.remoteMicAudio.srcObject = null;
    }
  }

  // 2. Câmera do parceiro (callPc video) -> SEMPRE em #remoteCamVideo
  const camTrack = state.remoteTracks.cam;
  const camTrackLive = Boolean(camTrack && camTrack.readyState === 'live');
  const remoteWantsCam =
    state.remotePeer?.isCameraOn !== undefined
      ? Boolean(state.remotePeer.isCameraOn)
      : Boolean(camTrackLive && !camTrack.muted);

  if (remoteWantsCam && camTrackLive) {
    const curCam = el.remoteCamVideo.srcObject?.getVideoTracks?.()[0];
    const camStream = curCam === camTrack ? el.remoteCamVideo.srcObject : new MediaStream([camTrack]);
    attachStreamToVideo(el.remoteCamVideo, camStream);
    el.remoteAvatarPlaceholder.style.display = 'none';
  } else {
    if (el.remoteCamVideo && el.remoteCamVideo.srcObject) el.remoteCamVideo.srcObject = null;
    if (el.remoteAvatarPlaceholder) el.remoteAvatarPlaceholder.style.display = 'flex';
  }

  // 3. Telona principal: Tela Local > Tela Remota (screenPc) > Hyperbeam > Standby
  const screenVidTrack = state.remoteTracks.screenVideo;
  const screenAudTrack = state.remoteTracks.screenAudio;
  const remoteScreenLive = Boolean(
    state.screenRole === 'viewer' &&
      screenVidTrack &&
      screenVidTrack.readyState === 'live' &&
      state.remotePeer?.isScreenSharing !== false
  );

  if (state.isScreenSharing && state.localScreenStream) {
    el.mainCinemaScreen.classList.add('live');
    attachStreamToVideo(el.screenVideo, state.localScreenStream);
    if (el.remoteScreenAudio && el.remoteScreenAudio.srcObject) {
      el.remoteScreenAudio.srcObject = null;
    }
    updateScreenLiveBadge(true, state.hasScreenAudio, true);
  } else if (remoteScreenLive) {
    el.mainCinemaScreen.classList.add('live');
    const curScreenVid = el.screenVideo.srcObject?.getVideoTracks?.()[0];
    const scrStream =
      curScreenVid === screenVidTrack ? el.screenVideo.srcObject : new MediaStream([screenVidTrack]);
    attachStreamToVideo(el.screenVideo, scrStream);

    const hasLiveAudioTrack = Boolean(screenAudTrack && screenAudTrack.readyState === 'live');
    if (hasLiveAudioTrack) {
      const curScreenAud = el.remoteScreenAudio.srcObject?.getAudioTracks?.()[0];
      if (curScreenAud !== screenAudTrack) {
        el.remoteScreenAudio.srcObject = new MediaStream([screenAudTrack]);
        applyAudioVolumes();
        safePlayAudio(el.remoteScreenAudio);
      } else if (el.remoteScreenAudio.paused) {
        safePlayAudio(el.remoteScreenAudio);
      }
    } else if (el.remoteScreenAudio && el.remoteScreenAudio.srcObject) {
      el.remoteScreenAudio.srcObject = null;
    }

    updateScreenLiveBadge(false, hasLiveAudioTrack || Boolean(state.remotePeer?.hasScreenAudio), true);
  } else if (!state.isVirtualBrowserActive) {
    el.mainCinemaScreen.classList.remove('live');
    if (el.screenVideo && el.screenVideo.srcObject) el.screenVideo.srcObject = null;
    if (el.remoteScreenAudio && el.remoteScreenAudio.srcObject) el.remoteScreenAudio.srcObject = null;
    updateScreenLiveBadge(false, false, false);
  }

  updateDiagnosticsUI();
}

function updateScreenLiveBadge(isBroadcaster, hasAudio, visible) {
  if (!el.screenLivePill) return;
  if (!visible) {
    el.screenLivePill.style.display = 'none';
    return;
  }
  el.screenLivePill.style.display = 'inline-flex';
  el.screenLiveLabel.textContent = isBroadcaster ? 'TRANSMITINDO' : 'AO VIVO';

  if (hasAudio) {
    el.screenAudioTag.textContent = '🔊 Áudio estéreo ativo';
    el.screenAudioTag.classList.remove('warn');
    if (el.fixScreenAudioBtn) el.fixScreenAudioBtn.style.display = 'none';
  } else {
    el.screenAudioTag.textContent = isBroadcaster
      ? '🔇 Tela sem som (escolha Guia ou marque Áudio)'
      : '🔇 Transmissão sem áudio do parceiro';
    el.screenAudioTag.classList.add('warn');
    if (el.fixScreenAudioBtn) {
      el.fixScreenAudioBtn.style.display = isBroadcaster ? 'inline-block' : 'none';
    }
  }
}

function updateRtcStatusUI(label, statusKind = 'waiting') {
  if (!el.rtcStatusPill) return;
  el.rtcStatusPill.style.display = state.inCall ? 'inline-flex' : 'none';
  el.rtcStatusText.textContent = label;
  el.rtcDot.className = `rtc-dot ${statusKind}`;
}

async function applyScreenVideoQualityParams(sender) {
  if (!sender || typeof sender.getParameters !== 'function') return;
  const preset = getScreenQualityPreset(state.screenQuality);
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      // Chromium só permite setParameters em encodings negociados pelo SDP
      return;
    }
    params.encodings[0].maxBitrate = preset.maxBitrate;
    params.encodings[0].maxFramerate = preset.fps;
    params.encodings[0].scaleResolutionDownBy = 1.0;
    params.degradationPreference = 'maintain-resolution';
    params.encodings[0].priority = 'high';
    params.encodings[0].networkPriority = 'high';
    try {
      await sender.setParameters(params);
    } catch {
      delete params.encodings[0].priority;
      delete params.encodings[0].networkPriority;
      await sender.setParameters(params);
    }
  } catch (err) {
    console.warn('Aviso ao ajustar bitrate da tela:', err);
  }
}

// ============================================================================
// DATACHANNEL E MENSAGENS DE CONTROLE P2P
// ============================================================================
function sendControlMessage(type, payload = {}) {
  if (state.dataChannel && state.dataChannel.readyState === 'open') {
    try {
      state.dataChannel.send(JSON.stringify({ type, payload }));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function buildMyPresencePayload() {
  return {
    peerId: state.user.id,
    name: getMyDisplayName(),
    avatarUrl: state.user.avatarUrl || '',
    color: state.user.color || '#e50914',
    inCall: state.inCall,
    joinedAt: state.joinedAt || Date.now(),
    lastSeen: Date.now(),
    isMuted: state.isMuted,
    isDeafened: state.isDeafened,
    isCameraOn: state.isCameraOn,
    isScreenSharing: state.isScreenSharing,
    hasScreenAudio: state.hasScreenAudio,
    isVirtualBrowserActive: state.isVirtualBrowserActive,
    virtualBrowserEmbedUrl: state.virtualBrowserEmbedUrl || null
  };
}

function syncStateToPartner() {
  const payload = buildMyPresencePayload();
  sendControlMessage('state', payload);
  if (state.inCall && state.firebaseReady) {
    writeMyPresence(payload);
  }
}

function handleRemoteStateUpdate(remoteData) {
  if (!remoteData) return;
  const wasScreen = state.remotePeer?.isScreenSharing;
  state.remotePeer = { ...(state.remotePeer || {}), ...remoteData };
  updateProfileVisuals();
  applyRemoteMediaRender();

  if (!wasScreen && state.remotePeer.isScreenSharing) {
    showToast('🍿 O filme começou na telona!');
  } else if (wasScreen && !state.remotePeer.isScreenSharing && !state.isScreenSharing) {
    showToast('📺 Transmissão encerrada.');
  }
}

function setupDataChannel(dc) {
  state.dataChannel = dc;
  dc.onopen = () => {
    syncStateToPartner();
    if (state.pingInterval) clearInterval(state.pingInterval);
    state.pingInterval = setInterval(() => {
      sendControlMessage('ping', { ts: Date.now() });
    }, 3000);
    updateDiagnosticsUI();
  };

  dc.onclose = () => {
    if (state.pingInterval) {
      clearInterval(state.pingInterval);
      state.pingInterval = null;
    }
  };

  dc.onmessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!msg || !msg.type) return;

    if (msg.type === 'ping') {
      sendControlMessage('pong', { ts: msg.payload?.ts });
    } else if (msg.type === 'pong' && msg.payload?.ts) {
      state.lastRttMs = Math.max(1, Date.now() - msg.payload.ts);
      const label = state.lastRouteType.includes('TURN')
        ? `TURN Relay • ${state.lastRttMs}ms`
        : `P2P Direto • ${state.lastRttMs}ms`;
      if (state.callPc?.iceConnectionState === 'connected' || state.callPc?.iceConnectionState === 'completed') {
        updateRtcStatusUI(label, 'connected');
      }
      updateDiagnosticsUI();
    } else if (msg.type === 'state' && msg.payload) {
      handleRemoteStateUpdate(msg.payload);
    } else if (msg.type === 'speaking') {
      state.remoteSpeakingDc = Boolean(msg.payload?.speaking);
      updatePartnerSpeakingState();
    } else if (msg.type === 'alarm') {
      if (msg.payload?.action === 'wake') {
        playAlarmSound();
        showToast('⏰ SEU AMOR ESTÁ TE ACORDANDO!!!');
      } else if (msg.payload?.action === 'stop') {
        stopAlarmSound();
      }
    } else if (msg.type === 'chat' && msg.payload?.text) {
      appendChatMessage(msg.payload.sender || state.remotePeer?.name || 'Parceiro', msg.payload.text, false);
    } else if (msg.type === 'reaction' && msg.payload?.emoji) {
      spawnFloatingEmoji(msg.payload.emoji);
    } else if (msg.type === 'vb_sync') {
      if (msg.payload?.active && msg.payload?.embedUrl) {
        mountVirtualBrowser(msg.payload.embedUrl, false);
      } else {
        unmountVirtualBrowser(false);
      }
    } else if (msg.type === 'reneg_request' && state.callRole === 'offerer') {
      const reqSeq = Number(msg.payload?.requestRenegSeq || 0);
      if (reqSeq > state.handledRenegReqSeq) {
        state.handledRenegReqSeq = reqSeq;
        offererRenegotiate({
          remoteWantsVideo: Boolean(msg.payload?.wantsVideo),
          iceRestart: Boolean(msg.payload?.iceRestart)
        });
      }
    } else if (msg.type === 'reconnect_request' && state.callRole === 'offerer' && state.remotePeerId) {
      const reqSeq = Number(msg.payload?.requestReconnectSeq || 0);
      if (reqSeq > state.handledReconnectReqSeq) {
        state.handledReconnectReqSeq = reqSeq;
        startCallWithPartner(state.remotePeerId);
      }
    }
  };
}

// ============================================================================
// CONEXÃO 1: callPc (VOZ + CÂMERA + DATACHANNEL DETERMINÍSTICO SEM GLARE)
// ============================================================================
function closeCallPeerConnection() {
  if (state.callIceDisconnectTimer) {
    clearTimeout(state.callIceDisconnectTimer);
    state.callIceDisconnectTimer = null;
  }
  if (state.callIceFailTimer) {
    clearTimeout(state.callIceFailTimer);
    state.callIceFailTimer = null;
  }
  if (state.callIceFlushTimer) {
    clearTimeout(state.callIceFlushTimer);
    state.callIceFlushTimer = null;
  }
  if (state.pingInterval) {
    clearInterval(state.pingInterval);
    state.pingInterval = null;
  }
  if (state.statsInterval) {
    clearInterval(state.statsInterval);
    state.statsInterval = null;
  }
  if (state.callSignalUnsub) {
    state.callSignalUnsub();
    state.callSignalUnsub = null;
  }

  if (state.dataChannel) {
    try { state.dataChannel.close(); } catch {}
    state.dataChannel = null;
  }
  if (state.callPc) {
    try {
      state.callPc.ontrack = null;
      state.callPc.onicecandidate = null;
      state.callPc.oniceconnectionstatechange = null;
      state.callPc.onnegotiationneeded = null;
      state.callPc.ondatachannel = null;
      state.callPc.close();
    } catch {}
    state.callPc = null;
  }

  state.callRole = null;
  state.currentCallId = null;
  state.callSenders = { mic: null, cam: null };
  state.callTransceivers = { audio: null, video: null };
  state.remoteTracks.mic = null;
  state.remoteTracks.cam = null;
  state.callRemotePeerId = null;
  state.callRemoteWantsVideo = false;
  state.callRenegSeq = 0;
  state.handledOfferRenegSeq = 0;
  state.handledRenegReqSeq = 0;
  state.handledReconnectReqSeq = 0;
  state.callPendingReneg = false;
  state.callPendingIceRestart = false;
  state.callIceRestartAttempted = false;
  state.callIceGen = 1;
  state.callRemoteIceGen = 0;
  state.callLocalIceCandidates = [];
  state.callPendingRemoteCandidates = [];
  state.callAddedRemoteCandidates.clear();
  state.callSignalingChain = Promise.resolve();
  state.lastRttMs = null;
  state.lastRouteType = '—';

  if (state.remoteSpeechAnalyserStop) {
    state.remoteSpeechAnalyserStop();
    state.remoteSpeechAnalyserStop = null;
  }
  state.remoteSpeakingDc = false;
  state.remoteSpeakingAudio = false;
  updatePartnerSpeakingState();

  if (el.remoteMicAudio) el.remoteMicAudio.srcObject = null;
  if (el.remoteCamVideo) el.remoteCamVideo.srcObject = null;
  if (el.remoteAvatarPlaceholder) el.remoteAvatarPlaceholder.style.display = 'flex';
  updateDiagnosticsUI();
}

function enqueueCallSignaling(taskFn) {
  state.callSignalingChain = state.callSignalingChain
    .then(() => taskFn())
    .catch((err) => console.warn('Erro na sinalização da chamada:', err));
  return state.callSignalingChain;
}

function scheduleCallIceFlush(targetPc, callId) {
  if (state.callIceFlushTimer) clearTimeout(state.callIceFlushTimer);
  state.callIceFlushTimer = setTimeout(async () => {
    if (!state.inCall || state.callPc !== targetPc || state.currentCallId !== callId) return;
    try {
      if (state.callRole === 'offerer') {
        await transport.setDoc(
          callOfferDocKey(),
          {
            callId,
            offererId: state.user.id,
            answererId: state.callRemotePeerId,
            iceGen: state.callIceGen,
            candidates: state.callLocalIceCandidates,
            updatedAt: Date.now()
          },
          { merge: true }
        );
      } else if (state.callRole === 'answerer') {
        await transport.setDoc(
          callAnswerDocKey(),
          {
            callId,
            offererId: state.callRemotePeerId,
            answererId: state.user.id,
            iceGen: state.callIceGen,
            candidates: state.callLocalIceCandidates,
            updatedAt: Date.now()
          },
          { merge: true }
        );
      }
    } catch (err) {
      if (err?.code === 'permission-denied') showAuthUnlockModal();
      else console.warn('Erro ao enviar ICE da chamada:', err);
    }
  }, 85);
}

async function flushCallPendingRemoteCandidates(targetPc) {
  if (!targetPc || !targetPc.remoteDescription) return;
  while (state.callPendingRemoteCandidates.length > 0) {
    const c = state.callPendingRemoteCandidates.shift();
    try {
      await targetPc.addIceCandidate(new RTCIceCandidate(c));
    } catch {
      // Ignore stale ICE
    }
  }
}

function attachCallPcCommonHandlers(pc, remotePeerId, callId) {
  pc.ontrack = (event) => {
    if (state.callPc !== pc) return;
    const track = event.track;
    if (track.kind === 'audio') {
      state.remoteTracks.mic = track;
    } else if (track.kind === 'video') {
      state.remoteTracks.cam = track;
    }

    track.onunmute = () => applyRemoteMediaRender();
    track.onmute = () => applyRemoteMediaRender();
    track.onended = () => {
      if (track.kind === 'audio' && state.remoteTracks.mic === track) {
        state.remoteTracks.mic = null;
      } else if (track.kind === 'video' && state.remoteTracks.cam === track) {
        state.remoteTracks.cam = null;
      }
      applyRemoteMediaRender();
    };

    applyRemoteMediaRender();
  };

  pc.onicecandidate = (event) => {
    if (!event.candidate || state.callPc !== pc || state.currentCallId !== callId) return;
    state.callLocalIceCandidates.push(event.candidate.toJSON());
    scheduleCallIceFlush(pc, callId);
  };

  pc.oniceconnectionstatechange = () => {
    if (state.callPc !== pc || state.currentCallId !== callId) return;
    const ice = pc.iceConnectionState;

    if (ice === 'connected' || ice === 'completed') {
      if (state.callIceDisconnectTimer) {
        clearTimeout(state.callIceDisconnectTimer);
        state.callIceDisconnectTimer = null;
      }
      if (state.callIceFailTimer) {
        clearTimeout(state.callIceFailTimer);
        state.callIceFailTimer = null;
      }
      state.callIceRestartAttempted = false;
      state.callFullReconnectAttempts = 0;
      updateRtcStatusUI(
        state.lastRttMs ? `Conectado • ${state.lastRttMs}ms` : 'Conectado em P2P',
        'connected'
      );
      refreshRtcStats();
      applyRemoteMediaRender();
    } else if (ice === 'checking' || ice === 'new') {
      updateRtcStatusUI('Conectando áudio...', 'waiting');
    } else if (ice === 'disconnected') {
      updateRtcStatusUI('Conexão instável, verificando...', 'waiting');
      if (!state.callIceDisconnectTimer) {
        state.callIceDisconnectTimer = setTimeout(() => {
          state.callIceDisconnectTimer = null;
          if (!state.inCall || state.callPc !== pc || state.currentCallId !== callId) return;
          if (pc.iceConnectionState !== 'disconnected') return;
          if (state.callRole === 'offerer') {
            offererRenegotiate({ iceRestart: true });
          } else {
            requestAnswererRenegotiation({ iceRestart: true });
          }
        }, 5000);
      }
    } else if (ice === 'failed') {
      updateRtcStatusUI('Falha P2P, recuperando...', 'failed');
      if (state.callIceFailTimer) clearTimeout(state.callIceFailTimer);
      if (state.callRole === 'offerer') {
        const delayMs = !state.callIceRestartAttempted
          ? 1200
          : Math.min(10000, 3000 * Math.pow(2, Math.min(2, state.callFullReconnectAttempts)));
        state.callIceFailTimer = setTimeout(() => {
          state.callIceFailTimer = null;
          if (!state.inCall || state.callPc !== pc || state.currentCallId !== callId) return;
          if (pc.iceConnectionState !== 'failed') return;
          if (!state.callIceRestartAttempted) {
            state.callIceRestartAttempted = true;
            offererRenegotiate({ iceRestart: true });
          } else {
            state.callFullReconnectAttempts += 1;
            startCallWithPartner(remotePeerId);
          }
        }, delayMs);
      } else {
        // Answerer aguarda o Offerer iniciar ICE restart; só pede reconnect se passar 5s preso em failed
        state.callIceFailTimer = setTimeout(() => {
          state.callIceFailTimer = null;
          if (!state.inCall || state.callPc !== pc || state.currentCallId !== callId) return;
          if (pc.iceConnectionState === 'failed') {
            requestAnswererReconnect();
          }
        }, 5000);
      }
    }
    updateDiagnosticsUI();
  };
}

async function syncOffererTransceivers(pc) {
  const micTrack = state.localMicStream?.getAudioTracks?.()[0] || null;
  const micLive = micTrack && micTrack.readyState === 'live' ? micTrack : null;

  if (!state.callTransceivers.audio) {
    state.callTransceivers.audio = micLive
      ? pc.addTransceiver(micLive, { direction: 'sendrecv', streams: [state.localMicStream] })
      : pc.addTransceiver('audio', { direction: 'recvonly' });
    state.callSenders.mic = state.callTransceivers.audio.sender;
  } else {
    state.callTransceivers.audio.direction = micLive ? 'sendrecv' : 'recvonly';
    await state.callTransceivers.audio.sender.replaceTrack(micLive);
    state.callSenders.mic = state.callTransceivers.audio.sender;
  }

  const camTrack = state.isCameraOn ? state.localCamStream?.getVideoTracks?.()[0] || null : null;
  const camLive = camTrack && camTrack.readyState === 'live' ? camTrack : null;
  const wantVideo = Boolean(camLive || state.callRemoteWantsVideo || state.remotePeer?.isCameraOn);

  if (wantVideo) {
    if (!state.callTransceivers.video) {
      state.callTransceivers.video = camLive
        ? pc.addTransceiver(camLive, { direction: 'sendrecv', streams: [state.localCamStream] })
        : pc.addTransceiver('video', { direction: 'recvonly' });
      state.callSenders.cam = state.callTransceivers.video.sender;
    } else {
      state.callTransceivers.video.direction = camLive ? 'sendrecv' : 'recvonly';
      await state.callTransceivers.video.sender.replaceTrack(camLive);
      state.callSenders.cam = state.callTransceivers.video.sender;
    }
  } else if (state.callTransceivers.video) {
    state.callTransceivers.video.direction = 'inactive';
    await state.callTransceivers.video.sender.replaceTrack(null);
    state.callSenders.cam = null;
  }
}

async function offererRenegotiate({ iceRestart = false, remoteWantsVideo = null } = {}) {
  const pc = state.callPc;
  const callId = state.currentCallId;
  if (!pc || state.callRole !== 'offerer' || !state.inCall || !state.callRemotePeerId) return;

  if (remoteWantsVideo !== null) {
    state.callRemoteWantsVideo = Boolean(remoteWantsVideo);
  }

  return enqueueCallSignaling(async () => {
    if (state.callPc !== pc || state.currentCallId !== callId || !state.inCall) return;

    if (pc.signalingState !== 'stable') {
      state.callPendingReneg = true;
      if (iceRestart) state.callPendingIceRestart = true;
      return;
    }

    await syncOffererTransceivers(pc);

    if (iceRestart) {
      state.callIceGen += 1;
      state.callLocalIceCandidates = [];
    }

    const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
    await pc.setLocalDescription(offer);
    state.callRenegSeq += 1;

    await transport.setDoc(callOfferDocKey(), {
      callId,
      offererId: state.user.id,
      answererId: state.callRemotePeerId,
      renegSeq: state.callRenegSeq,
      iceGen: state.callIceGen,
      offer: { type: 'offer', sdp: offer.sdp },
      candidates: state.callLocalIceCandidates,
      updatedAt: Date.now()
    });
  });
}

async function syncAnswererTransceivers(pc) {
  const micTrack = state.localMicStream?.getAudioTracks?.()[0] || null;
  const micLive = micTrack && micTrack.readyState === 'live' ? micTrack : null;
  const camTrack = state.isCameraOn ? state.localCamStream?.getVideoTracks?.()[0] || null : null;
  const camLive = camTrack && camTrack.readyState === 'live' ? camTrack : null;

  const transceivers = pc.getTransceivers();
  const audT = transceivers.find((t) => t.receiver?.track?.kind === 'audio');
  if (audT) {
    state.callTransceivers.audio = audT;
    state.callSenders.mic = audT.sender;
    audT.direction = micLive ? 'sendrecv' : 'recvonly';
    await audT.sender.replaceTrack(micLive);
  }

  const vidT = transceivers.find((t) => t.receiver?.track?.kind === 'video');
  if (vidT) {
    state.callTransceivers.video = vidT;
    state.callSenders.cam = camLive ? vidT.sender : null;
    vidT.direction = camLive ? 'sendrecv' : 'recvonly';
    await vidT.sender.replaceTrack(camLive);
  }
}

async function requestAnswererRenegotiation({ iceRestart = false } = {}) {
  if (!state.inCall || state.callRole !== 'answerer' || !state.callRemotePeerId) return;
  state.answererRenegReqSeq += 1;
  const seq = state.answererRenegReqSeq;
  const payload = {
    callId: state.currentCallId,
    offererId: state.callRemotePeerId,
    answererId: state.user.id,
    requestRenegSeq: seq,
    wantsVideo: state.isCameraOn,
    wantIceRestart: Boolean(iceRestart),
    updatedAt: Date.now()
  };
  sendControlMessage('reneg_request', {
    requestRenegSeq: seq,
    wantsVideo: state.isCameraOn,
    iceRestart: Boolean(iceRestart)
  });
  await transport.setDoc(callAnswerDocKey(), payload, { merge: true }).catch(() => {});
}

async function requestAnswererReconnect() {
  if (!state.inCall || state.callRole !== 'answerer' || !state.callRemotePeerId) return;
  state.answererReconnectReqSeq += 1;
  const seq = state.answererReconnectReqSeq;
  sendControlMessage('reconnect_request', { requestReconnectSeq: seq });
  await transport
    .setDoc(
      callAnswerDocKey(),
      {
        callId: state.currentCallId,
        offererId: state.callRemotePeerId,
        answererId: state.user.id,
        requestReconnectSeq: seq,
        updatedAt: Date.now()
      },
      { merge: true }
    )
    .catch(() => {});
}

async function startOffererCall(remotePeerId) {
  const prevReconnectCount = state.callFullReconnectAttempts;
  closeCallPeerConnection();
  state.callFullReconnectAttempts = prevReconnectCount;
  if (!state.inCall || !remotePeerId) return;

  const callId = `call_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const pc = new RTCPeerConnection(RTC_CONFIG);

  state.callPc = pc;
  state.callRole = 'offerer';
  state.currentCallId = callId;
  state.callRemotePeerId = remotePeerId;
  state.callRemoteWantsVideo = Boolean(state.remotePeer?.isCameraOn);
  state.callIceGen = 1;
  state.callRenegSeq = 0;

  const dc = pc.createDataChannel('cine-amor-ctrl', { ordered: true });
  setupDataChannel(dc);
  attachCallPcCommonHandlers(pc, remotePeerId, callId);

  // Escuta respostas do Answerer em callAnswerDocKey
  state.callSignalUnsub = transport.onSnapshot(
    callAnswerDocKey(),
    (snap) => {
      if (!snap.exists() || state.callPc !== pc || state.currentCallId !== callId || !state.inCall) return;
      const ans = snap.data();
      if (!ans || ans.offererId !== state.user.id || ans.answererId !== remotePeerId) return;
      if (ans.callId !== callId) return;

      // 1. Solicitação de reconnect sincronizado vinda do Answerer
      if (Number(ans.requestReconnectSeq || 0) > state.handledReconnectReqSeq) {
        state.handledReconnectReqSeq = Number(ans.requestReconnectSeq);
        startCallWithPartner(remotePeerId);
        return;
      }

      // 2. ICE Candidates (isolados por geração)
      if (Array.isArray(ans.candidates) && Number(ans.iceGen || 1) === state.callIceGen) {
        if (ans.iceGen !== state.callRemoteIceGen) {
          state.callRemoteIceGen = ans.iceGen;
          state.callAddedRemoteCandidates.clear();
          state.callPendingRemoteCandidates = [];
        }
        for (const cand of ans.candidates) {
          const key = `${cand.candidate}|${cand.sdpMid}|${cand.sdpMLineIndex}`;
          if (state.callAddedRemoteCandidates.has(key)) continue;
          state.callAddedRemoteCandidates.add(key);

          if (pc.remoteDescription) {
            pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          } else {
            state.callPendingRemoteCandidates.push(cand);
          }
        }
      }

      // 3. Answer SDP + fila de renegociação solicitada pelo Answerer
      enqueueCallSignaling(async () => {
        if (state.callPc !== pc || state.currentCallId !== callId || !state.inCall) return;

        if (
          ans.answer &&
          Number(ans.renegSeq) === state.callRenegSeq &&
          pc.signalingState === 'have-local-offer'
        ) {
          await pc.setRemoteDescription(new RTCSessionDescription(ans.answer));
          await flushCallPendingRemoteCandidates(pc);
        }

        const reqReneg = Number(ans.requestRenegSeq || 0);
        if (reqReneg > state.handledRenegReqSeq) {
          state.handledRenegReqSeq = reqReneg;
          state.callRemoteWantsVideo = Boolean(ans.wantsVideo);
          if (ans.wantIceRestart) {
            state.callPendingIceRestart = true;
          }
          state.callPendingReneg = true;
        }

        if (state.callPendingReneg && pc.signalingState === 'stable') {
          const doIceRestart = state.callPendingIceRestart;
          state.callPendingReneg = false;
          state.callPendingIceRestart = false;
          queueMicrotask(() => offererRenegotiate({ iceRestart: doIceRestart }));
        }
      });
    },
    (err) => console.warn('Erro listener answer callPc:', err)
  );

  state.statsInterval = setInterval(refreshRtcStats, 2500);
  await offererRenegotiate();
}

function startAnswererCall(remotePeerId) {
  closeCallPeerConnection();
  if (!state.inCall || !remotePeerId) return;

  state.callRole = 'answerer';
  state.callRemotePeerId = remotePeerId;
  state.statsInterval = setInterval(refreshRtcStats, 2500);

  state.callSignalUnsub = transport.onSnapshot(
    callOfferDocKey(),
    (snap) => {
      if (!snap.exists() || state.callRole !== 'answerer' || !state.inCall) return;
      const off = snap.data();
      if (!off || off.offererId !== remotePeerId || off.answererId !== state.user.id || !off.offer) {
        return;
      }

      enqueueCallSignaling(async () => {
        if (!state.inCall || state.callRole !== 'answerer' || off.offererId !== state.remotePeerId) {
          return;
        }

        // Nova sessão sincronizada iniciada pelo Offerer -> cria callPc limpo
        if (off.callId !== state.currentCallId || !state.callPc) {
          if (state.callPc) {
            try {
              state.callPc.ontrack = null;
              state.callPc.onicecandidate = null;
              state.callPc.oniceconnectionstatechange = null;
              state.callPc.ondatachannel = null;
              state.callPc.close();
            } catch {}
          }
          if (state.dataChannel) {
            try { state.dataChannel.close(); } catch {}
            state.dataChannel = null;
          }

          const pc = new RTCPeerConnection(RTC_CONFIG);
          state.callPc = pc;
          state.currentCallId = off.callId;
          state.handledOfferRenegSeq = 0;
          state.answererRenegReqSeq = 0;
          state.answererReconnectReqSeq = 0;
          state.callIceGen = Number(off.iceGen || 1);
          state.callRemoteIceGen = 0;
          state.callLocalIceCandidates = [];
          state.callPendingRemoteCandidates = [];
          state.callAddedRemoteCandidates.clear();
          state.remoteTracks.mic = null;
          state.remoteTracks.cam = null;
          state.callTransceivers = { audio: null, video: null };
          state.callSenders = { mic: null, cam: null };

          pc.ondatachannel = (event) => {
            if (event.channel && event.channel.label === 'cine-amor-ctrl') {
              setupDataChannel(event.channel);
            }
          };
          attachCallPcCommonHandlers(pc, remotePeerId, off.callId);
        }

        const activePc = state.callPc;
        const incomingSeq = Number(off.renegSeq || 1);
        const offerIceGen = Number(off.iceGen || 1);

        // Novo Offer ou Renegociação -> aplica SDP e responde
        if (incomingSeq > state.handledOfferRenegSeq) {
          state.handledOfferRenegSeq = incomingSeq;
          if (offerIceGen !== state.callIceGen) {
            state.callIceGen = offerIceGen;
            state.callLocalIceCandidates = [];
          }

          await activePc.setRemoteDescription(new RTCSessionDescription(off.offer));
          await syncAnswererTransceivers(activePc);

          const answer = await activePc.createAnswer();
          await activePc.setLocalDescription(answer);

          await transport.setDoc(callAnswerDocKey(), {
            callId: off.callId,
            offererId: off.offererId,
            answererId: state.user.id,
            renegSeq: incomingSeq,
            iceGen: state.callIceGen,
            answer: { type: 'answer', sdp: answer.sdp },
            candidates: state.callLocalIceCandidates,
            requestRenegSeq: state.answererRenegReqSeq,
            wantsVideo: state.isCameraOn,
            requestReconnectSeq: state.answererReconnectReqSeq,
            updatedAt: Date.now()
          });

          await flushCallPendingRemoteCandidates(activePc);

          // Caso Answerer já esteja com câmera ligada mas Offer inicial ainda veio sem m=video
          if (state.isCameraOn && !state.callTransceivers.video) {
            queueMicrotask(() => requestAnswererRenegotiation());
          }
        }

        // Processa ICE candidates do Offerer na geração atual
        if (Array.isArray(off.candidates)) {
          if (offerIceGen !== state.callRemoteIceGen) {
            state.callRemoteIceGen = offerIceGen;
            state.callAddedRemoteCandidates.clear();
            state.callPendingRemoteCandidates = [];
          }
          for (const cand of off.candidates) {
            const key = `${cand.candidate}|${cand.sdpMid}|${cand.sdpMLineIndex}`;
            if (state.callAddedRemoteCandidates.has(key)) continue;
            state.callAddedRemoteCandidates.add(key);

            if (activePc.remoteDescription) {
              activePc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            } else {
              state.callPendingRemoteCandidates.push(cand);
            }
          }
        }
      });
    },
    (err) => console.warn('Erro listener offer callPc:', err)
  );
}

async function startCallWithPartner(remotePeerId) {
  if (!state.inCall || !remotePeerId) return;
  const isOfferer = state.user.id < remotePeerId;
  if (isOfferer) {
    await startOffererCall(remotePeerId);
  } else {
    startAnswererCall(remotePeerId);
  }
}

// ============================================================================
// CONEXÃO 2: screenPc (TRANSMISSÃO DE TELA + ÁUDIO ESTÉREO DEDICADA)
// ============================================================================
function closeScreenPeerConnection() {
  if (state.screenRetryTimer) {
    clearTimeout(state.screenRetryTimer);
    state.screenRetryTimer = null;
  }
  if (state.screenIceFlushTimer) {
    clearTimeout(state.screenIceFlushTimer);
    state.screenIceFlushTimer = null;
  }
  if (state.screenRxUnsub) {
    state.screenRxUnsub();
    state.screenRxUnsub = null;
  }
  if (state.screenPc) {
    try {
      state.screenPc.ontrack = null;
      state.screenPc.onicecandidate = null;
      state.screenPc.oniceconnectionstatechange = null;
      state.screenPc.close();
    } catch {}
    state.screenPc = null;
  }

  state.screenRole = null;
  state.currentScreenId = null;
  state.screenTargetViewerId = null;
  state.screenVideoSender = null;
  state.screenLocalCandidates = [];
  state.screenAddedRemoteCandidates.clear();
  state.screenPendingRemoteCandidates = [];
  state.screenSignalingChain = Promise.resolve();
  state.screenLiveMetrics = null;
  state.remoteTracks.screenVideo = null;
  state.remoteTracks.screenAudio = null;

  if (!state.isScreenSharing && el.screenVideo) el.screenVideo.srcObject = null;
  if (el.remoteScreenAudio) el.remoteScreenAudio.srcObject = null;
  updateDiagnosticsUI();
}

function enqueueScreenSignaling(taskFn) {
  state.screenSignalingChain = state.screenSignalingChain
    .then(() => taskFn())
    .catch((err) => console.warn('Erro na sinalização da tela:', err));
  return state.screenSignalingChain;
}

async function flushPendingScreenIceCandidates(targetPc) {
  if (!targetPc || !targetPc.remoteDescription) return;
  while (state.screenPendingRemoteCandidates.length > 0) {
    const c = state.screenPendingRemoteCandidates.shift();
    try {
      await targetPc.addIceCandidate(new RTCIceCandidate(c));
    } catch {
      // Ignore stale candidate
    }
  }
}

function scheduleScreenIceFlush(role, screenId, broadcasterId, viewerId, targetPc) {
  if (state.screenIceFlushTimer) clearTimeout(state.screenIceFlushTimer);
  state.screenIceFlushTimer = setTimeout(async () => {
    if (!state.inCall || state.screenPc !== targetPc || state.currentScreenId !== screenId) return;
    try {
      if (role === 'broadcaster') {
        await transport.setDoc(
          screenTxDocKey(),
          {
            active: true,
            screenId,
            broadcasterId,
            viewerId,
            candidates: state.screenLocalCandidates,
            updatedAt: Date.now()
          },
          { merge: true }
        );
      } else {
        await transport.setDoc(
          screenRxDocKey(),
          {
            screenId,
            broadcasterId,
            viewerId,
            candidates: state.screenLocalCandidates,
            updatedAt: Date.now()
          },
          { merge: true }
        );
      }
    } catch (err) {
      console.warn('Erro ao enviar ICE de tela:', err);
    }
  }, 90);
}

async function startScreenBroadcastToViewer(viewerId) {
  if (!state.inCall || !state.isScreenSharing || !state.localScreenStream || !viewerId) return;

  closeScreenPeerConnection();

  const screenId = `scr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const pc = new RTCPeerConnection(RTC_CONFIG);
  state.screenPc = pc;
  state.screenRole = 'broadcaster';
  state.currentScreenId = screenId;
  state.screenTargetViewerId = viewerId;

  const vidTrack = state.localScreenStream.getVideoTracks()[0] || null;
  const audTrack = state.localScreenStream.getAudioTracks()[0] || null;

  if (vidTrack) {
    state.screenVideoSender = pc.addTrack(vidTrack, state.localScreenStream);
    preferHardwareVideoCodecs(pc, state.screenVideoSender);
  }
  if (audTrack) {
    pc.addTrack(audTrack, state.localScreenStream);
  }

  pc.onicecandidate = (event) => {
    if (!event.candidate || state.screenPc !== pc || state.currentScreenId !== screenId) return;
    state.screenLocalCandidates.push(event.candidate.toJSON());
    scheduleScreenIceFlush('broadcaster', screenId, state.user.id, viewerId, pc);
  };

  pc.oniceconnectionstatechange = () => {
    if (state.screenPc !== pc || state.currentScreenId !== screenId) return;
    const ice = pc.iceConnectionState;
    if (ice === 'connected' || ice === 'completed') {
      state.screenRetryCount = 0;
      if (state.screenVideoSender) applyScreenVideoQualityParams(state.screenVideoSender);
      refreshRtcStats();
    } else if (
      ice === 'failed' &&
      state.inCall &&
      state.isScreenSharing &&
      state.remotePeerId === viewerId &&
      state.screenRetryCount < 2
    ) {
      state.screenRetryCount += 1;
      if (state.screenRetryTimer) clearTimeout(state.screenRetryTimer);
      state.screenRetryTimer = setTimeout(() => {
        if (state.inCall && state.isScreenSharing && state.remotePeerId === viewerId && state.screenPc === pc) {
          startScreenBroadcastToViewer(viewerId);
        }
      }, 2000);
    }
    updateDiagnosticsUI();
  };

  // Escuta resposta do espectador em screenRxDocKey
  state.screenRxUnsub = transport.onSnapshot(screenRxDocKey(), (snap) => {
    if (!snap.exists() || state.screenPc !== pc || state.currentScreenId !== screenId) return;
    const rx = snap.data();
    if (!rx || rx.screenId !== screenId || rx.broadcasterId !== state.user.id || rx.viewerId !== viewerId) {
      return;
    }

    enqueueScreenSignaling(async () => {
      if (state.screenPc !== pc || state.currentScreenId !== screenId) return;

      if (rx.answer && pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(rx.answer));
        await flushPendingScreenIceCandidates(pc);
        if (state.screenVideoSender) {
          await applyScreenVideoQualityParams(state.screenVideoSender);
        }
      }

      if (Array.isArray(rx.candidates)) {
        for (const cand of rx.candidates) {
          const key = `${cand.candidate}|${cand.sdpMid}|${cand.sdpMLineIndex}`;
          if (state.screenAddedRemoteCandidates.has(key)) continue;
          state.screenAddedRemoteCandidates.add(key);

          if (pc.remoteDescription) {
            pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          } else {
            state.screenPendingRemoteCandidates.push(cand);
          }
        }
      }
    });
  });

  const offer = await pc.createOffer();
  const sdp = optimizeScreenSdp(offer.sdp, state.screenQuality);
  await pc.setLocalDescription({ type: 'offer', sdp });

  await transport.setDoc(screenTxDocKey(), {
    active: true,
    screenId,
    broadcasterId: state.user.id,
    viewerId,
    hasAudio: Boolean(audTrack),
    quality: state.screenQuality,
    offer: { type: 'offer', sdp },
    candidates: state.screenLocalCandidates,
    updatedAt: Date.now()
  });

  updateDiagnosticsUI();
}

function handleScreenTxSnapshot(snap) {
  if (!state.inCall) return;
  const tx = snap.exists() ? snap.data() : null;

  // Se eu sou o transmissor ativo desse documento, ignoro no handler de espectador
  if (state.screenRole === 'broadcaster' && tx?.broadcasterId === state.user.id) {
    return;
  }

  if (!tx || !tx.active || tx.broadcasterId !== state.remotePeerId) {
    if (state.screenRole === 'viewer') {
      closeScreenPeerConnection();
      applyRemoteMediaRender();
    }
    return;
  }

  if (tx.viewerId !== state.user.id || !tx.offer) return;

  // Se eu também estava compartilhando tela localmente, cedo o palco sem apagar o doc do parceiro
  if (state.isScreenSharing) {
    stopScreenShare(false);
  }

  enqueueScreenSignaling(async () => {
    if (!state.inCall || tx.broadcasterId !== state.remotePeerId || !tx.active) return;

    if (tx.screenId !== state.currentScreenId || state.screenRole !== 'viewer' || !state.screenPc) {
      closeScreenPeerConnection();
      const pc = new RTCPeerConnection(RTC_CONFIG);
      state.screenPc = pc;
      state.screenRole = 'viewer';
      state.currentScreenId = tx.screenId;

      pc.ontrack = (event) => {
        if (state.screenPc !== pc) return;
        const track = event.track;
        if (track.kind === 'video') {
          state.remoteTracks.screenVideo = track;
        } else if (track.kind === 'audio') {
          state.remoteTracks.screenAudio = track;
        }
        track.onunmute = () => applyRemoteMediaRender();
        track.onmute = () => applyRemoteMediaRender();
        track.onended = () => {
          if (track.kind === 'video' && state.remoteTracks.screenVideo === track) {
            state.remoteTracks.screenVideo = null;
          } else if (track.kind === 'audio' && state.remoteTracks.screenAudio === track) {
            state.remoteTracks.screenAudio = null;
          }
          applyRemoteMediaRender();
        };
        applyRemoteMediaRender();
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate || state.screenPc !== pc || state.currentScreenId !== tx.screenId) return;
        state.screenLocalCandidates.push(event.candidate.toJSON());
        scheduleScreenIceFlush('viewer', tx.screenId, tx.broadcasterId, state.user.id, pc);
      };

      pc.oniceconnectionstatechange = () => {
        if (state.screenPc !== pc) return;
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          refreshRtcStats();
        }
        updateDiagnosticsUI();
      };

      await pc.setRemoteDescription(new RTCSessionDescription(tx.offer));
      const answer = await pc.createAnswer();
      const ansSdp = optimizeScreenSdp(answer.sdp, tx.quality || 'hd');
      await pc.setLocalDescription({ type: 'answer', sdp: ansSdp });

      await transport.setDoc(screenRxDocKey(), {
        screenId: tx.screenId,
        broadcasterId: tx.broadcasterId,
        viewerId: state.user.id,
        answer: { type: 'answer', sdp: ansSdp },
        candidates: state.screenLocalCandidates,
        updatedAt: Date.now()
      });
    }

    const activePc = state.screenPc;
    if (activePc && Array.isArray(tx.candidates)) {
      for (const cand of tx.candidates) {
        const key = `${cand.candidate}|${cand.sdpMid}|${cand.sdpMLineIndex}`;
        if (state.screenAddedRemoteCandidates.has(key)) continue;
        state.screenAddedRemoteCandidates.add(key);

        if (activePc.remoteDescription) {
          activePc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        } else {
          state.screenPendingRemoteCandidates.push(cand);
        }
      }
    }
  });
}

function subscribeScreenSignaling() {
  if (state.screenTxUnsub) {
    state.screenTxUnsub();
    state.screenTxUnsub = null;
  }
  state.screenTxUnsub = transport.onSnapshot(screenTxDocKey(), handleScreenTxSnapshot, (err) => {
    console.warn('Erro listener screen tx:', err);
  });
}

// ============================================================================
// DIAGNÓSTICO EM TEMPO REAL
// ============================================================================
async function refreshRtcStats() {
  if (state.callPc) {
    try {
      const stats = await state.callPc.getStats();
      let activePair = null;
      stats.forEach((report) => {
        if (report.type === 'candidate-pair' && report.nominated && report.state === 'succeeded') {
          activePair = report;
        }
      });
      if (activePair) {
        const localCand = stats.get(activePair.localCandidateId);
        const remoteCand = stats.get(activePair.remoteCandidateId);
        const usesRelay =
          localCand?.candidateType === 'relay' || remoteCand?.candidateType === 'relay';
        state.lastRouteType = usesRelay ? 'TURN Relay (Firewall Bypass)' : 'P2P Direto';
        if (typeof activePair.currentRoundTripTime === 'number' && !state.lastRttMs) {
          state.lastRttMs = Math.round(activePair.currentRoundTripTime * 1000);
        }
      }
    } catch {
      // Ignore stats errors
    }
  }

  if (state.screenPc && (state.isScreenSharing || state.screenRole === 'viewer')) {
    try {
      const stats = await state.screenPc.getStats();
      const targetType = state.isScreenSharing ? 'outbound-rtp' : 'inbound-rtp';
      let videoRtp = null;
      let activePair = null;

      stats.forEach((report) => {
        if (report.type === targetType && report.kind === 'video') {
          if (!videoRtp || (report.bytesSent || report.bytesReceived || 0) > (videoRtp.bytesSent || videoRtp.bytesReceived || 0)) {
            videoRtp = report;
          }
        }
        if (report.type === 'candidate-pair' && report.nominated && report.state === 'succeeded') {
          activePair = report;
        }
      });

      if (videoRtp) {
        const nowTs = videoRtp.timestamp || Date.now();
        const totalBytes = Number(state.isScreenSharing ? videoRtp.bytesSent : videoRtp.bytesReceived) || 0;
        const prev = state.screenLiveMetrics;
        let mbps = prev?.mbps ?? null;
        if (prev && prev.prevTs && nowTs > prev.prevTs && totalBytes >= prev.prevBytes) {
          const dtSec = (nowTs - prev.prevTs) / 1000;
          if (dtSec > 0.2) {
            mbps = ((totalBytes - prev.prevBytes) * 8) / (dtSec * 1_000_000);
          }
        }

        const codecReport = videoRtp.codecId ? stats.get(videoRtp.codecId) : null;
        const codecName = codecReport?.mimeType ? codecReport.mimeType.replace('video/', '').toUpperCase() : '';
        let routeLabel = '';
        if (activePair) {
          const lc = stats.get(activePair.localCandidateId);
          const rc = stats.get(activePair.remoteCandidateId);
          const usesTurn = lc?.candidateType === 'relay' || rc?.candidateType === 'relay';
          routeLabel = usesTurn ? 'TURN' : 'P2P';
        }

        state.screenLiveMetrics = {
          width: videoRtp.frameWidth || 0,
          height: videoRtp.frameHeight || 0,
          fps: videoRtp.framesPerSecond ? Math.round(videoRtp.framesPerSecond) : 0,
          mbps,
          codec: codecName,
          route: routeLabel,
          limitReason:
            videoRtp.qualityLimitationReason && videoRtp.qualityLimitationReason !== 'none'
              ? videoRtp.qualityLimitationReason
              : '',
          prevBytes: totalBytes,
          prevTs: nowTs
        };
      }
    } catch {
      // Ignore screen stats errors
    }
  } else {
    state.screenLiveMetrics = null;
  }

  updateDiagnosticsUI();
}

function updateDiagnosticsUI() {
  if (el.diagFirebase) el.diagFirebase.textContent = state.firebaseReady ? 'Ativa' : 'Offline';
  if (el.diagIce) el.diagIce.textContent = state.callPc ? state.callPc.iceConnectionState : 'Desconectado';
  if (el.diagRtt) el.diagRtt.textContent = state.lastRttMs ? `${state.lastRttMs} ms` : '—';
  if (el.diagRoute) el.diagRoute.textContent = state.lastRouteType;
  if (el.diagSlot0) el.diagSlot0.textContent = state.remoteTracks.mic ? 'Recebendo áudio' : 'Inativo';
  if (el.diagSlot1) {
    el.diagSlot1.textContent =
      state.remotePeer?.isCameraOn && state.remoteTracks.cam ? 'Vídeo ativo' : 'Desligada';
  }
  if (el.diagSlot2) {
    const screenIce = state.screenPc ? state.screenPc.iceConnectionState : '';
    const isScreenActive =
      state.isScreenSharing || (state.screenRole === 'viewer' && state.remoteTracks.screenVideo);
    if (!isScreenActive) {
      el.diagSlot2.textContent = 'Standby';
    } else if (state.screenLiveMetrics && state.screenLiveMetrics.width > 0) {
      const m = state.screenLiveMetrics;
      const parts = [`${m.width}x${m.height}`];
      if (m.fps) parts[0] += ` @ ${m.fps}fps`;
      if (m.mbps !== null) parts.push(`${m.mbps.toFixed(1)} Mbps`);
      if (m.codec) parts.push(m.codec);
      if (m.route) parts.push(m.route);
      let summary = parts.join(' • ');
      if (m.limitReason) summary += ` (limit: ${m.limitReason})`;
      el.diagSlot2.textContent = summary;
    } else {
      el.diagSlot2.textContent = `Transmitindo (${screenIce || 'ativo'})`;
    }
  }
  if (el.diagSlot3) {
    const hasScreenAudioLive =
      (state.isScreenSharing && state.hasScreenAudio) ||
      (state.screenRole === 'viewer' && state.remoteTracks.screenAudio);
    el.diagSlot3.textContent = hasScreenAudioLive ? 'Áudio estéreo OK' : 'Sem áudio';
  }
}

// ============================================================================
// PRESENÇA DA SALA (ISOLADA DO SDP — ZERO CORRIDAS DE HEARTBEAT)
// ============================================================================
async function writeMyPresence(customPayload = null) {
  if (!state.inCall) return;
  try {
    await transport.setDoc(
      presenceDocKey(),
      {
        peers: { [state.user.id]: customPayload || buildMyPresencePayload() },
        updatedAt: Date.now()
      },
      { merge: true }
    );
  } catch (err) {
    if (err?.code === 'permission-denied') {
      showAuthUnlockModal();
    } else {
      console.warn('Erro ao gravar presença na sala:', err);
    }
  }
}

function subscribeRoom() {
  if (state.presenceUnsub) {
    state.presenceUnsub();
    state.presenceUnsub = null;
  }

  state.presenceUnsub = transport.onSnapshot(
    presenceDocKey(),
    (snapshot) => {
      state.firebaseReady = true;
      if (el.signalingDot) el.signalingDot.className = 'status-dot connected';
      hideAuthUnlockModal();

      const data = snapshot.exists() ? snapshot.data() : {};
      const activePeers = getActivePeersFromSnapshot(data.peers);
      state.lobbyPeers = activePeers;

      const otherIds = Object.keys(activePeers)
        .filter((pid) => pid !== state.user.id)
        .sort((a, b) => (activePeers[b].lastSeen || 0) - (activePeers[a].lastSeen || 0));
      const partnerId = otherIds[0] || null;
      const partner = partnerId ? activePeers[partnerId] : null;

      if (!state.inCall) {
        state.remotePeerId = partnerId;
        state.remotePeer = partner;
        updateProfileVisuals();
        updateDiagnosticsUI();
        return;
      }

      const previousPartnerId = state.remotePeerId;
      state.remotePeerId = partnerId;
      state.remotePeer = partner;

      if (partnerId && partnerId !== previousPartnerId) {
        playSfx('join');
        showToast(`💜 ${partner?.name || 'Seu amor'} entrou na sala!`);
        state.callFullReconnectAttempts = 0;
        startCallWithPartner(partnerId);

        if (state.isScreenSharing && state.localScreenStream) {
          startScreenBroadcastToViewer(partnerId);
        }
        if (state.isVirtualBrowserActive && state.virtualBrowserEmbedUrl) {
          setTimeout(
            () => sendControlMessage('vb_sync', { active: true, embedUrl: state.virtualBrowserEmbedUrl }),
            700
          );
        }
      } else if (!partnerId && previousPartnerId) {
        playSfx('leave');
        showToast('👋 Parceiro saiu da sessão.');
        closeCallPeerConnection();
        if (state.screenRole === 'viewer') closeScreenPeerConnection();
        if (state.pinnedUser === 'remote') togglePinSwap('remote');
        updateRtcStatusUI('Aguardando parceiro...', 'waiting');
        applyRemoteMediaRender();
      } else if (partnerId && !state.callPc && !state.callSignalUnsub) {
        startCallWithPartner(partnerId);
        if (state.isScreenSharing && state.localScreenStream) {
          startScreenBroadcastToViewer(partnerId);
        }
      }

      updateProfileVisuals();
      applyRemoteMediaRender();
    },
    (err) => {
      console.warn('Erro presença Firestore:', err);
      state.firebaseReady = false;
      if (el.signalingDot) el.signalingDot.className = 'status-dot error';
      if (err?.code === 'permission-denied') {
        showAuthUnlockModal();
      }
      updateDiagnosticsUI();
    }
  );
}

// ============================================================================
// DISPOSITIVOS, MICROFONE, CÂMERA E TELA (COM FALLBACKS AUTOMÁTICOS)
// ============================================================================
async function populateDeviceSelects() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const mics = devices.filter((d) => d.kind === 'audioinput');
    const cams = devices.filter((d) => d.kind === 'videoinput');
    const speakers = devices.filter((d) => d.kind === 'audiooutput');

    const fill = (selectEl, items, selectedId, fallbackLabel) => {
      if (!selectEl) return;
      selectEl.innerHTML = '';
      if (items.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = `Nenhum ${fallbackLabel} encontrado`;
        selectEl.appendChild(opt);
        return;
      }
      items.forEach((dev, i) => {
        const opt = document.createElement('option');
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `${fallbackLabel} ${i + 1}`;
        if (dev.deviceId === selectedId) opt.selected = true;
        selectEl.appendChild(opt);
      });
    };

    fill(el.micSelect, mics, state.selectedMicId, 'Microfone');
    fill(el.camSelect, cams, state.selectedCamId, 'Câmera');
    fill(el.speakerSelect, speakers, state.selectedSpeakerId, 'Alto-falante');
  } catch (err) {
    console.warn('Erro ao listar dispositivos:', err);
  }
}

async function acquireMicrophoneStream() {
  if (IS_LOOPBACK_TEST) return createSyntheticMicStream();

  const primary = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    ...(state.selectedMicId ? { deviceId: { ideal: state.selectedMicId } } : {})
  };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: primary, video: false });
  } catch (err) {
    if (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError') {
      return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
    throw err;
  }
}

async function acquireCameraStream() {
  if (IS_LOOPBACK_TEST) return createSyntheticCameraStream();

  const primaryVideo = {
    width: { ideal: 1280 },
    height: { ideal: 720 },
    ...(state.selectedCamId ? { deviceId: { ideal: state.selectedCamId } } : { facingMode: 'user' })
  };

  try {
    return await navigator.mediaDevices.getUserMedia({ video: primaryVideo, audio: false });
  } catch (err) {
    if (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError') {
      // Fallback caso deviceId salvo ou 720p tenha falhado no hardware
      state.selectedCamId = '';
      if (!IS_LOOPBACK_TEST) localStorage.removeItem('cinema_cam_id');
      return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
    throw err;
  }
}

async function acquireScreenStream() {
  if (IS_LOOPBACK_TEST) return createSyntheticScreenStream();

  const preset = getScreenQualityPreset(state.screenQuality);
  const videoIdeal = {
    cursor: 'always',
    frameRate: { ideal: preset.fps },
    width: { ideal: preset.width },
    height: { ideal: preset.height }
  };
  const attempts = [
    {
      video: videoIdeal,
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      },
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'include'
    },
    { video: videoIdeal, audio: true, systemAudio: 'include' },
    { video: true, audio: true },
    { video: true, audio: false }
  ];

  let lastErr = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getDisplayMedia(constraints);
    } catch (err) {
      lastErr = err;
      // Se usuário cancelou na janela do navegador, não reabrir o seletor em loop!
      if (err?.name === 'AbortError' || err?.name === 'NotAllowedError') {
        throw err;
      }
      if (err?.name !== 'OverconstrainedError' && err?.name !== 'TypeError' && err?.name !== 'NotSupportedError') {
        throw err;
      }
    }
  }
  throw lastErr;
}

async function togglePrecheckMic() {
  if (state.precheckActive) {
    stopPrecheckMic();
    return;
  }
  try {
    state.precheckStream = await acquireMicrophoneStream();
    state.precheckActive = true;
    el.precheckMicBtn.classList.add('active');
    el.precheckMicLabel.textContent = 'Microfone OK';
    state.micAnalyserStop = attachVuMeter(state.precheckStream, el.precheckVuFill);
    populateDeviceSelects();
  } catch (err) {
    showToast(`⚠️ Microfone indisponível (${err?.name || 'bloqueado'}).`);
  }
}

function stopPrecheckMic() {
  if (state.micAnalyserStop) {
    state.micAnalyserStop();
    state.micAnalyserStop = null;
  }
  if (state.precheckStream) {
    stopSyntheticHelper(state.precheckStream);
    state.precheckStream.getTracks().forEach((t) => t.stop());
    state.precheckStream = null;
  }
  state.precheckActive = false;
  if (el.precheckMicBtn) el.precheckMicBtn.classList.remove('active');
  if (el.precheckMicLabel) el.precheckMicLabel.textContent = 'Testar Microfone';
}

// ============================================================================
// ENTRAR E SAIR DA SESSÃO
// ============================================================================
async function enterCall() {
  if (state.inCall) return;

  const others = Object.keys(state.lobbyPeers).filter((pid) => pid !== state.user.id);
  if (others.length >= 2) {
    showToast('🚫 Sala lotada! Máximo 2 participantes VIP por sala.');
    return;
  }

  el.enterCallBtn.disabled = true;
  getAudioCtx();

  try {
    if (state.precheckStream) {
      if (state.micAnalyserStop) {
        state.micAnalyserStop();
        state.micAnalyserStop = null;
      }
      state.localMicStream = state.precheckStream;
      state.precheckStream = null;
      state.precheckActive = false;
    } else {
      try {
        state.localMicStream = await acquireMicrophoneStream();
      } catch (micErr) {
        console.warn('Sem microfone (modo ouvinte):', micErr);
        state.localMicStream = null;
      }
    }

    if (state.localMicStream) {
      state.isMuted = false;
      state.micAnalyserStop = attachVuMeter(state.localMicStream, el.activeMicVuFill, (speaking) => {
        state.isSpeaking = speaking;
        el.localTile.classList.toggle('speaking', speaking);
        sendControlMessage('speaking', { speaking });
      });
    } else {
      state.isMuted = true;
      showToast('⚠️ Microfone indisponível — você entrou no modo ouvinte.');
    }

    state.inCall = true;
    state.joinedAt = Date.now();
    state.assignedRole = others.length === 0 ? 'Usuário 1' : 'Usuário 2';

    el.lobbySection.style.display = 'none';
    el.callGrid.style.display = 'flex';
    el.openChatBtn.style.display = 'inline-flex';
    el.rtcStatusPill.style.display = 'inline-flex';
    el.toggleMicBtn.classList.toggle('muted', state.isMuted);

    startCallTimer();
    playSfx('join');
    populateDeviceSelects();
    updateProfileVisuals();
    updateRtcStatusUI(
      state.remotePeerId ? 'Conectando ao parceiro...' : 'Aguardando parceiro...',
      'waiting'
    );

    subscribeScreenSignaling();
    await writeMyPresence();
    syncCallStateToExtension();

    if (state.remotePeerId) {
      startCallWithPartner(state.remotePeerId);
    }

    if (state.heartbeatInterval) clearInterval(state.heartbeatInterval);
    state.heartbeatInterval = setInterval(() => writeMyPresence(), HEARTBEAT_MS);
  } catch (err) {
    console.error('Erro ao entrar na chamada:', err);
    showToast('Erro ao entrar na sala.');
  } finally {
    el.enterCallBtn.disabled = false;
  }
}

async function leaveCall() {
  if (!state.inCall) return;
  playSfx('leave');
  stopCallTimer();
  stopAlarmSound();

  if (state.heartbeatInterval) {
    clearInterval(state.heartbeatInterval);
    state.heartbeatInterval = null;
  }
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }

  sendControlMessage('state', { ...buildMyPresencePayload(), inCall: false });

  if (state.micAnalyserStop) {
    state.micAnalyserStop();
    state.micAnalyserStop = null;
  }
  if (state.remoteSpeechAnalyserStop) {
    state.remoteSpeechAnalyserStop();
    state.remoteSpeechAnalyserStop = null;
  }
  state.remoteSpeakingDc = false;
  state.remoteSpeakingAudio = false;
  if (state.voiceBoostSource) {
    try { state.voiceBoostSource.disconnect(); } catch {}
    state.voiceBoostSource = null;
  }
  if (state.voiceBoostGain) {
    try { state.voiceBoostGain.disconnect(); } catch {}
    state.voiceBoostGain = null;
  }

  const wasBroadcaster = state.isScreenSharing || state.screenRole === 'broadcaster';
  const prevRole = state.callRole;

  [state.localMicStream, state.localCamStream, state.localScreenStream].forEach((s) => {
    if (s) {
      stopSyntheticHelper(s);
      s.getTracks().forEach((t) => t.stop());
    }
  });
  state.localMicStream = null;
  state.localCamStream = null;
  state.localScreenStream = null;

  if (state.isVirtualBrowserActive) {
    unmountVirtualBrowser(false);
  }

  if (state.screenTxUnsub) {
    state.screenTxUnsub();
    state.screenTxUnsub = null;
  }

  closeScreenPeerConnection();
  closeCallPeerConnection();

  if (state.pinnedUser) {
    restoreStageLayout();
  }

  state.inCall = false;
  state.isCameraOn = false;
  state.isScreenSharing = false;
  state.hasScreenAudio = false;
  state.isDeafened = false;
  state.mutedByDeafen = false;
  updatePartnerSpeakingState();
  syncCallStateToExtension();

  try {
    await transport.updateDoc(presenceDocKey(), {
      [`peers.${state.user.id}`]: transport.deleteFieldSentinel()
    });
    if (prevRole === 'offerer') {
      await transport.deleteDoc(callOfferDocKey()).catch(() => {});
    } else if (prevRole === 'answerer') {
      await transport.deleteDoc(callAnswerDocKey()).catch(() => {});
    }
    if (wasBroadcaster) {
      await transport.setDoc(
        screenTxDocKey(),
        { active: false, broadcasterId: state.user.id, updatedAt: Date.now() },
        { merge: true }
      ).catch(() => {});
    }
  } catch {
    // Ignore cleanup errors on exit
  }

  el.localVideo.srcObject = null;
  el.localAvatarPlaceholder.style.display = 'flex';
  el.callGrid.style.display = 'none';
  el.lobbySection.style.display = 'flex';
  el.openChatBtn.style.display = 'none';
  el.rtcStatusPill.style.display = 'none';
  el.chatPanel.style.display = 'none';
  el.toggleCameraBtn.classList.remove('active');
  el.toggleScreenBtn.classList.remove('active');
  el.toggleDeafenBtn.classList.remove('muted');
  el.screenBtnLabel.textContent = 'Projetar';

  updateProfileVisuals();
}

// ============================================================================
// CONTROLES DE MÍDIA EM CHAMADA (MIC, CÂMERA E TELA INDEPENDENTES)
// ============================================================================
async function toggleMute(silent = false) {
  if (!state.inCall) return;

  if (!state.localMicStream) {
    try {
      state.localMicStream = await acquireMicrophoneStream();
      const micTrack = state.localMicStream.getAudioTracks()[0];
      if (state.callPc && micTrack) {
        if (state.callRole === 'offerer') {
          await offererRenegotiate();
        } else if (state.callRole === 'answerer') {
          if (state.callTransceivers.audio) {
            state.callTransceivers.audio.direction = 'sendrecv';
            await state.callTransceivers.audio.sender.replaceTrack(micTrack);
          }
          await requestAnswererRenegotiation();
        }
      }
      state.micAnalyserStop = attachVuMeter(state.localMicStream, el.activeMicVuFill, (speaking) => {
        state.isSpeaking = speaking;
        el.localTile.classList.toggle('speaking', speaking);
        sendControlMessage('speaking', { speaking });
      });
      state.isMuted = false;
    } catch (err) {
      showToast(`⚠️ Microfone indisponível (${err?.name || 'erro'}).`);
      return;
    }
  } else {
    state.isMuted = !state.isMuted;
    state.localMicStream.getAudioTracks().forEach((t) => {
      t.enabled = !state.isMuted;
    });
  }

  if (!silent) {
    state.mutedByDeafen = false;
    playSfx(state.isMuted ? 'mute' : 'unmute');
  }
  el.toggleMicBtn.classList.toggle('muted', state.isMuted);
  if (el.localMutedBadge) el.localMutedBadge.style.display = state.isMuted ? 'inline-block' : 'none';
  syncStateToPartner();
}

function toggleDeafen() {
  state.isDeafened = !state.isDeafened;
  el.toggleDeafenBtn.classList.toggle('muted', state.isDeafened);
  updatePartnerSpeakingState();
  applyAudioVolumes();
  playSfx(state.isDeafened ? 'mute' : 'unmute');

  if (state.isDeafened) {
    if (!state.isMuted) {
      state.mutedByDeafen = true;
      toggleMute(true);
    } else {
      syncStateToPartner();
    }
  } else if (state.mutedByDeafen) {
    state.mutedByDeafen = false;
    if (state.isMuted) {
      toggleMute(true);
    } else {
      syncStateToPartner();
    }
  } else {
    syncStateToPartner();
  }
}

async function toggleCamera() {
  if (!state.inCall) return;

  if (state.isCameraOn) {
    if (state.localCamStream) {
      stopSyntheticHelper(state.localCamStream);
      state.localCamStream.getTracks().forEach((t) => t.stop());
      state.localCamStream = null;
    }
    el.localVideo.srcObject = null;
    el.localAvatarPlaceholder.style.display = 'flex';
    el.toggleCameraBtn.classList.remove('active');
    state.isCameraOn = false;
    playSfx('screen_off');

    if (state.callPc) {
      if (state.callRole === 'offerer') {
        await offererRenegotiate();
      } else if (state.callRole === 'answerer') {
        if (state.callTransceivers.video) {
          await state.callTransceivers.video.sender.replaceTrack(null).catch(() => {});
          state.callSenders.cam = null;
        }
        await requestAnswererRenegotiation();
      }
    }
  } else {
    try {
      const camStream = await acquireCameraStream();
      const camTrack = camStream.getVideoTracks()[0];
      if (!camTrack) throw new Error('Nenhum track de vídeo obtido da câmera.');

      if (state.localCamStream) {
        stopSyntheticHelper(state.localCamStream);
        state.localCamStream.getTracks().forEach((t) => t.stop());
      }
      state.localCamStream = camStream;
      state.isCameraOn = true;

      attachStreamToVideo(el.localVideo, camStream);
      el.localAvatarPlaceholder.style.display = 'none';
      el.toggleCameraBtn.classList.add('active');
      playSfx('screen_on');

      if (state.callPc) {
        if (state.callRole === 'offerer') {
          await offererRenegotiate();
        } else if (state.callRole === 'answerer') {
          if (state.callTransceivers.video) {
            state.callTransceivers.video.direction = 'sendrecv';
            await state.callTransceivers.video.sender.replaceTrack(camTrack);
            state.callSenders.cam = state.callTransceivers.video.sender;
          }
          await requestAnswererRenegotiation();
        }
      }

      camTrack.onended = () => {
        if (state.isCameraOn && state.localCamStream === camStream) {
          toggleCamera();
        }
      };

      populateDeviceSelects();
    } catch (err) {
      const msgMap = {
        NotAllowedError: 'Permissão de câmera negada no navegador.',
        NotFoundError: 'Nenhuma câmera conectada neste dispositivo.',
        NotReadableError: 'Câmera ocupada por outro aplicativo (Zoom/OBS/Discord).'
      };
      showToast(`⚠️ ${msgMap[err?.name] || `Erro na câmera: ${err?.message || err?.name}`}`);
      return;
    }
  }

  syncStateToPartner();
  updateDiagnosticsUI();
}

async function attachAndBroadcastScreenStream(newStream) {
  if (!state.inCall || !newStream) return;

  if (state.isVirtualBrowserActive) {
    unmountVirtualBrowser(true);
  }

  const vidTrack = newStream.getVideoTracks()[0] || null;
  const audTrack = newStream.getAudioTracks()[0] || null;
  if (!vidTrack) throw new Error('Track de vídeo da tela não disponível.');

  if ('contentHint' in vidTrack) vidTrack.contentHint = 'detail';
  if (audTrack && 'contentHint' in audTrack) audTrack.contentHint = 'music';

  if (state.localScreenStream) {
    stopSyntheticHelper(state.localScreenStream);
    state.localScreenStream.getTracks().forEach((t) => t.stop());
  }

  state.localScreenStream = newStream;
  state.isScreenSharing = true;
  state.hasScreenAudio = Boolean(audTrack);
  state.screenRetryCount = 0;

  console.info('[CineAmor] Tela capturada:', {
    hasVideo: Boolean(vidTrack),
    hasAudio: Boolean(audTrack),
    audioLabel: audTrack?.label || null
  });

  el.toggleScreenBtn.classList.add('active');
  el.screenBtnLabel.textContent = 'Parar Tela';

  vidTrack.onended = () => {
    if (state.isScreenSharing && state.localScreenStream === newStream) {
      stopScreenShare(true);
    }
  };

  playSfx('screen_on');
  applyRemoteMediaRender();
  syncStateToPartner();
  syncCallStateToExtension();

  if (state.remotePeerId) {
    await startScreenBroadcastToViewer(state.remotePeerId);
  }

  if (state.hasScreenAudio) {
    showToast('🎬 Tela transmitida com áudio estéreo de cinema!');
  } else {
    showToast('💡 Tela transmitida sem som. Para som do filme, escolha uma Guia do Chrome ou marque "Compartilhar áudio".');
  }
}

async function startScreenShare() {
  if (!state.inCall) return;

  if (state.isVirtualBrowserActive) {
    unmountVirtualBrowser(true);
  }

  try {
    const newStream = await acquireScreenStream();
    await attachAndBroadcastScreenStream(newStream);
  } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'NotAllowedError') {
      showToast('Transmissão cancelada ou permissão negada.');
    } else {
      showToast(`⚠️ Erro ao transmitir tela: ${err?.message || err?.name || 'falha desconhecida'}`);
    }
  }
}

async function stopScreenShare(clearRemoteDoc = true) {
  const wasBroadcaster = state.isScreenSharing || state.screenRole === 'broadcaster';
  const prevScreenId = state.currentScreenId;

  if (state.screenRole === 'broadcaster') {
    closeScreenPeerConnection();
  }

  if (state.localScreenStream) {
    stopSyntheticHelper(state.localScreenStream);
    state.localScreenStream.getTracks().forEach((t) => t.stop());
    state.localScreenStream = null;
  }

  if (state.isScreenSharing) playSfx('screen_off');
  state.isScreenSharing = false;
  state.hasScreenAudio = false;
  el.toggleScreenBtn.classList.remove('active');
  el.screenBtnLabel.textContent = 'Projetar';

  applyRemoteMediaRender();
  syncStateToPartner();
  syncCallStateToExtension();

  if (clearRemoteDoc && wasBroadcaster) {
    await transport
      .setDoc(
        screenTxDocKey(),
        {
          active: false,
          screenId: prevScreenId,
          broadcasterId: state.user.id,
          updatedAt: Date.now()
        },
        { merge: true }
      )
      .catch(() => {});
  }
}

// ============================================================================
// HYPERBEAM NAVEGADOR VIRTUAL COMPARTILHADO
// ============================================================================
async function createHyperbeamSession(apiKey) {
  const cleanKey = (apiKey || HYPERBEAM_DEFAULT_API_KEY).trim();
  const payload = { start_url: 'https://www.google.com', offline_timeout: 3600 };
  const proxyUrl = `https://vercel-cors-proxy.vercel.app/api/proxy?url=${encodeURIComponent('https://engine.hyperbeam.com/v0/vm')}`;

  for (const url of [proxyUrl, 'https://engine.hyperbeam.com/v0/vm']) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        if (data.session_id) state.virtualBrowserSessionId = data.session_id;
        if (data.embed_url) return data.embed_url;
      }
    } catch {
      // Fallback next URL
    }
  }
  throw new Error('Não foi possível criar sessão automática. Cole o Link de Sessão direto do Hyperbeam.');
}

function mountVirtualBrowser(embedUrl, isCreator) {
  state.isVirtualBrowserActive = true;
  state.virtualBrowserEmbedUrl = embedUrl;
  if (state.isScreenSharing) stopScreenShare(true);

  el.mainCinemaScreen.classList.add('live', 'virtual-browser-active');
  el.virtualBrowserIframe.src = embedUrl;
  el.virtualBrowserWrapper.style.display = 'flex';
  el.toggleScreenBtn.classList.add('active');
  el.screenBtnLabel.textContent = 'Fechar Naveg.';

  if (isCreator) {
    sendControlMessage('vb_sync', { active: true, embedUrl });
    syncStateToPartner();
    showToast('🌐 Navegador Virtual aberto para o casal!');
  }
}

function unmountVirtualBrowser(isInitiator) {
  const sessionId = state.virtualBrowserSessionId;
  const apiKey = (localStorage.getItem('hyperbeam_api_key') || HYPERBEAM_DEFAULT_API_KEY).trim();

  state.isVirtualBrowserActive = false;
  state.virtualBrowserEmbedUrl = null;
  state.virtualBrowserSessionId = null;

  if (isInitiator && sessionId) {
    const delUrl = `https://vercel-cors-proxy.vercel.app/api/proxy?url=${encodeURIComponent('https://engine.hyperbeam.com/v0/vm/' + sessionId)}`;
    fetch(delUrl, { method: 'DELETE', headers: { Authorization: `Bearer ${apiKey}` } }).catch(() => {});
  }

  el.virtualBrowserIframe.src = 'about:blank';
  el.virtualBrowserWrapper.style.display = 'none';
  el.mainCinemaScreen.classList.remove('live', 'virtual-browser-active');
  el.toggleScreenBtn.classList.remove('active');
  el.screenBtnLabel.textContent = 'Projetar';

  if (isInitiator) {
    sendControlMessage('vb_sync', { active: false });
    syncStateToPartner();
  }
  applyRemoteMediaRender();
}

// ============================================================================
// LAYOUT PIN/SWAP, TELA CHEIA, CHAT & REAÇÕES
// ============================================================================
function restoreStageLayout() {
  if (el.localSlot && el.localTile) {
    el.localSlot.appendChild(el.localTile);
    el.localTile.classList.remove('as-main-screen');
  }
  if (el.remoteSlot && el.remoteCamSlot) {
    el.remoteSlot.appendChild(el.remoteCamSlot);
    el.remoteCamSlot.classList.remove('as-main-screen');
  }
  if (el.mainStageSlot && el.mainCinemaScreen) {
    el.mainStageSlot.appendChild(el.mainCinemaScreen);
    el.mainCinemaScreen.classList.remove('as-side-card');
  }
  state.pinnedUser = null;
}

function togglePinSwap(target) {
  const targetCard = target === 'local' ? el.localTile : el.remoteCamSlot;
  const targetSlot = target === 'local' ? el.localSlot : el.remoteSlot;
  if (!targetCard || !targetSlot) return;

  if (state.pinnedUser === target) {
    restoreStageLayout();
    showToast('🎬 Telona restaurada para o filme!');
  } else {
    if (state.pinnedUser) restoreStageLayout();
    el.mainStageSlot.appendChild(targetCard);
    targetSlot.appendChild(el.mainCinemaScreen);
    targetCard.classList.add('as-main-screen');
    el.mainCinemaScreen.classList.add('as-side-card');
    state.pinnedUser = target;
  }

  [el.screenVideo, el.localVideo, el.remoteCamVideo].forEach((v) => {
    if (v && v.srcObject) v.play().catch(() => {});
  });
}

function appendChatMessage(sender, text, isMe) {
  const empty = el.chatMessages.querySelector('.chat-empty');
  if (empty) empty.remove();

  const bubble = document.createElement('div');
  bubble.className = `chat-msg ${isMe ? 'me' : ''}`;
  const strong = document.createElement('strong');
  strong.textContent = sender;
  const body = document.createElement('span');
  body.textContent = text;
  bubble.append(strong, body);

  el.chatMessages.appendChild(bubble);
  el.chatMessages.scrollTop = el.chatMessages.scrollHeight;

  if (!state.chatOpen && !isMe) {
    state.unreadChatCount += 1;
    if (el.chatUnreadDot) el.chatUnreadDot.style.display = 'block';
  }
}

function spawnFloatingEmoji(emoji) {
  if (!el.reactionsLayer) return;
  const node = document.createElement('div');
  node.className = 'floating-emoji';
  node.textContent = emoji;
  node.style.left = `${14 + Math.random() * 72}%`;
  el.reactionsLayer.appendChild(node);
  setTimeout(() => node.remove(), 2650);
}

// ============================================================================
// TIMER & TELA CHEIA
// ============================================================================
function startCallTimer() {
  state.callStartTime = Date.now();
  el.callTimerBadge.style.display = 'inline-flex';
  el.callTimerDigits.textContent = '00:00:00';
  if (state.callTimerInterval) clearInterval(state.callTimerInterval);
  state.callTimerInterval = setInterval(() => {
    const s = Math.floor((Date.now() - state.callStartTime) / 1000);
    const hh = String(Math.floor(s / 3600)).padStart(2, '0');
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    el.callTimerDigits.textContent = `${hh}:${mm}:${ss}`;
  }, 1000);
}

function stopCallTimer() {
  if (state.callTimerInterval) {
    clearInterval(state.callTimerInterval);
    state.callTimerInterval = null;
  }
  el.callTimerBadge.style.display = 'none';
}

let fsIdleTimer = null;
function resetFsIdle() {
  if (!document.fullscreenElement) return;
  el.callGrid.classList.remove('fullscreen-idle');
  if (fsIdleTimer) clearTimeout(fsIdleTimer);
  fsIdleTimer = setTimeout(() => {
    if (document.fullscreenElement) el.callGrid.classList.add('fullscreen-idle');
  }, 3000);
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else {
    el.callGrid.requestFullscreen().catch(() => {});
  }
}

// ============================================================================
// AUTENTICAÇÃO FIREBASE (COMPARTILHADA COM FUDIDOFLIX + MODAL FALLBACK)
// ============================================================================
function showAuthUnlockModal() {
  if (IS_LOOPBACK_TEST) return;
  if (el.authUnlockModal) el.authUnlockModal.style.display = 'flex';
}
function hideAuthUnlockModal() {
  if (el.authUnlockModal) el.authUnlockModal.style.display = 'none';
}

async function handleUnlockSubmit() {
  const pwd = el.cinePasswordInput.value.trim();
  if (!pwd) return;
  el.cineAuthError.style.display = 'none';
  el.unlockRoomSubmitBtn.disabled = true;

  try {
    await setPersistence(auth, browserLocalPersistence);
    await signInWithEmailAndPassword(auth, ADMIN_EMAIL, pwd);
    hideAuthUnlockModal();
    subscribeRoom();
    showToast('✅ Acesso liberado!');
  } catch {
    el.cineAuthError.textContent = 'Senha incorreta. Use a mesma senha do FudidoFlix.';
    el.cineAuthError.style.display = 'block';
  } finally {
    el.unlockRoomSubmitBtn.disabled = false;
  }
}

async function loadLobbyAmbientBackdrop() {
  if (!el.ambientBackdropImg) return;
  try {
    const res = await fetch(
      `https://api.themoviedb.org/3/trending/all/day?api_key=${TMDB_API_KEY}&language=pt-BR`
    );
    if (!res.ok) return;
    const data = await res.json();
    const match = (data?.results || []).find((item) => item.backdrop_path);
    if (match?.backdrop_path) {
      el.ambientBackdropImg.onload = () => el.ambientBackdropImg.classList.add('loaded');
      el.ambientBackdropImg.src = `https://image.tmdb.org/t/p/original${match.backdrop_path}`;
    }
  } catch {
    // Graceful dark obsidian fallback if offline
  }
}

// ============================================================================
// INSPETOR SOMENTE LEITURA PARA QA AUTOMATIZADO (?testmode=loopback)
// ============================================================================
if (IS_LOOPBACK_TEST) {
  const summarizeStats = async (pc) => {
    if (!pc) return null;
    const stats = await pc.getStats();
    let inVidFrames = 0;
    let outVidFrames = 0;
    let inAudBytes = 0;
    let outAudBytes = 0;
    stats.forEach((r) => {
      if (r.type === 'inbound-rtp' && r.kind === 'video') inVidFrames += r.framesDecoded || 0;
      if (r.type === 'outbound-rtp' && r.kind === 'video') outVidFrames += r.framesEncoded || 0;
      if (r.type === 'inbound-rtp' && r.kind === 'audio') inAudBytes += r.bytesReceived || 0;
      if (r.type === 'outbound-rtp' && r.kind === 'audio') outAudBytes += r.bytesSent || 0;
    });
    return {
      ice: pc.iceConnectionState,
      signaling: pc.signalingState,
      inVidFrames,
      outVidFrames,
      inAudBytes,
      outAudBytes
    };
  };

  window.__cineAmorDebug = {
    async getSnapshot() {
      const callStats = await summarizeStats(state.callPc);
      const screenStats = await summarizeStats(state.screenPc);
      return {
        peerId: state.user.id,
        name: getMyDisplayName(),
        remotePeerId: state.remotePeerId,
        callRole: state.callRole,
        currentCallId: state.currentCallId,
        inCall: state.inCall,
        isCameraOn: state.isCameraOn,
        isScreenSharing: state.isScreenSharing,
        hasScreenAudio: state.hasScreenAudio,
        screenRole: state.screenRole,
        dataChannelState: state.dataChannel?.readyState || 'none',
        callStats,
        screenStats,
        dom: {
          localVideoWidth: el.localVideo?.videoWidth || 0,
          localVideoHasStream: Boolean(el.localVideo?.srcObject),
          remoteCamWidth: el.remoteCamVideo?.videoWidth || 0,
          remoteCamHasStream: Boolean(el.remoteCamVideo?.srcObject),
          remoteAvatarHidden: el.remoteAvatarPlaceholder?.style.display === 'none',
          screenVideoWidth: el.screenVideo?.videoWidth || 0,
          screenVideoHasStream: Boolean(el.screenVideo?.srcObject),
          mainScreenLive: el.mainCinemaScreen?.classList.contains('live') || false,
          remoteMicAudioActive: Boolean(el.remoteMicAudio?.srcObject),
          remoteScreenAudioActive: Boolean(el.remoteScreenAudio?.srcObject),
          chatMessagesCount: el.chatMessages?.querySelectorAll('.chat-msg').length || 0,
          chatTexts: Array.from(el.chatMessages?.querySelectorAll('.chat-msg') || []).map(
            (n) => n.textContent
          )
        },
        runtimeErrors: [...state.runtimeErrors]
      };
    }
  };
}

// ============================================================================
// MODAIS E EVENT LISTENERS
// ============================================================================
function init() {
  try {
    localStorage.removeItem('hyperbeam_embed_url');
  } catch {
    // Ignore storage error
  }
  applyAudioVolumes();
  applySpeakerSink();
  updateProfileVisuals();
  populateDeviceSelects();
  loadLobbyAmbientBackdrop();

  const syncQualityPills = () => {
    [el.screenQualityGroup, el.standbyQualityGroup].forEach((group) => {
      if (!group) return;
      group.querySelectorAll('.q-pill').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.quality === state.screenQuality);
      });
    });
  };
  syncQualityPills();
  [el.screenQualityGroup, el.standbyQualityGroup].forEach((group) => {
    if (!group) return;
    group.querySelectorAll('.q-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.screenQuality = btn.dataset.quality;
        if (!IS_LOOPBACK_TEST) localStorage.setItem('cinema_screen_quality', state.screenQuality);
        syncQualityPills();
      });
    });
  });

  if (IS_LOOPBACK_TEST) {
    subscribeRoom();
  } else {
    setPersistence(auth, browserLocalPersistence).catch(() => {});
    onAuthStateChanged(auth, () => {
      subscribeRoom();
    });
  }

  // Precheck & Enter/Leave
  el.precheckMicBtn.addEventListener('click', togglePrecheckMic);
  el.enterCallBtn.addEventListener('click', enterCall);
  el.disconnectBtn.addEventListener('click', leaveCall);
  el.unlockAudioBtn.addEventListener('click', unlockAllAudio);

  // Controls
  el.toggleMicBtn.addEventListener('click', toggleMute);
  el.toggleDeafenBtn.addEventListener('click', toggleDeafen);
  el.toggleCameraBtn.addEventListener('click', toggleCamera);

  const openProjectionModal = () => {
    if (state.isScreenSharing) return stopScreenShare(true);
    if (state.isVirtualBrowserActive) return unmountVirtualBrowser(true);
    el.projectionChoiceModal.style.display = 'flex';
  };
  el.toggleScreenBtn.addEventListener('click', openProjectionModal);
  el.standbyScreenShareBtn.addEventListener('click', () => {
    playSfx('click');
    startScreenShare();
  });
  el.standbyVirtualBrowserBtn.addEventListener('click', () => {
    playSfx('click');
    el.chooseVirtualBrowserCard.click();
  });
  el.fixScreenAudioBtn.addEventListener('click', startScreenShare);

  el.closeProjectionChoiceModal.addEventListener('click', () => {
    el.projectionChoiceModal.style.display = 'none';
  });
  el.chooseScreenShareCard.addEventListener('click', () => {
    el.projectionChoiceModal.style.display = 'none';
    startScreenShare();
  });

  if (el.duckingToggleBtn) {
    el.duckingToggleBtn.addEventListener('click', () => {
      state.audioDucking = !state.audioDucking;
      if (!IS_LOOPBACK_TEST) localStorage.setItem('cinema_audio_ducking', String(state.audioDucking));
      syncCallStateToExtension();
      updatePartnerSpeakingState();
      showToast(
        state.audioDucking
          ? '🔉 Audio Ducking ativado (abaixa o filme quando seu amor fala)'
          : 'Audio Ducking pausado'
      );
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'FF_SYNC_EXT') return;
    const msg = event.data;

    if (msg.type === 'FF_EXT_READY') {
      state.extReady = true;
      syncCallStateToExtension();
    } else if (msg.type === 'FF_SET_DUCKING') {
      state.audioDucking = Boolean(msg.enabled);
      if (!IS_LOOPBACK_TEST) localStorage.setItem('cinema_audio_ducking', String(state.audioDucking));
      syncCallStateToExtension();
      updatePartnerSpeakingState();
    }
  });

  postToExt({ type: 'FF_EXT_PING' });
  syncCallStateToExtension();
  el.chooseVirtualBrowserCard.addEventListener('click', async () => {
    el.projectionChoiceModal.style.display = 'none';
    const apiKey = (localStorage.getItem('hyperbeam_api_key') || HYPERBEAM_DEFAULT_API_KEY).trim();
    if (apiKey) {
      showToast('⏳ Conectando ao Chrome Virtual...');
      try {
        const url = await createHyperbeamSession(apiKey);
        mountVirtualBrowser(url, true);
        return;
      } catch {
        // Abre modal manual
      }
    }
    el.hbApiKeyInput.value = apiKey;
    el.hbEmbedUrlInput.value = '';
    el.hyperbeamConfigModal.style.display = 'flex';
  });

  el.closeHyperbeamModal.addEventListener('click', () => (el.hyperbeamConfigModal.style.display = 'none'));
  el.cancelHyperbeamBtn.addEventListener('click', () => (el.hyperbeamConfigModal.style.display = 'none'));
  el.startHyperbeamBtn.addEventListener('click', async () => {
    const apiKey = el.hbApiKeyInput.value.trim() || HYPERBEAM_DEFAULT_API_KEY;
    const embedUrl = el.hbEmbedUrlInput.value.trim();
    el.hyperbeamConfigModal.style.display = 'none';
    if (embedUrl) {
      mountVirtualBrowser(embedUrl, true);
      return;
    }
    if (!apiKey) {
      showToast('Informe a API Key do Hyperbeam ou cole o link Embed.');
      el.hyperbeamConfigModal.style.display = 'flex';
      return;
    }
    localStorage.setItem('hyperbeam_api_key', apiKey);
    showToast('⏳ Iniciando Navegador Virtual...');
    try {
      const url = await createHyperbeamSession(apiKey);
      mountVirtualBrowser(url, true);
    } catch (err) {
      showToast(err.message);
      el.hyperbeamConfigModal.style.display = 'flex';
    }
  });
  el.closeVirtualBrowserBtn.addEventListener('click', () => unmountVirtualBrowser(true));

  // Sliders
  el.movieVolumeSlider.addEventListener('input', (e) => {
    state.movieVolume = Number(e.target.value);
    if (!IS_LOOPBACK_TEST) localStorage.setItem('cinema_movie_vol', String(state.movieVolume));
    applyAudioVolumes();
  });
  el.partnerVoiceSlider.addEventListener('input', (e) => {
    state.partnerVoiceVolume = Number(e.target.value);
    if (!IS_LOOPBACK_TEST) localStorage.setItem('cinema_voice_vol', String(state.partnerVoiceVolume));
    getAudioCtx();
    applyAudioVolumes();
  });

  // Alarm toggle
  el.wakeUpBtn.addEventListener('click', () => {
    if (state.isAlarmPlaying) {
      stopAlarmSound();
      sendControlMessage('alarm', { action: 'stop' });
    } else {
      playAlarmSound();
      sendControlMessage('alarm', { action: 'wake' });
      showToast('⏰ ACORDAAAA! Sirene ativada!');
    }
  });

  // Chat & Reactions
  el.openChatBtn.addEventListener('click', () => {
    state.chatOpen = !state.chatOpen;
    el.chatPanel.style.display = state.chatOpen ? 'flex' : 'none';
    el.openChatBtn.classList.toggle('active', state.chatOpen);
    if (state.chatOpen) {
      state.unreadChatCount = 0;
      el.chatUnreadDot.style.display = 'none';
      el.chatInput.focus();
    }
  });
  el.closeChatBtn.addEventListener('click', () => {
    state.chatOpen = false;
    el.chatPanel.style.display = 'none';
    el.openChatBtn.classList.remove('active');
  });
  el.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const txt = el.chatInput.value.trim();
    if (!txt) return;
    const sent = sendControlMessage('chat', { sender: getMyDisplayName(), text: txt });
    if (!sent) {
      showToast('⚠️ Aguardando conexão P2P para enviar mensagem.');
      return;
    }
    appendChatMessage(getMyDisplayName(), txt, true);
    el.chatInput.value = '';
  });
  el.quickReactionsBar.querySelectorAll('.react-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emoji = btn.dataset.emoji;
      spawnFloatingEmoji(emoji);
      sendControlMessage('reaction', { emoji });
    });
  });

  // Fullscreen & Swap
  el.screenFullscreenBtn.addEventListener('click', toggleFullscreen);
  el.screenExitFullscreenBtn.addEventListener('click', toggleFullscreen);
  el.screenVideo.addEventListener('dblclick', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    const isFs = Boolean(document.fullscreenElement);
    el.screenFullscreenBtn.style.display = isFs ? 'none' : 'inline-flex';
    el.screenExitFullscreenBtn.style.display = isFs ? 'inline-flex' : 'none';
    if (!isFs) el.callGrid.classList.remove('fullscreen-idle');
    else resetFsIdle();
  });
  el.callGrid.addEventListener('mousemove', resetFsIdle);
  el.callGrid.addEventListener('pointerdown', () => {
    if (!state.inCall) return;
    getAudioCtx();
    if (el.remoteMicAudio?.srcObject && el.remoteMicAudio.paused) safePlayAudio(el.remoteMicAudio);
    if (el.remoteScreenAudio?.srcObject && el.remoteScreenAudio.paused) safePlayAudio(el.remoteScreenAudio);
  });

  el.localTile.addEventListener('click', () => togglePinSwap('local'));
  el.remoteCamSlot.addEventListener('click', () => togglePinSwap('remote'));
  el.mainCinemaScreen.addEventListener('click', () => {
    if (el.mainCinemaScreen.classList.contains('as-side-card') && state.pinnedUser) {
      togglePinSwap(state.pinnedUser);
    }
  });

  // Devices & Diagnostics Modal
  const openDevices = () => {
    populateDeviceSelects();
    updateDiagnosticsUI();
    el.devicesModal.style.display = 'flex';
  };
  el.openDevicesBtn.addEventListener('click', openDevices);
  el.lobbyDeviceSettingsBtn.addEventListener('click', openDevices);
  el.closeDevicesModal.addEventListener('click', () => (el.devicesModal.style.display = 'none'));
  el.closeDevicesOkBtn.addEventListener('click', () => (el.devicesModal.style.display = 'none'));

  el.micSelect.addEventListener('change', async (e) => {
    state.selectedMicId = e.target.value;
    if (!IS_LOOPBACK_TEST) localStorage.setItem('cinema_mic_id', state.selectedMicId);
    if (state.inCall && state.localMicStream) {
      try {
        const nextStream = await acquireMicrophoneStream();
        const nextTrack = nextStream.getAudioTracks()[0];
        if (nextTrack) nextTrack.enabled = !state.isMuted;
        stopSyntheticHelper(state.localMicStream);
        state.localMicStream.getTracks().forEach((t) => t.stop());
        state.localMicStream = nextStream;

        if (state.callPc && nextTrack) {
          if (state.callSenders.mic) {
            await state.callSenders.mic.replaceTrack(nextTrack);
          } else if (state.callRole === 'offerer') {
            await offererRenegotiate();
          } else {
            await requestAnswererRenegotiation();
          }
        }
        if (state.micAnalyserStop) state.micAnalyserStop();
        state.micAnalyserStop = attachVuMeter(state.localMicStream, el.activeMicVuFill, (speaking) => {
          state.isSpeaking = speaking;
          el.localTile.classList.toggle('speaking', speaking);
          sendControlMessage('speaking', { speaking });
        });
        showToast('🎙️ Microfone trocado!');
      } catch {
        showToast('⚠️ Falha ao trocar microfone.');
      }
    }
  });

  el.camSelect.addEventListener('change', async (e) => {
    state.selectedCamId = e.target.value;
    if (!IS_LOOPBACK_TEST) localStorage.setItem('cinema_cam_id', state.selectedCamId);
    if (state.inCall && state.isCameraOn) {
      await toggleCamera();
      await toggleCamera();
    }
  });

  el.speakerSelect.addEventListener('change', async (e) => {
    state.selectedSpeakerId = e.target.value;
    if (!IS_LOOPBACK_TEST) localStorage.setItem('cinema_speaker_id', state.selectedSpeakerId);
    await applySpeakerSink(state.selectedSpeakerId);
    showToast('🔊 Saída de áudio atualizada!');
  });

  el.reconnectPeerBtn.addEventListener('click', () => {
    if (!state.inCall || !state.remotePeerId) {
      showToast('Aguardando um parceiro na sala para reconectar.');
      return;
    }
    if (state.callRole === 'offerer') {
      startCallWithPartner(state.remotePeerId);
    } else {
      requestAnswererReconnect();
    }
    if (state.isScreenSharing && state.localScreenStream) {
      state.screenRetryCount = 0;
      startScreenBroadcastToViewer(state.remotePeerId);
    }
    showToast('🔄 Reconexão P2P solicitada...');
  });

  // Profile Modal
  const openProfile = () => {
    el.usernameInput.value = state.user.customName || '';
    el.avatarUrlInput.value = state.user.avatarUrl || '';
    el.colorPickerGrid.querySelectorAll('.color-dot').forEach((dot) => {
      dot.classList.toggle('active', dot.dataset.color === state.user.color);
    });
    el.profileModal.style.display = 'flex';
  };
  el.openProfileBtn.addEventListener('click', openProfile);
  if (el.lobbyEditProfileBtn) el.lobbyEditProfileBtn.addEventListener('click', openProfile);
  el.closeProfileModal.addEventListener('click', () => (el.profileModal.style.display = 'none'));
  el.cancelProfileBtn.addEventListener('click', () => (el.profileModal.style.display = 'none'));
  el.colorPickerGrid.querySelectorAll('.color-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      el.colorPickerGrid.querySelectorAll('.color-dot').forEach((d) => d.classList.remove('active'));
      dot.classList.add('active');
    });
  });
  el.saveProfileBtn.addEventListener('click', async () => {
    const newName = el.usernameInput.value.trim();
    const newAvatar = el.avatarUrlInput.value.trim();
    const activeDot = el.colorPickerGrid.querySelector('.color-dot.active');
    const newColor = activeDot ? activeDot.dataset.color : state.user.color;

    state.user.customName = newName;
    state.user.avatarUrl = newAvatar;
    state.user.color = newColor;

    if (!IS_LOOPBACK_TEST) {
      localStorage.setItem('cinema_user_name', newName);
      localStorage.setItem('cinema_avatar_url', newAvatar);
      localStorage.setItem('cinema_user_color', newColor);
    }

    el.profileModal.style.display = 'none';

    if (state.inCall) {
      syncStateToPartner();
    }
    updateProfileVisuals();
    showToast('✅ Perfil atualizado!');
  });

  // Auth Unlock Submit
  el.unlockRoomSubmitBtn.addEventListener('click', handleUnlockSubmit);
  el.cinePasswordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleUnlockSubmit();
  });

  // Keyboard shortcuts inside Active Theater
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
      return;
    }
    if (e.key === 'Escape') {
      [el.projectionChoiceModal, el.hyperbeamConfigModal, el.devicesModal, el.profileModal].forEach((m) => {
        if (m) m.style.display = 'none';
      });
      return;
    }
    if (!state.inCall) return;
    const k = e.key.toLowerCase();
    if (k === 'm') toggleMute();
    else if (k === 'd') toggleDeafen();
    else if (k === 'c') toggleCamera();
    else if (k === 'f') toggleFullscreen();
  });

  // Cleanup on tab close / reload
  window.addEventListener('pagehide', () => {
    stopPrecheckMic();
    if (state.inCall) leaveCall();
  });
}

document.addEventListener('DOMContentLoaded', init);

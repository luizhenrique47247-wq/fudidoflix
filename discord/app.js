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
// CONFIGURAÇÃO FIREBASE, ICE SERVERS E HYPERBEAM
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
const HYPERBEAM_DEFAULT_API_KEY = 'sk_live_32jD_MopTyCDqizIviENzu3NxtocjYSu8cN3xhXRoTE';
const STALE_PEER_MS = 26000;
const HEARTBEAT_MS = 8000;

const RTC_CONFIG = {
  iceCandidatePoolSize: 6,
  iceServers: [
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

const TMDB_API_KEY = '04c35731a5ee918f014970082a0088b1';
const FIXED_ROOM_SLUG = 'meu-coracao';

const ffProfile = getFudidoFlixActiveProfile();
const savedName = localStorage.getItem('cinema_user_name');
const savedAvatar = localStorage.getItem('cinema_avatar_url');

// ============================================================================
// ESTADO GLOBAL
// ============================================================================
const state = {
  user: {
    id:
      sessionStorage.getItem('cine_amor_peer_id') ||
      (() => {
        const pid = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
        sessionStorage.setItem('cine_amor_peer_id', pid);
        return pid;
      })(),
    customName: savedName !== null ? savedName : ffProfile?.name || '',
    avatarUrl: savedAvatar !== null ? savedAvatar : ffProfile?.avatar || '',
    color: localStorage.getItem('cinema_user_color') || '#e50914',
    room: FIXED_ROOM_SLUG
  },

  inCall: false,
  joinedAt: null,
  assignedRole: 'Usuário 1',

  // Local states
  isMuted: false,
  isDeafened: false,
  isCameraOn: false,
  isScreenSharing: false,
  hasScreenAudio: false,
  screenQuality: localStorage.getItem('cinema_screen_quality') || 'hd',
  isVirtualBrowserActive: false,
  virtualBrowserEmbedUrl: null,
  virtualBrowserSessionId: null,
  isSpeaking: false,
  isAlarmPlaying: false,
  pinnedUser: null,
  chatOpen: false,
  unreadChatCount: 0,

  // Volumes & Devices
  movieVolume: Number(localStorage.getItem('cinema_movie_vol') ?? 100),
  partnerVoiceVolume: Number(localStorage.getItem('cinema_voice_vol') ?? 100),
  selectedMicId: localStorage.getItem('cinema_mic_id') || '',
  selectedCamId: localStorage.getItem('cinema_cam_id') || '',
  selectedSpeakerId: localStorage.getItem('cinema_speaker_id') || '',

  // Media streams & tracks
  localMicStream: null,
  localCamStream: null,
  localScreenStream: null,
  precheckStream: null,
  precheckActive: false,

  // WebRTC Connection & Fixed Transceiver Slots (mid 0=mic, 1=cam, 2=screenVideo, 3=screenAudio)
  pc: null,
  dataChannel: null,
  transceivers: { mic: null, cam: null, screenVideo: null, screenAudio: null },
  remoteTracks: { mic: null, cam: null, screenVideo: null, screenAudio: null },
  currentOfferId: null,
  handledOfferId: null,
  answeredOfferId: null,
  appliedRemoteIceOfferId: null,
  addedRemoteCandidates: new Set(),
  pendingRemoteCandidates: [],
  localIceCandidates: [],
  iceFlushTimer: null,
  iceDisconnectTimer: null,
  signalingChain: Promise.resolve(),

  // Firebase Listeners & Timers
  roomUnsub: null,
  remoteIceUnsub: null,
  remoteIcePeerId: null,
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
  remoteVadStop: null,
  voiceBoostSource: null,
  voiceBoostGain: null,
  alarmOscillators: [],
  alarmGainNode: null,
  alarmStopTimeout: null,
  alarmLoopTimers: []
};

// ============================================================================
// ELEMENTOS DOM
// ============================================================================
const $ = (id) => document.getElementById(id);

const el = {
  ambientBackdropImg: $('ambientBackdropImg'),
  audioUnlockBanner: $('audioUnlockBanner'),
  unlockAudioBtn: $('unlockAudioBtn'),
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
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 3600);
}

function getAudioCtx() {
  if (!state.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) state.audioCtx = new Ctx();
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
// SDP OPTIMIZER (ÁUDIO ESTÉREO PARA O FILME + VOZ LIMPA NO MIC)
// ============================================================================
function optimizeSdpForCinema(sdp) {
  if (!sdp) return sdp;
  const sections = sdp.split(/(?=m=)/);
  return sections
    .map((sec) => {
      if (!sec.startsWith('m=audio')) return sec;
      const isScreenAudio = /a=mid:3\b/.test(sec);
      const targetFmtp = isScreenAudio
        ? 'stereo=1;sprop-stereo=1;maxaveragebitrate=160000;useinbandfec=1;cbr=0'
        : 'useinbandfec=1;maxaveragebitrate=48000;dtx=1';

      if (/a=fmtp:111 /.test(sec)) {
        return sec.replace(/a=fmtp:111 .*/g, `a=fmtp:111 minptime=10;${targetFmtp}`);
      }
      return sec;
    })
    .join('');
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
  const movieVol = Math.max(0, Math.min(1, state.movieVolume / 100));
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
      el.remoteMicAudio.muted = true; // Chromium jitter-buffer alive; WebAudio plays >100% cleanly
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
      try {
        state.voiceBoostSource.disconnect();
      } catch {
        // Ignore
      }
      state.voiceBoostSource = null;
    }
    if (state.voiceBoostGain) {
      try {
        state.voiceBoostGain.disconnect();
      } catch {
        // Ignore
      }
      state.voiceBoostGain = null;
    }
    const src = ctx.createMediaStreamSource(micStream);
    const gain = ctx.createGain();
    gain.gain.value = 0; // Active only when >100%
    src.connect(gain).connect(ctx.destination);
    state.voiceBoostSource = src;
    state.voiceBoostGain = gain;
  } catch {
    // Ignore optional boost setup failure
  }
}

/**
 * Sincroniza todos os elementos de vídeo/áudio com o estado real dos tracks.
 * Garante que Câmera e Transmissão de Tela NUNCA se misturem.
 */
function applyRemoteMediaRender() {
  if (!state.inCall) return;

  // 1. Microfone do parceiro (Slot 0) -> sempre em #remoteMicAudio
  if (state.remoteTracks.mic && el.remoteMicAudio) {
    const currentTrack = el.remoteMicAudio.srcObject?.getAudioTracks?.()[0];
    if (currentTrack !== state.remoteTracks.mic) {
      const micStream = new MediaStream([state.remoteTracks.mic]);
      el.remoteMicAudio.srcObject = micStream;
      ensureVoiceBoostGraph(micStream);
      applyAudioVolumes();
      safePlayAudio(el.remoteMicAudio);
    }
  } else if (el.remoteMicAudio && el.remoteMicAudio.srcObject) {
    el.remoteMicAudio.srcObject = null;
  }

  // 2. Câmera do parceiro (Slot 1) -> somente #remoteCamVideo
  const remoteCamOn = Boolean(state.remotePeer?.isCameraOn);
  if (remoteCamOn && state.remoteTracks.cam) {
    const curCamTrack = el.remoteCamVideo.srcObject?.getVideoTracks?.()[0];
    if (curCamTrack !== state.remoteTracks.cam) {
      el.remoteCamVideo.srcObject = new MediaStream([state.remoteTracks.cam]);
      el.remoteCamVideo.muted = true;
      el.remoteCamVideo.play().catch(() => {});
    }
    el.remoteAvatarPlaceholder.style.display = 'none';
  } else {
    if (el.remoteCamVideo.srcObject) el.remoteCamVideo.srcObject = null;
    el.remoteAvatarPlaceholder.style.display = 'flex';
  }

  // 3 & 4. Telona principal (Tela local OU Tela do parceiro OU Hyperbeam OU Standby)
  if (state.isScreenSharing && state.localScreenStream) {
    el.mainCinemaScreen.classList.add('live');
    if (el.screenVideo.srcObject !== state.localScreenStream) {
      el.screenVideo.srcObject = state.localScreenStream;
    }
    el.screenVideo.muted = true; // Transmissor NUNCA ouve eco do próprio vídeo
    el.screenVideo.play().catch(() => {});
    updateScreenLiveBadge(true, state.hasScreenAudio, true);
  } else if (state.remotePeer?.isScreenSharing && state.remoteTracks.screenVideo) {
    el.mainCinemaScreen.classList.add('live');
    const curScreenVid = el.screenVideo.srcObject?.getVideoTracks?.()[0];
    if (curScreenVid !== state.remoteTracks.screenVideo) {
      el.screenVideo.srcObject = new MediaStream([state.remoteTracks.screenVideo]);
      el.screenVideo.muted = true; // Vídeo sempre mudo para o autoplay nunca travar
      el.screenVideo.play().catch(() => {});
    }

    if (state.remoteTracks.screenAudio && state.remotePeer?.hasScreenAudio) {
      const curScreenAud = el.remoteScreenAudio.srcObject?.getAudioTracks?.()[0];
      if (curScreenAud !== state.remoteTracks.screenAudio) {
        el.remoteScreenAudio.srcObject = new MediaStream([state.remoteTracks.screenAudio]);
        applyAudioVolumes();
        safePlayAudio(el.remoteScreenAudio);
      }
    } else if (el.remoteScreenAudio.srcObject) {
      el.remoteScreenAudio.srcObject = null;
    }

    updateScreenLiveBadge(false, Boolean(state.remotePeer?.hasScreenAudio), true);
  } else if (!state.isVirtualBrowserActive) {
    el.mainCinemaScreen.classList.remove('live');
    if (el.screenVideo.srcObject) el.screenVideo.srcObject = null;
    if (el.remoteScreenAudio.srcObject) el.remoteScreenAudio.srcObject = null;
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

// ============================================================================
// WEBRTC PEERCONNECTION (4 SLOTS FIXOS + DATACHANNEL + AUTO-RECOVERY)
// ============================================================================
function getCurrentTrackForSlot(slot) {
  if (slot === 'mic') return state.localMicStream?.getAudioTracks?.()[0] || null;
  if (slot === 'cam') return state.localCamStream?.getVideoTracks?.()[0] || null;
  if (slot === 'screenVideo') return state.localScreenStream?.getVideoTracks?.()[0] || null;
  if (slot === 'screenAudio') return state.localScreenStream?.getAudioTracks?.()[0] || null;
  return null;
}

async function applyScreenVideoQualityParams(sender) {
  if (!sender || typeof sender.getParameters !== 'function') return;
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    const isHd = state.screenQuality === 'hd';
    params.encodings[0].maxBitrate = isHd ? 5_000_000 : 2_200_000;
    params.encodings[0].maxFramerate = isHd ? 60 : 30;
    params.degradationPreference = 'maintain-framerate';
    await sender.setParameters(params);
  } catch (err) {
    console.warn('Aviso ao aplicar parâmetros de bitrate de tela:', err);
  }
}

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
      if (state.pc?.iceConnectionState === 'connected' || state.pc?.iceConnectionState === 'completed') {
        updateRtcStatusUI(label, 'connected');
      }
      updateDiagnosticsUI();
    } else if (msg.type === 'state' && msg.payload) {
      handleRemoteStateUpdate(msg.payload);
    } else if (msg.type === 'speaking') {
      if (el.remoteCamSlot) {
        el.remoteCamSlot.classList.toggle('speaking', Boolean(msg.payload?.speaking));
      }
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
    }
  };
}

function handleRemoteStateUpdate(remoteData) {
  if (!remoteData) return;
  const wasScreen = state.remotePeer?.isScreenSharing;
  const wasCam = state.remotePeer?.isCameraOn;

  state.remotePeer = { ...(state.remotePeer || {}), ...remoteData };
  updateProfileVisuals();
  applyRemoteMediaRender();

  if (!wasScreen && state.remotePeer.isScreenSharing) {
    showToast('🍿 O filme começou na telona!');
  } else if (wasScreen && !state.remotePeer.isScreenSharing && !state.isScreenSharing) {
    showToast('📺 Transmissão encerrada.');
  }
  if (wasCam !== state.remotePeer.isCameraOn) {
    applyRemoteMediaRender();
  }
}

function closePeerConnection() {
  if (state.iceDisconnectTimer) {
    clearTimeout(state.iceDisconnectTimer);
    state.iceDisconnectTimer = null;
  }
  if (state.iceFlushTimer) {
    clearTimeout(state.iceFlushTimer);
    state.iceFlushTimer = null;
  }
  if (state.pingInterval) {
    clearInterval(state.pingInterval);
    state.pingInterval = null;
  }
  if (state.statsInterval) {
    clearInterval(state.statsInterval);
    state.statsInterval = null;
  }
  if (state.dataChannel) {
    try {
      state.dataChannel.close();
    } catch {
      // Ignore
    }
    state.dataChannel = null;
  }
  if (state.pc) {
    try {
      state.pc.ontrack = null;
      state.pc.onicecandidate = null;
      state.pc.oniceconnectionstatechange = null;
      state.pc.ondatachannel = null;
      state.pc.close();
    } catch {
      // Ignore
    }
    state.pc = null;
  }

  state.transceivers = { mic: null, cam: null, screenVideo: null, screenAudio: null };
  state.remoteTracks = { mic: null, cam: null, screenVideo: null, screenAudio: null };
  state.currentOfferId = null;
  state.pendingRemoteCandidates = [];
  state.localIceCandidates = [];
  state.addedRemoteCandidates.clear();
  state.lastRttMs = null;
  state.lastRouteType = '—';

  if (el.remoteMicAudio) el.remoteMicAudio.srcObject = null;
  if (el.remoteScreenAudio) el.remoteScreenAudio.srcObject = null;
  if (el.remoteCamVideo) el.remoteCamVideo.srcObject = null;
  if (!state.isScreenSharing && el.screenVideo) el.screenVideo.srcObject = null;
  updateDiagnosticsUI();
}

function createBasePeerConnection(offerId, isOfferer) {
  closePeerConnection();
  const pc = new RTCPeerConnection(RTC_CONFIG);
  state.pc = pc;
  state.currentOfferId = offerId;

  if (isOfferer) {
    state.transceivers.mic = pc.addTransceiver('audio', { direction: 'sendrecv' });
    state.transceivers.cam = pc.addTransceiver('video', { direction: 'sendrecv' });
    state.transceivers.screenVideo = pc.addTransceiver('video', { direction: 'sendrecv' });
    state.transceivers.screenAudio = pc.addTransceiver('audio', { direction: 'sendrecv' });

    const dc = pc.createDataChannel('cine-amor-ctrl', { ordered: true });
    setupDataChannel(dc);
  } else {
    pc.ondatachannel = (event) => {
      if (event.channel && event.channel.label === 'cine-amor-ctrl') {
        setupDataChannel(event.channel);
      }
    };
  }

  pc.ontrack = (event) => {
    const transceivers = pc.getTransceivers();
    let mid = event.transceiver?.mid;
    if (!mid && event.transceiver) {
      const idx = transceivers.indexOf(event.transceiver);
      if (idx >= 0) mid = String(idx);
    }

    if (mid === '0') state.remoteTracks.mic = event.track;
    else if (mid === '1') state.remoteTracks.cam = event.track;
    else if (mid === '2') state.remoteTracks.screenVideo = event.track;
    else if (mid === '3') state.remoteTracks.screenAudio = event.track;

    event.track.onunmute = () => applyRemoteMediaRender();
    event.track.onmute = () => applyRemoteMediaRender();
    event.track.onended = () => {
      if (mid === '0') state.remoteTracks.mic = null;
      else if (mid === '1') state.remoteTracks.cam = null;
      else if (mid === '2') state.remoteTracks.screenVideo = null;
      else if (mid === '3') state.remoteTracks.screenAudio = null;
      applyRemoteMediaRender();
    };

    applyRemoteMediaRender();
  };

  pc.onicecandidate = (event) => {
    if (!event.candidate || state.currentOfferId !== offerId) return;
    state.localIceCandidates.push(event.candidate.toJSON());
    scheduleIceCandidatesFlush(offerId);
  };

  pc.oniceconnectionstatechange = () => {
    const ice = pc.iceConnectionState;
    if (ice === 'connected' || ice === 'completed') {
      if (state.iceDisconnectTimer) {
        clearTimeout(state.iceDisconnectTimer);
        state.iceDisconnectTimer = null;
      }
      updateRtcStatusUI(
        state.lastRttMs ? `Conectado • ${state.lastRttMs}ms` : 'Conectado em P2P',
        'connected'
      );
      refreshRtcStats();
    } else if (ice === 'checking' || ice === 'new') {
      updateRtcStatusUI('Conectando áudio/vídeo...', 'waiting');
    } else if (ice === 'disconnected') {
      updateRtcStatusUI('Conexão instável, tentando recuperar...', 'waiting');
      if (!state.iceDisconnectTimer) {
        state.iceDisconnectTimer = setTimeout(() => {
          if (state.inCall && state.remotePeerId && state.pc?.iceConnectionState === 'disconnected') {
            attemptAutoReconnect();
          }
        }, 6000);
      }
    } else if (ice === 'failed') {
      updateRtcStatusUI('Falha P2P, reconectando via TURN...', 'failed');
      attemptAutoReconnect();
    }
    updateDiagnosticsUI();
  };

  state.statsInterval = setInterval(refreshRtcStats, 4000);
  return pc;
}

async function bindLocalTracksToTransceivers() {
  if (!state.pc) return;
  const mapEntries = [
    ['mic', state.transceivers.mic],
    ['cam', state.transceivers.cam],
    ['screenVideo', state.transceivers.screenVideo],
    ['screenAudio', state.transceivers.screenAudio]
  ];
  for (const [slot, transceiver] of mapEntries) {
    if (!transceiver) continue;
    try {
      transceiver.direction = 'sendrecv';
      const track = getCurrentTrackForSlot(slot);
      await transceiver.sender.replaceTrack(track);
      if (slot === 'screenVideo' && track) {
        await applyScreenVideoQualityParams(transceiver.sender);
      }
    } catch (err) {
      console.warn(`Erro ao vincular slot ${slot}:`, err);
    }
  }
}

async function flushPendingRemoteIceCandidates() {
  if (!state.pc || !state.pc.remoteDescription) return;
  while (state.pendingRemoteCandidates.length > 0) {
    const c = state.pendingRemoteCandidates.shift();
    try {
      await state.pc.addIceCandidate(new RTCIceCandidate(c));
    } catch {
      // Ignore stale ICE candidates
    }
  }
}

async function refreshRtcStats() {
  if (!state.pc) return;
  try {
    const stats = await state.pc.getStats();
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
  updateDiagnosticsUI();
}

function updateDiagnosticsUI() {
  if (el.diagFirebase) el.diagFirebase.textContent = state.firebaseReady ? 'Ativa' : 'Offline';
  if (el.diagIce) el.diagIce.textContent = state.pc ? state.pc.iceConnectionState : 'Desconectado';
  if (el.diagRtt) el.diagRtt.textContent = state.lastRttMs ? `${state.lastRttMs} ms` : '—';
  if (el.diagRoute) el.diagRoute.textContent = state.lastRouteType;
  if (el.diagSlot0) el.diagSlot0.textContent = state.remoteTracks.mic ? 'Recebendo áudio' : 'Inativo';
  if (el.diagSlot1) {
    el.diagSlot1.textContent = state.remotePeer?.isCameraOn && state.remoteTracks.cam ? 'Vídeo ativo' : 'Desligada';
  }
  if (el.diagSlot2) {
    el.diagSlot2.textContent = state.remotePeer?.isScreenSharing && state.remoteTracks.screenVideo ? 'Transmitindo' : 'Standby';
  }
  if (el.diagSlot3) {
    el.diagSlot3.textContent =
      state.remotePeer?.isScreenSharing && state.remotePeer?.hasScreenAudio && state.remoteTracks.screenAudio
        ? 'Áudio estéreo OK'
        : 'Sem áudio';
  }
}

// ============================================================================
// SINALIZAÇÃO VIA FIREBASE FIRESTORE (fudidoflix_data)
// ============================================================================
function getRoomDocRef() {
  return doc(db, DATA_COLLECTION, `cine_amor_v2_${FIXED_ROOM_SLUG}`);
}

function getIceDocRef(peerId) {
  return doc(db, DATA_COLLECTION, `cine_amor_ice_${FIXED_ROOM_SLUG}_${peerId}`);
}

async function writeMyPresence(customPayload = null) {
  if (!state.inCall) return;
  try {
    await setDoc(
      getRoomDocRef(),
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

function scheduleIceCandidatesFlush(offerId) {
  if (state.iceFlushTimer) clearTimeout(state.iceFlushTimer);
  state.iceFlushTimer = setTimeout(async () => {
    if (!state.inCall || state.currentOfferId !== offerId) return;
    try {
      await setDoc(getIceDocRef(state.user.id), {
        offerId,
        candidates: state.localIceCandidates,
        updatedAt: Date.now()
      });
    } catch (err) {
      console.warn('Erro ao enviar ICE candidates:', err);
    }
  }, 150);
}

function subscribeRemoteIce(remotePeerId) {
  if (state.remoteIcePeerId === remotePeerId && state.remoteIceUnsub) return;
  if (state.remoteIceUnsub) {
    state.remoteIceUnsub();
    state.remoteIceUnsub = null;
  }
  state.remoteIcePeerId = remotePeerId;
  state.appliedRemoteIceOfferId = null;
  state.addedRemoteCandidates.clear();

  state.remoteIceUnsub = onSnapshot(
    getIceDocRef(remotePeerId),
    async (snap) => {
      if (!snap.exists() || !state.pc) return;
      const data = snap.data();
      if (!data || data.offerId !== state.currentOfferId || !Array.isArray(data.candidates)) return;

      if (state.appliedRemoteIceOfferId !== data.offerId) {
        state.appliedRemoteIceOfferId = data.offerId;
        state.addedRemoteCandidates.clear();
      }

      for (const cand of data.candidates) {
        const key = `${cand.candidate}|${cand.sdpMid}|${cand.sdpMLineIndex}`;
        if (state.addedRemoteCandidates.has(key)) continue;
        state.addedRemoteCandidates.add(key);

        if (state.pc.remoteDescription) {
          try {
            await state.pc.addIceCandidate(new RTCIceCandidate(cand));
          } catch {
            // Ignore duplicate/late candidates
          }
        } else {
          state.pendingRemoteCandidates.push(cand);
        }
      }
    },
    (err) => console.warn('ICE listener:', err)
  );
}

function enqueueSignaling(taskFn) {
  state.signalingChain = state.signalingChain
    .then(() => taskFn())
    .catch((err) => console.warn('Erro na fila de sinalização:', err));
}

async function initiateOffer(remotePeerId) {
  const offerId = `${state.user.id}_${Date.now().toString(36)}`;
  state.answeredOfferId = null;

  const pc = createBasePeerConnection(offerId, true);
  subscribeRemoteIce(remotePeerId);
  await bindLocalTracksToTransceivers();

  const offer = await pc.createOffer();
  const optimizedSdp = optimizeSdpForCinema(offer.sdp);
  await pc.setLocalDescription({ type: 'offer', sdp: optimizedSdp });

  try {
    await setDoc(getIceDocRef(state.user.id), { offerId, candidates: [], updatedAt: Date.now() });
  } catch {
    // Ignore ICE reset error
  }

  await setDoc(
    getRoomDocRef(),
    {
      session: {
        offererId: state.user.id,
        answererId: remotePeerId,
        offerId,
        offer: { type: 'offer', sdp: optimizedSdp },
        answer: null,
        updatedAt: Date.now()
      }
    },
    { merge: true }
  );
}

async function acceptOffer(session, remotePeerId) {
  const offerId = session.offerId;
  state.answeredOfferId = offerId;

  const pc = createBasePeerConnection(offerId, false);
  subscribeRemoteIce(remotePeerId);

  await pc.setRemoteDescription(new RTCSessionDescription(session.offer));

  // Map transceivers criada pelo Offerer pelos respectivos mids
  const transceivers = pc.getTransceivers();
  state.transceivers.mic = transceivers.find((t) => t.mid === '0') || transceivers[0] || null;
  state.transceivers.cam = transceivers.find((t) => t.mid === '1') || transceivers[1] || null;
  state.transceivers.screenVideo = transceivers.find((t) => t.mid === '2') || transceivers[2] || null;
  state.transceivers.screenAudio = transceivers.find((t) => t.mid === '3') || transceivers[3] || null;

  await bindLocalTracksToTransceivers();

  const answer = await pc.createAnswer();
  const optimizedSdp = optimizeSdpForCinema(answer.sdp);
  await pc.setLocalDescription({ type: 'answer', sdp: optimizedSdp });

  try {
    await setDoc(getIceDocRef(state.user.id), { offerId, candidates: [], updatedAt: Date.now() });
  } catch {
    // Ignore
  }

  await setDoc(
    getRoomDocRef(),
    {
      session: {
        offererId: session.offererId,
        answererId: state.user.id,
        offerId,
        offer: session.offer,
        answer: { type: 'answer', sdp: optimizedSdp },
        updatedAt: Date.now()
      }
    },
    { merge: true }
  );

  await flushPendingRemoteIceCandidates();
}

function attemptAutoReconnect() {
  if (!state.inCall || !state.remotePeerId) return;
  if (state.user.id < state.remotePeerId) {
    enqueueSignaling(() => initiateOffer(state.remotePeerId));
  } else {
    updateRtcStatusUI('Aguardando reconexão do parceiro...', 'waiting');
  }
}

function subscribeRoom() {
  if (state.roomUnsub) {
    state.roomUnsub();
    state.roomUnsub = null;
  }

  state.roomUnsub = onSnapshot(
    getRoomDocRef(),
    (snapshot) => {
      state.firebaseReady = true;
      if (el.signalingDot) el.signalingDot.className = 'status-dot connected';
      hideAuthUnlockModal();

      const data = snapshot.exists() ? snapshot.data() : {};
      const activePeers = getActivePeersFromSnapshot(data.peers);
      state.lobbyPeers = activePeers;

      // Encontra parceiro ativo mais recente (se um parceiro recarregar a página, prioriza o novo peer)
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

      // Estou na call: verifica saída/entrada ou troca de peer do parceiro
      const previousPartnerId = state.remotePeerId;
      state.remotePeerId = partnerId;
      state.remotePeer = partner;

      if (partnerId && partnerId !== previousPartnerId) {
        if (previousPartnerId) {
          closePeerConnection();
        }
        playSfx('join');
        showToast(`💜 ${partner?.name || 'Seu amor'} entrou na sala!`);
        if (state.isVirtualBrowserActive && state.virtualBrowserEmbedUrl) {
          setTimeout(
            () => sendControlMessage('vb_sync', { active: true, embedUrl: state.virtualBrowserEmbedUrl }),
            600
          );
        }
      } else if (!partnerId && previousPartnerId) {
        playSfx('leave');
        showToast('👋 Parceiro saiu da sessão.');
        closePeerConnection();
        if (state.pinnedUser === 'remote') togglePinSwap('remote');
        updateRtcStatusUI('Aguardando parceiro...', 'waiting');
      }

      updateProfileVisuals();

      if (!partnerId) return;

      // Sincroniza estados visuais caso DataChannel ainda não tenha aberto
      if (!state.dataChannel || state.dataChannel.readyState !== 'open') {
        applyRemoteMediaRender();
      }

      // Lógica determinística Offerer vs Answerer
      const isOfferer = state.user.id < partnerId;
      const session = data.session;

      enqueueSignaling(async () => {
        if (!state.inCall || state.remotePeerId !== partnerId) return;

        if (isOfferer) {
          const validSessionForPair =
            session &&
            session.offererId === state.user.id &&
            session.answererId === partnerId &&
            session.offerId === state.currentOfferId;

          if (!state.pc || !validSessionForPair) {
            await initiateOffer(partnerId);
            return;
          }

          if (
            session.answer &&
            state.pc.signalingState === 'have-local-offer' &&
            state.answeredOfferId !== session.offerId
          ) {
            state.answeredOfferId = session.offerId;
            await state.pc.setRemoteDescription(new RTCSessionDescription(session.answer));
            await flushPendingRemoteIceCandidates();
          }
        } else {
          if (
            session &&
            session.offererId === partnerId &&
            session.answererId === state.user.id &&
            session.offer &&
            !session.answer &&
            session.offerId !== state.handledOfferId
          ) {
            state.handledOfferId = session.offerId;
            await acceptOffer(session, partnerId);
          }
        }
      });
    },
    (err) => {
      console.warn('Firestore room error:', err);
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
// DISPOSITIVOS & MICROFONE / CÂMERA / TELA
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
  const audioConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true
  };
  if (state.selectedMicId) {
    audioConstraints.deviceId = { ideal: state.selectedMicId };
  }
  return navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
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
  } catch {
    showToast('⚠️ Microfone bloqueado ou indisponível.');
  }
}

function stopPrecheckMic() {
  if (state.micAnalyserStop) {
    state.micAnalyserStop();
    state.micAnalyserStop = null;
  }
  if (state.precheckStream) {
    state.precheckStream.getTracks().forEach((t) => t.stop());
    state.precheckStream = null;
  }
  state.precheckActive = false;
  if (el.precheckMicBtn) el.precheckMicBtn.classList.remove('active');
  if (el.precheckMicLabel) el.precheckMicLabel.textContent = 'Testar Microfone';
}

async function enterCall() {
  if (state.inCall) return;

  // Bloqueia entrada se sala já tiver 2 pessoas ativas diferentes
  const others = Object.keys(state.lobbyPeers).filter((pid) => pid !== state.user.id);
  if (others.length >= 2) {
    showToast('🚫 Sala lotada! Máximo 2 participantes VIP por sala.');
    return;
  }

  el.enterCallBtn.disabled = true;
  getAudioCtx();

  try {
    // Reaproveita stream do pré-teste ou captura microfone novo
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

    await writeMyPresence();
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
  if (state.voiceBoostSource) {
    try { state.voiceBoostSource.disconnect(); } catch {}
    state.voiceBoostSource = null;
  }
  if (state.voiceBoostGain) {
    try { state.voiceBoostGain.disconnect(); } catch {}
    state.voiceBoostGain = null;
  }

  [state.localMicStream, state.localCamStream, state.localScreenStream].forEach((s) => {
    if (s) s.getTracks().forEach((t) => t.stop());
  });
  state.localMicStream = null;
  state.localCamStream = null;
  state.localScreenStream = null;

  if (state.isVirtualBrowserActive) {
    unmountVirtualBrowser(false);
  }

  closePeerConnection();
  if (state.remoteIceUnsub) {
    state.remoteIceUnsub();
    state.remoteIceUnsub = null;
  }
  state.remoteIcePeerId = null;

  if (state.pinnedUser) {
    restoreStageLayout();
  }

  state.inCall = false;
  state.isCameraOn = false;
  state.isScreenSharing = false;
  state.hasScreenAudio = false;
  state.isDeafened = false;

  try {
    await updateDoc(getRoomDocRef(), {
      [`peers.${state.user.id}`]: deleteField()
    });
    await deleteDoc(getIceDocRef(state.user.id)).catch(() => {});
  } catch {
    // Ignore cleanup errors on offline exit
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
// CONTROLES INSTANTÂNEOS SEM RENEGOCIAÇÃO (replaceTrack)
// ============================================================================
async function toggleMute() {
  if (!state.inCall) return;

  if (!state.localMicStream) {
    try {
      state.localMicStream = await acquireMicrophoneStream();
      const micTrack = state.localMicStream.getAudioTracks()[0];
      if (state.transceivers.mic && micTrack) {
        await state.transceivers.mic.sender.replaceTrack(micTrack);
      }
      state.micAnalyserStop = attachVuMeter(state.localMicStream, el.activeMicVuFill, (speaking) => {
        state.isSpeaking = speaking;
        el.localTile.classList.toggle('speaking', speaking);
        sendControlMessage('speaking', { speaking });
      });
      state.isMuted = false;
    } catch {
      showToast('⚠️ Microfone bloqueado ou não encontrado.');
      return;
    }
  } else {
    state.isMuted = !state.isMuted;
    state.localMicStream.getAudioTracks().forEach((t) => {
      t.enabled = !state.isMuted;
    });
  }

  playSfx(state.isMuted ? 'mute' : 'unmute');
  el.toggleMicBtn.classList.toggle('muted', state.isMuted);
  if (el.localMutedBadge) el.localMutedBadge.style.display = state.isMuted ? 'inline-block' : 'none';
  syncStateToPartner();
}

function toggleDeafen() {
  state.isDeafened = !state.isDeafened;
  el.toggleDeafenBtn.classList.toggle('muted', state.isDeafened);
  applyAudioVolumes();
  playSfx(state.isDeafened ? 'mute' : 'unmute');

  if (state.isDeafened && !state.isMuted) {
    toggleMute();
  } else {
    syncStateToPartner();
  }
}

async function toggleCamera() {
  if (!state.inCall) return;

  if (state.isCameraOn) {
    if (state.transceivers.cam) {
      await state.transceivers.cam.sender.replaceTrack(null).catch(() => {});
    }
    if (state.localCamStream) {
      state.localCamStream.getTracks().forEach((t) => t.stop());
      state.localCamStream = null;
    }
    el.localVideo.srcObject = null;
    el.localAvatarPlaceholder.style.display = 'flex';
    el.toggleCameraBtn.classList.remove('active');
    state.isCameraOn = false;
    playSfx('screen_off');
  } else {
    try {
      const constraints = {
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          ...(state.selectedCamId ? { deviceId: { ideal: state.selectedCamId } } : { facingMode: 'user' })
        }
      };
      state.localCamStream = await navigator.mediaDevices.getUserMedia(constraints);
      const camTrack = state.localCamStream.getVideoTracks()[0];
      if (state.transceivers.cam && camTrack) {
        await state.transceivers.cam.sender.replaceTrack(camTrack);
      }
      el.localVideo.srcObject = state.localCamStream;
      el.localVideo.play().catch(() => {});
      el.localAvatarPlaceholder.style.display = 'none';
      el.toggleCameraBtn.classList.add('active');
      state.isCameraOn = true;
      playSfx('screen_on');
    } catch {
      showToast('⚠️ Não foi possível ligar a câmera.');
      return;
    }
  }

  syncStateToPartner();
}

async function startScreenShare() {
  if (!state.inCall) return;

  if (state.isVirtualBrowserActive) {
    unmountVirtualBrowser(true);
  }

  try {
    const isHd = state.screenQuality === 'hd';
    const newStream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        cursor: 'always',
        frameRate: { ideal: isHd ? 60 : 30 },
        width: { max: isHd ? 1920 : 1280 },
        height: { max: isHd ? 1080 : 720 }
      },
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      },
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'include'
    });

    // Substitui stream anterior se estiver trocando fonte com som
    if (state.localScreenStream) {
      state.localScreenStream.getTracks().forEach((t) => t.stop());
    }

    state.localScreenStream = newStream;
    const vidTrack = newStream.getVideoTracks()[0] || null;
    const audTrack = newStream.getAudioTracks()[0] || null;

    if (vidTrack && 'contentHint' in vidTrack) vidTrack.contentHint = 'motion';
    if (audTrack && 'contentHint' in audTrack) audTrack.contentHint = 'music';

    if (state.transceivers.screenVideo) {
      await state.transceivers.screenVideo.sender.replaceTrack(vidTrack);
      if (vidTrack) await applyScreenVideoQualityParams(state.transceivers.screenVideo.sender);
    }
    if (state.transceivers.screenAudio) {
      await state.transceivers.screenAudio.sender.replaceTrack(audTrack);
    }

    state.isScreenSharing = true;
    state.hasScreenAudio = Boolean(audTrack);
    el.toggleScreenBtn.classList.add('active');
    el.screenBtnLabel.textContent = 'Parar Tela';

    if (vidTrack) {
      vidTrack.onended = () => {
        if (state.isScreenSharing && state.localScreenStream === newStream) {
          stopScreenShare();
        }
      };
    }

    playSfx('screen_on');
    applyRemoteMediaRender();
    syncStateToPartner();

    if (state.hasScreenAudio) {
      showToast('🎬 Tela transmitida com áudio estéreo de cinema!');
    } else {
      showToast('💡 Dica: esta fonte veio sem som. Escolha uma Guia do Chrome ou marque "Compartilhar áudio".');
    }
  } catch (err) {
    if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
      showToast('Não foi possível iniciar a transmissão.');
    }
  }
}

async function stopScreenShare() {
  if (state.transceivers.screenVideo) {
    await state.transceivers.screenVideo.sender.replaceTrack(null).catch(() => {});
  }
  if (state.transceivers.screenAudio) {
    await state.transceivers.screenAudio.sender.replaceTrack(null).catch(() => {});
  }
  if (state.localScreenStream) {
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
  if (state.isScreenSharing) stopScreenShare();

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
// MODAIS E EVENT LISTENERS
// ============================================================================
function init() {
  applyAudioVolumes();
  updateProfileVisuals();
  populateDeviceSelects();
  loadLobbyAmbientBackdrop();

  // Sync quality selector pills (both Standby inline bar & Modal)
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
        localStorage.setItem('cinema_screen_quality', state.screenQuality);
        syncQualityPills();
      });
    });
  });

  // Firebase Auth & Room Watcher
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  onAuthStateChanged(auth, () => {
    subscribeRoom();
  });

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
    if (state.isScreenSharing) return stopScreenShare();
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
  el.chooseVirtualBrowserCard.addEventListener('click', async () => {
    el.projectionChoiceModal.style.display = 'none';
    const savedUrl = localStorage.getItem('hyperbeam_embed_url') || '';
    const apiKey = (localStorage.getItem('hyperbeam_api_key') || HYPERBEAM_DEFAULT_API_KEY).trim();
    if (savedUrl) return mountVirtualBrowser(savedUrl, true);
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
    el.hbEmbedUrlInput.value = savedUrl;
    el.hyperbeamConfigModal.style.display = 'flex';
  });

  el.closeHyperbeamModal.addEventListener('click', () => (el.hyperbeamConfigModal.style.display = 'none'));
  el.cancelHyperbeamBtn.addEventListener('click', () => (el.hyperbeamConfigModal.style.display = 'none'));
  el.startHyperbeamBtn.addEventListener('click', async () => {
    const apiKey = el.hbApiKeyInput.value.trim() || HYPERBEAM_DEFAULT_API_KEY;
    const embedUrl = el.hbEmbedUrlInput.value.trim();
    el.hyperbeamConfigModal.style.display = 'none';
    if (embedUrl) {
      localStorage.setItem('hyperbeam_embed_url', embedUrl);
      mountVirtualBrowser(embedUrl, true);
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
    localStorage.setItem('cinema_movie_vol', String(state.movieVolume));
    applyAudioVolumes();
  });
  el.partnerVoiceSlider.addEventListener('input', (e) => {
    state.partnerVoiceVolume = Number(e.target.value);
    localStorage.setItem('cinema_voice_vol', String(state.partnerVoiceVolume));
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
    appendChatMessage(getMyDisplayName(), txt, true);
    sendControlMessage('chat', { sender: getMyDisplayName(), text: txt });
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
    localStorage.setItem('cinema_mic_id', state.selectedMicId);
    if (state.inCall && state.localMicStream) {
      try {
        const nextStream = await acquireMicrophoneStream();
        const nextTrack = nextStream.getAudioTracks()[0];
        if (nextTrack) nextTrack.enabled = !state.isMuted;
        state.localMicStream.getTracks().forEach((t) => t.stop());
        state.localMicStream = nextStream;
        if (state.transceivers.mic) await state.transceivers.mic.sender.replaceTrack(nextTrack);
        if (state.micAnalyserStop) state.micAnalyserStop();
        state.micAnalyserStop = attachVuMeter(state.localMicStream, el.activeMicVuFill, (speaking) => {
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
    localStorage.setItem('cinema_cam_id', state.selectedCamId);
    if (state.inCall && state.isCameraOn) {
      await toggleCamera();
      await toggleCamera();
    }
  });

  el.speakerSelect.addEventListener('change', async (e) => {
    state.selectedSpeakerId = e.target.value;
    localStorage.setItem('cinema_speaker_id', state.selectedSpeakerId);
    for (const aud of [el.remoteMicAudio, el.remoteScreenAudio]) {
      if (aud && typeof aud.setSinkId === 'function' && state.selectedSpeakerId) {
        try {
          await aud.setSinkId(state.selectedSpeakerId);
        } catch {
          // Ignore sink switch errors
        }
      }
    }
    showToast('🔊 Saída de áudio atualizada!');
  });

  el.reconnectPeerBtn.addEventListener('click', () => {
    if (!state.inCall || !state.remotePeerId) {
      showToast('Aguardando um parceiro na sala para reconectar.');
      return;
    }
    attemptAutoReconnect();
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

    localStorage.setItem('cinema_user_name', newName);
    localStorage.setItem('cinema_avatar_url', newAvatar);
    localStorage.setItem('cinema_user_color', newColor);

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

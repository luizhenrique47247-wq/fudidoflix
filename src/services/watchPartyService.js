import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';

const WATCH_PARTY_COLLECTION = 'fudidoflix_data';
const WATCH_PARTY_DOC_ID = 'watch_party_meu-coracao';
const STALE_SESSION_MS = 4 * 60 * 60 * 1000;

const CLIENT_ID = `wp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export function getWatchPartyClientId() {
  return CLIENT_ID;
}

function getWatchPartyDocRef() {
  return doc(db, WATCH_PARTY_COLLECTION, WATCH_PARTY_DOC_ID);
}

export function subscribeWatchParty(callback) {
  let lastData = null;

  const unsub = onSnapshot(
    getWatchPartyDocRef(),
    (snap) => {
      if (!snap.exists()) {
        lastData = null;
        callback(null);
        return;
      }
      const data = snap.data();
      if (!data || !data.active || !data.mediaId) {
        lastData = null;
        callback(null);
        return;
      }
      if (data.updatedAt && Date.now() - data.updatedAt > STALE_SESSION_MS) {
        lastData = null;
        callback(null);
        return;
      }
      lastData = data;
      callback(data);
    },
    (err) => {
      console.warn('[WatchParty] Firestore listener:', err);
    }
  );

  const staleCheckTimer = setInterval(() => {
    if (lastData?.updatedAt && Date.now() - lastData.updatedAt > STALE_SESSION_MS) {
      lastData = null;
      callback(null);
    }
  }, 60000);

  return () => {
    clearInterval(staleCheckTimer);
    unsub();
  };
}

export async function startOrUpdateWatchParty({
  sessionId,
  mediaId,
  mediaType,
  title,
  posterPath,
  season = 1,
  episode = 1,
  server,
  hostName = 'Meu amor',
  resolvedStreamUrl = null
}) {
  const now = Date.now();
  await setDoc(
    getWatchPartyDocRef(),
    {
      active: true,
      sessionId,
      mediaId: String(mediaId),
      mediaType,
      title: title || 'Título',
      posterPath: posterPath || '',
      season: Number(season) || 1,
      episode: Number(episode) || 1,
      server: server || 'autoembed',
      resolvedStreamUrl: resolvedStreamUrl || null,
      hostName,
      hostId: CLIENT_ID,
      paused: true,
      currentTime: 0,
      seq: 1,
      forceSeek: false,
      updatedBy: CLIENT_ID,
      updatedAt: now
    },
    { merge: true }
  );
}

export async function updateWatchPartyMedia({
  sessionId,
  season,
  episode,
  server,
  seq,
  hostName,
  resolvedStreamUrl = null
}) {
  const now = Date.now();
  await setDoc(
    getWatchPartyDocRef(),
    {
      active: true,
      sessionId,
      season: Number(season) || 1,
      episode: Number(episode) || 1,
      server,
      resolvedStreamUrl: resolvedStreamUrl || null,
      paused: true,
      currentTime: 0,
      forceSeek: true,
      seq,
      hostName,
      updatedBy: CLIENT_ID,
      updatedAt: now
    },
    { merge: true }
  );
}

export async function publishWatchPartyPlayback({
  sessionId,
  paused,
  currentTime,
  seq,
  forceSeek = false
}) {
  const now = Date.now();
  await setDoc(
    getWatchPartyDocRef(),
    {
      active: true,
      sessionId,
      paused: Boolean(paused),
      currentTime: Number(currentTime || 0),
      forceSeek: Boolean(forceSeek),
      seq,
      updatedBy: CLIENT_ID,
      updatedAt: now
    },
    { merge: true }
  );
}

export async function stopWatchParty(sessionId = null) {
  await setDoc(
    getWatchPartyDocRef(),
    {
      active: false,
      ...(sessionId ? { lastStoppedSessionId: sessionId } : {}),
      stoppedBy: CLIENT_ID,
      updatedAt: Date.now()
    },
    { merge: true }
  );
}

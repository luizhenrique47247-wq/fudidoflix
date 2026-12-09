import { doc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';

const DATA_COLLECTION = 'fudidoflix_data';

// Chaves do localStorage
const WATCHED_HISTORY_KEY = 'fudidoFlixWatchedHistory'; 
const MAX_HISTORY_ITEMS = 20; 
const MAX_CONTINUE_WATCHING_ITEMS = 12;
const MY_LIST_KEY = 'fudidoFlixMyList';
const WATCHED_EPISODES_KEY = 'fudidoFlixWatchedEpisodes';
const CONTINUE_WATCHING_KEY = 'fudidoFlixContinueWatching'; 
const INBOX_KEY = 'fudidoFlixInbox';
const LAST_CHECK_KEY = 'fudidoFlixLastCheck';
const LAST_DAILY_NOTIF_KEY = 'fudidoFlixLastNotifDate';
const DISMISSED_NOTIFS_KEY = 'fudidoFlixDismissedNotifs';
const PROFILES_KEY = 'fudidoFlixProfiles';
const ACTIVE_PROFILE_KEY = 'fudidoFlixActiveProfileId';

// ========================================================================
//  SINCRONIZAÇÃO EM TEMPO REAL COM O FIRESTORE
// ========================================================================

const syncedListeners = new Map();
const normalizeMediaType = (type) => (type === 'anime' ? 'tv' : type);

function notifyStorageUpdated(key) {
  window.dispatchEvent(new CustomEvent('fudidoFlixStorageUpdated', { detail: { key } }));
}

export function unlistenKey(key) {
  const unsub = syncedListeners.get(key);
  if (typeof unsub === 'function') {
    try {
      unsub();
    } catch {
      // Ignore cleanup errors
    }
  }
  syncedListeners.delete(key);
}

export function stopFirestoreSync() {
  for (const unsub of syncedListeners.values()) {
    if (typeof unsub === 'function') {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
  syncedListeners.clear();
}

export async function syncToFirestore(key, items) {
  // Atualiza a UI imediatamente (otimista), mesmo antes da resposta do Firestore
  notifyStorageUpdated(key);
  try {
    await setDoc(doc(db, DATA_COLLECTION, key), {
      items: items,
      updatedAt: new Date().toISOString()
    }, { merge: true });
  } catch (err) {
    console.warn(`[Firestore Sync] Não foi possível salvar em ${key}:`, err);
  }
}

export async function deleteFromFirestore(key) {
  notifyStorageUpdated(key);
  try {
    await deleteDoc(doc(db, DATA_COLLECTION, key));
  } catch (err) {
    console.warn(`[Firestore Delete] Não foi possível deletar ${key}:`, err);
  }
}

export function listenToKey(key) {
  if (!key || syncedListeners.has(key)) return;

  try {
    const unsub = onSnapshot(doc(db, DATA_COLLECTION, key), (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data && data.items !== undefined) {
          localStorage.setItem(key, JSON.stringify(data.items));
          notifyStorageUpdated(key);

          if (key === PROFILES_KEY && Array.isArray(data.items)) {
            const activeIds = new Set(data.items.map((p) => String(p.id)));
            const profilePrefixes = [
              `${MY_LIST_KEY}_`,
              `${WATCHED_HISTORY_KEY}_`,
              `${CONTINUE_WATCHING_KEY}_`,
              `${WATCHED_EPISODES_KEY}_`
            ];
            for (const listenedKey of [...syncedListeners.keys()]) {
              const matchedPrefix = profilePrefixes.find((prefix) => listenedKey.startsWith(prefix));
              if (matchedPrefix) {
                const profId = listenedKey.slice(matchedPrefix.length);
                if (!activeIds.has(profId)) {
                  unlistenKey(listenedKey);
                }
              }
            }
            data.items.forEach(profile => {
              listenToKey(`${MY_LIST_KEY}_${profile.id}`);
              listenToKey(`${WATCHED_HISTORY_KEY}_${profile.id}`);
              listenToKey(`${CONTINUE_WATCHING_KEY}_${profile.id}`);
              listenToKey(`${WATCHED_EPISODES_KEY}_${profile.id}`);
            });
          }
        }
      }
    }, (err) => {
      console.warn(`[Firestore Listener] ${key}:`, err);
      syncedListeners.delete(key);
    });
    syncedListeners.set(key, unsub);
  } catch (err) {
    syncedListeners.delete(key);
    console.warn(`Erro ao iniciar listener Firestore para ${key}:`, err);
  }
}

export function initFirestoreSync() {
  // Escuta os perfis e recomendações
  [PROFILES_KEY, 'fudidoFlixLoveRecommendations'].forEach(listenToKey);

  getProfiles().forEach(profile => {
    listenToKey(`${MY_LIST_KEY}_${profile.id}`);
    listenToKey(`${WATCHED_HISTORY_KEY}_${profile.id}`);
    listenToKey(`${CONTINUE_WATCHING_KEY}_${profile.id}`);
    listenToKey(`${WATCHED_EPISODES_KEY}_${profile.id}`);
  });
}

// ========================================================================
//  GERENCIAMENTO DE PERFIS
// ========================================================================

export function getProfiles() {
    try {
        const profilesJson = localStorage.getItem(PROFILES_KEY);
        if (!profilesJson) {
            return [];
        }
        return JSON.parse(profilesJson);
    } catch (error) {
        console.error("Erro ao ler perfis:", error);
        return [];
    }
}

export function saveProfile(name, avatar = '') {
    if (!name || !name.trim()) return null;
    try {
        const profiles = getProfiles();
        const id = 'profile_' + Date.now();
        const selectedAvatar = avatar || `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(name.trim())}`;
        const newProfile = { id, name: name.trim(), avatar: selectedAvatar };
        profiles.push(newProfile);
        localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
        syncToFirestore(PROFILES_KEY, profiles);
        listenToKey(`${MY_LIST_KEY}_${newProfile.id}`);
        listenToKey(`${WATCHED_HISTORY_KEY}_${newProfile.id}`);
        listenToKey(`${CONTINUE_WATCHING_KEY}_${newProfile.id}`);
        listenToKey(`${WATCHED_EPISODES_KEY}_${newProfile.id}`);
        return newProfile;
    } catch (error) {
        console.error("Erro ao salvar perfil:", error);
        return null;
    }
}

export function updateProfile(id, name, avatar) {
    try {
        let profiles = getProfiles();
        profiles = profiles.map(p => {
            if (p.id === id) {
                return { ...p, name: name.trim(), avatar: avatar || p.avatar };
            }
            return p;
        });
        localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
        syncToFirestore(PROFILES_KEY, profiles);
    } catch (error) {
        console.error("Erro ao atualizar perfil:", error);
    }
}

export function deleteProfile(id) {
    try {
        let profiles = getProfiles();
        profiles = profiles.filter(p => p.id !== id);
        localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
        syncToFirestore(PROFILES_KEY, profiles);
        
        // Limpeza dos dados do perfil local e listeners/docs no Firestore
        unlistenKey(`${WATCHED_HISTORY_KEY}_${id}`);
        unlistenKey(`${MY_LIST_KEY}_${id}`);
        unlistenKey(`${WATCHED_EPISODES_KEY}_${id}`);
        unlistenKey(`${CONTINUE_WATCHING_KEY}_${id}`);

        localStorage.removeItem(`${WATCHED_HISTORY_KEY}_${id}`);
        localStorage.removeItem(`${MY_LIST_KEY}_${id}`);
        localStorage.removeItem(`${WATCHED_EPISODES_KEY}_${id}`);
        localStorage.removeItem(`${CONTINUE_WATCHING_KEY}_${id}`);
        localStorage.removeItem(`${INBOX_KEY}_${id}`);
        localStorage.removeItem(`${LAST_CHECK_KEY}_${id}`);
        localStorage.removeItem(`${LAST_DAILY_NOTIF_KEY}_${id}`);
        localStorage.removeItem(`${DISMISSED_NOTIFS_KEY}_${id}`);
        localStorage.removeItem(`fudidoFlixInstalledAddons_${id}`);
        localStorage.removeItem(`fudidoFlixRealDebridToken_${id}`);
        deleteFromFirestore(`${WATCHED_HISTORY_KEY}_${id}`);
        deleteFromFirestore(`${MY_LIST_KEY}_${id}`);
        deleteFromFirestore(`${WATCHED_EPISODES_KEY}_${id}`);
        deleteFromFirestore(`${CONTINUE_WATCHING_KEY}_${id}`);
        
        if (getActiveProfileId() === id) {
            clearActiveProfileId();
        }
    } catch (error) {
        console.error("Erro ao deletar perfil:", error);
    }
}

export function getActiveProfileId() {
    try {
        return sessionStorage.getItem(ACTIVE_PROFILE_KEY) || '';
    } catch (error) {
        return '';
    }
}

export function getActiveProfile() {
    const activeId = getActiveProfileId();
    if (!activeId) return null;
    const profiles = getProfiles();
    return profiles.find(p => p.id === activeId) || null;
}

export function setActiveProfileId(id) {
    try {
        sessionStorage.setItem(ACTIVE_PROFILE_KEY, id);
    } catch (error) {
        console.error("Erro ao definir perfil ativo:", error);
    }
}

export function clearActiveProfileId() {
    try {
        sessionStorage.removeItem(ACTIVE_PROFILE_KEY);
    } catch (error) {
        console.error("Erro ao limpar perfil ativo:", error);
    }
}

// Scoped key helper based on active profile
const getScopedKey = (baseKey) => {
    const profileId = getActiveProfileId();
    if (!profileId) return baseKey;
    return `${baseKey}_${profileId}`;
};

// ========================================================================
//  HISTÓRICO (Para o carrossel "Últimos Assistidos")
// ========================================================================

export function getWatchedHistory() {
    try {
        const historyJson = localStorage.getItem(getScopedKey(WATCHED_HISTORY_KEY));
        return historyJson ? JSON.parse(historyJson) : [];
    } catch (error) {
        console.error("Erro ao ler histórico do localStorage:", error);
        return [];
    }
}

export function saveToWatchedHistory(itemData) {
    if (!itemData || !itemData.id || !itemData.type || !itemData.poster_path || !(itemData.title || itemData.name)) {
        console.warn("[saveToWatchedHistory] Dados incompletos para salvar:", itemData);
        return;
    }

    const cleanType = normalizeMediaType(itemData.type);
    const numId = Number(itemData.id);

    try {
        let history = getWatchedHistory();
        const existing = history.find(
            item => Number(item.id) === numId && normalizeMediaType(item.type) === cleanType
        );
        const itemPayload = {
            ...(existing || {}),
            id: numId,
            type: cleanType,
            title: itemData.title || itemData.name,
            poster_path: itemData.poster_path,
            backdrop_path: itemData.backdrop_path || existing?.backdrop_path || '',
            vote_average: itemData.vote_average ?? existing?.vote_average ?? null,
            release_date: itemData.release_date || itemData.first_air_date || existing?.release_date || '',
            media_type: cleanType
        };

        history = history.filter(item => !(Number(item.id) === numId && normalizeMediaType(item.type) === cleanType));
        history.unshift(itemPayload);
        history = history.slice(0, MAX_HISTORY_ITEMS);
        localStorage.setItem(getScopedKey(WATCHED_HISTORY_KEY), JSON.stringify(history));
        syncToFirestore(getScopedKey(WATCHED_HISTORY_KEY), history);
    } catch (error) {
        console.error("Erro ao salvar histórico:", error);
    }
}

export function getContinueWatchingList() {
    try {
        const listJson = localStorage.getItem(getScopedKey(CONTINUE_WATCHING_KEY));
        return listJson ? JSON.parse(listJson) : [];
    } catch (error) {
        console.error("Erro ao ler Lista 'Continuar Assistindo':", error);
        return [];
    }
}

export function getPlaybackProgress(id, type, season = null, episode = null) {
    const numId = Number(id);
    if (!numId || !type) return null;
    const cleanType = normalizeMediaType(type);
    const list = getContinueWatchingList();
    const entry = list.find(
        item => Number(item.id) === numId && normalizeMediaType(item.type || item.media_type) === cleanType
    );
    if (!entry) return null;

    if (cleanType === 'tv' && season != null && episode != null) {
        if (Number(entry.season) !== Number(season) || Number(entry.episode) !== Number(episode)) {
            return null;
        }
    }
    return entry;
}

export function savePlaybackProgress(payload, options = {}) {
    const { syncRemote = false, ended = false } = options;
    if (!payload || !payload.id || !payload.type) {
        return { status: 'invalid', progressPct: 0 };
    }

    const numId = Number(payload.id);
    const cleanType = normalizeMediaType(payload.type);
    const currentTime = Number(payload.currentTime || 0);
    const duration = Number(payload.duration || 0);

    if (!numId || !Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 30) {
        return { status: 'invalid', progressPct: 0 };
    }

    const pct = ended
        ? 100
        : Math.min(100, Math.max(0, Math.round((currentTime / duration) * 100)));
    const isCompleted = ended || pct >= 90;
    const meetsEntryThreshold =
        currentTime >= 120 || (duration < 2400 && currentTime >= 30 && pct >= 3);

    try {
        if (isCompleted) {
            const nextContinue = getContinueWatchingList().filter(
                item => !(Number(item.id) === numId && normalizeMediaType(item.type || item.media_type) === cleanType)
            );
            localStorage.setItem(getScopedKey(CONTINUE_WATCHING_KEY), JSON.stringify(nextContinue));
            syncToFirestore(getScopedKey(CONTINUE_WATCHING_KEY), nextContinue);
            notifyStorageUpdated('ContinueWatching');

            if (cleanType === 'tv' && payload.season && payload.episode) {
                saveWatchedEpisode({
                    id: numId,
                    type: 'tv',
                    season: Number(payload.season),
                    episode: Number(payload.episode)
                });
            }

            const history = getWatchedHistory().map(item =>
                Number(item.id) === numId && normalizeMediaType(item.type) === cleanType
                    ? { ...item, completed: true, progressPct: 100 }
                    : item
            );
            const scopedHistoryKey = getScopedKey(WATCHED_HISTORY_KEY);
            localStorage.setItem(scopedHistoryKey, JSON.stringify(history));
            syncToFirestore(scopedHistoryKey, history);
            notifyStorageUpdated('WatchedHistory');

            return { status: 'completed', progressPct: 100, syncedRemote: true };
        }

        if (!meetsEntryThreshold) {
            return { status: 'below_threshold', progressPct: pct, syncedRemote: false };
        }

        let continueList = getContinueWatchingList();
        const existingContinue = continueList.find(
            item => Number(item.id) === numId && normalizeMediaType(item.type || item.media_type) === cleanType
        );
        const existingHistory = getWatchedHistory().find(
            item => Number(item.id) === numId && normalizeMediaType(item.type) === cleanType
        );
        const meta = existingContinue || existingHistory || {};

        const entry = {
            id: numId,
            type: cleanType,
            media_type: cleanType,
            title: payload.title || meta.title || meta.name || '',
            poster_path: payload.poster_path || meta.poster_path || '',
            backdrop_path: payload.backdrop_path || meta.backdrop_path || '',
            vote_average: payload.vote_average ?? meta.vote_average ?? null,
            release_date: payload.release_date || meta.release_date || '',
            currentTime: Math.floor(currentTime),
            duration: Math.floor(duration),
            progressPct: pct,
            season: cleanType === 'tv' ? Number(payload.season || 1) : null,
            episode: cleanType === 'tv' ? Number(payload.episode || 1) : null,
            server: payload.server || meta.server || null,
            updatedAt: Date.now()
        };

        if (!entry.poster_path || !entry.title) {
            return { status: 'missing_metadata', progressPct: pct, syncedRemote: false };
        }

        continueList = continueList.filter(
            item => !(Number(item.id) === numId && normalizeMediaType(item.type || item.media_type) === cleanType)
        );
        continueList.unshift(entry);
        continueList = continueList.slice(0, MAX_CONTINUE_WATCHING_ITEMS);

        localStorage.setItem(getScopedKey(CONTINUE_WATCHING_KEY), JSON.stringify(continueList));
        notifyStorageUpdated('ContinueWatching');

        if (syncRemote) {
            syncToFirestore(getScopedKey(CONTINUE_WATCHING_KEY), continueList);
        }

        return { status: 'saved', progressPct: pct, syncedRemote: Boolean(syncRemote) };
    } catch (error) {
        console.error("Erro ao salvar progresso de reprodução:", error);
        return { status: 'error', progressPct: pct, syncedRemote: false };
    }
}

export function removeOnlyFromContinueWatching(id, type = null) {
    const numId = Number(id);
    if (!numId) return;
    const cleanType = type ? normalizeMediaType(type) : null;

    const matchPredicate = (item) =>
        !(Number(item.id) === numId && (!cleanType || normalizeMediaType(item.type || item.media_type) === cleanType));

    try {
        const continueList = getContinueWatchingList().filter(matchPredicate);
        localStorage.setItem(getScopedKey(CONTINUE_WATCHING_KEY), JSON.stringify(continueList));
        syncToFirestore(getScopedKey(CONTINUE_WATCHING_KEY), continueList);
        notifyStorageUpdated('ContinueWatching');
    } catch (error) {
        console.error(`Erro ao remover item ${id} de Continuar Assistindo:`, error);
    }
}

export function removeFromContinueWatching(id, type = null) {
    const numId = Number(id);
    if (!numId) return;
    const cleanType = type ? normalizeMediaType(type) : null;

    const matchPredicate = (item) =>
        !(Number(item.id) === numId && (!cleanType || normalizeMediaType(item.type || item.media_type) === cleanType));

    try {
        const continueList = getContinueWatchingList().filter(matchPredicate);
        localStorage.setItem(getScopedKey(CONTINUE_WATCHING_KEY), JSON.stringify(continueList));
        syncToFirestore(getScopedKey(CONTINUE_WATCHING_KEY), continueList);

        const historyList = getWatchedHistory().filter(matchPredicate);
        localStorage.setItem(getScopedKey(WATCHED_HISTORY_KEY), JSON.stringify(historyList));
        syncToFirestore(getScopedKey(WATCHED_HISTORY_KEY), historyList);
    } catch (error) {
        console.error(`Erro ao remover item ${id} do histórico:`, error);
    }
}

// ========================================================================
//  MINHA LISTA
// ========================================================================

export function getMyList() {
    try {
        const myListJson = localStorage.getItem(getScopedKey(MY_LIST_KEY));
        return myListJson ? JSON.parse(myListJson) : [];
    } catch (error) {
        console.error("Erro ao ler Minha Lista do localStorage:", error);
        return [];
    }
}

export function isItemInMyList(id, type) {
    const list = getMyList();
    const cleanType = normalizeMediaType(type);
    return list.some(item => Number(item.id) === Number(id) && normalizeMediaType(item.type || item.media_type) === cleanType);
}

export function saveToMyList(itemData) {
    if (!itemData || !itemData.id || !itemData.type) {
        console.warn("[saveToMyList] Dados incompletos para salvar:", itemData);
        return;
    }

    const cleanType = normalizeMediaType(itemData.type);
    try {
        let list = getMyList();
        if (!isItemInMyList(itemData.id, cleanType)) {
            const enrichedItem = {
                ...itemData,
                id: Number(itemData.id),
                type: cleanType,
                media_type: cleanType,
                backdrop_path: itemData.backdrop_path || '',
                vote_average: itemData.vote_average ?? null,
                release_date: itemData.release_date || itemData.first_air_date || ''
            };
            list.unshift(enrichedItem);
            localStorage.setItem(getScopedKey(MY_LIST_KEY), JSON.stringify(list));
            syncToFirestore(getScopedKey(MY_LIST_KEY), list);
        }
    } catch (error) {
        console.error("Erro ao salvar em Minha Lista:", error);
    }
}

export function removeFromMyList(id, type) {
    const cleanType = normalizeMediaType(type);
    try {
        let list = getMyList();
        list = list.filter(item => !(Number(item.id) === Number(id) && normalizeMediaType(item.type || item.media_type) === cleanType));
        localStorage.setItem(getScopedKey(MY_LIST_KEY), JSON.stringify(list));
        syncToFirestore(getScopedKey(MY_LIST_KEY), list);
    } catch (error) {
        console.error("Erro ao remover de Minha Lista:", error);
    }
}

export function clearMyList() {
    try {
        localStorage.removeItem(getScopedKey(MY_LIST_KEY));
        syncToFirestore(getScopedKey(MY_LIST_KEY), []);
    } catch (error) {
        console.error("Erro ao limpar Minha Lista:", error);
    }
}

// ========================================================================
//  EPISÓDIOS ASSISTIDOS
// ========================================================================

export function getWatchedEpisodes() {
    try {
        const episodesJson = localStorage.getItem(getScopedKey(WATCHED_EPISODES_KEY));
        const parsed = episodesJson ? JSON.parse(episodesJson) : [];
        return Array.isArray(parsed) ? parsed.filter(ep => ep && normalizeMediaType(ep.type) === 'tv') : [];
    } catch (error) {
        console.error("Erro ao ler histórico de episódios:", error);
        return [];
    }
}

export function saveWatchedEpisode(itemData) {
    if (!itemData || !itemData.id || normalizeMediaType(itemData.type) !== 'tv' || !itemData.season || !itemData.episode) {
        return;
    }

    try {
        let episodes = getWatchedEpisodes();
        const seriesId = Number(itemData.id);
        const seasonNum = Number(itemData.season);
        const episodeNum = Number(itemData.episode);

        const existingIndex = episodes.findIndex(
            ep => Number(ep.id) === seriesId && Number(ep.season) === seasonNum && Number(ep.episode) === episodeNum
        );

        const episodePayload = {
            id: seriesId,
            type: 'tv',
            season: seasonNum,
            episode: episodeNum,
            watchedAt: new Date().toISOString()
        };

        if (existingIndex > -1) {
            episodes[existingIndex] = episodePayload;
        } else {
            episodes.unshift(episodePayload);
        }

        localStorage.setItem(getScopedKey(WATCHED_EPISODES_KEY), JSON.stringify(episodes));
        syncToFirestore(getScopedKey(WATCHED_EPISODES_KEY), episodes);
    } catch (error) {
        console.error("Erro ao salvar episódio assistido:", error);
    }
}

export function isEpisodeWatched(id, type, season, episode) {
    const episodes = getWatchedEpisodes();
    return episodes.some(
        ep => Number(ep.id) === Number(id) && Number(ep.season) === Number(season) && Number(ep.episode) === Number(episode)
    );
}

export function clearAllHistory() {
    try {
        localStorage.removeItem(getScopedKey(WATCHED_HISTORY_KEY));
        localStorage.removeItem(getScopedKey(CONTINUE_WATCHING_KEY));
        localStorage.removeItem(getScopedKey(WATCHED_EPISODES_KEY));
        syncToFirestore(getScopedKey(WATCHED_HISTORY_KEY), []);
        syncToFirestore(getScopedKey(CONTINUE_WATCHING_KEY), []);
        syncToFirestore(getScopedKey(WATCHED_EPISODES_KEY), []);
    } catch (error) {
        console.error("Erro ao limpar histórico:", error);
    }
}

// ========================================================================
//  NOTIFICAÇÕES & INBOX
// ========================================================================

export function getDismissedNotifIds() {
    try {
        const json = localStorage.getItem(getScopedKey(DISMISSED_NOTIFS_KEY));
        return json ? JSON.parse(json) : [];
    } catch {
        return [];
    }
}

export function dismissManyNotifIds(ids = []) {
    try {
        const cleanIds = ids.filter(Boolean);
        if (cleanIds.length === 0) return;
        const current = getDismissedNotifIds();
        const merged = Array.from(new Set([...cleanIds, ...current])).slice(0, 100);
        localStorage.setItem(getScopedKey(DISMISSED_NOTIFS_KEY), JSON.stringify(merged));
    } catch (error) {
        console.error("Erro ao registrar notificações dispensadas:", error);
    }
}

export function dismissNotifId(uniqueId) {
    if (!uniqueId) return;
    dismissManyNotifIds([uniqueId]);
}

export function getInbox() {
    try {
        const inboxJson = localStorage.getItem(getScopedKey(INBOX_KEY));
        const parsed = inboxJson ? JSON.parse(inboxJson) : [];
        return Array.isArray(parsed) ? parsed.filter(item => item && item.title) : [];
    } catch (error) {
        console.error("Erro ao ler caixa de entrada:", error);
        return [];
    }
}

export function saveToInbox(notificationItem) {
    if (!notificationItem || !notificationItem.title) return false;
    try {
        const dismissed = getDismissedNotifIds();
        if (notificationItem.uniqueId && dismissed.includes(notificationItem.uniqueId)) {
            return false;
        }
        let inbox = getInbox();
        if (notificationItem.uniqueId) {
            inbox = inbox.filter(item => item.uniqueId !== notificationItem.uniqueId);
        }
        inbox.unshift(notificationItem);
        inbox = inbox.slice(0, 15);
        localStorage.setItem(getScopedKey(INBOX_KEY), JSON.stringify(inbox));
        window.dispatchEvent(new CustomEvent('fudidoFlixStorageUpdated', { detail: { key: 'Inbox' } }));
        return true;
    } catch (error) {
        console.error("Erro ao salvar na caixa de entrada:", error);
        return false;
    }
}

export function removeFromInbox(uniqueId) {
    try {
        if (uniqueId) dismissNotifId(uniqueId);
        let inbox = getInbox();
        inbox = inbox.filter(item => item.uniqueId !== uniqueId);
        localStorage.setItem(getScopedKey(INBOX_KEY), JSON.stringify(inbox));
        window.dispatchEvent(new CustomEvent('fudidoFlixStorageUpdated', { detail: { key: 'Inbox' } }));
    } catch (error) {
        console.error("Erro ao remover item da caixa de entrada:", error);
    }
}

export function clearInbox() {
    try {
        const currentIds = getInbox().map(item => item.uniqueId).filter(Boolean);
        if (currentIds.length > 0) {
            dismissManyNotifIds(currentIds);
        }
        localStorage.removeItem(getScopedKey(INBOX_KEY));
        window.dispatchEvent(new CustomEvent('fudidoFlixStorageUpdated', { detail: { key: 'Inbox' } }));
    } catch (error) {
        console.error("Erro ao limpar caixa de entrada:", error);
    }
}

export function getLastCheck() {
    try {
        return localStorage.getItem(getScopedKey(LAST_CHECK_KEY));
    } catch (error) {
        return null;
    }
}

export function setLastCheck(isoString = null) {
    try {
        localStorage.setItem(getScopedKey(LAST_CHECK_KEY), isoString || new Date().toISOString());
    } catch (error) {
        console.error("Erro ao definir data do último check:", error);
    }
}

export function getLastDailyNotifDate() {
    try {
        return localStorage.getItem(getScopedKey(LAST_DAILY_NOTIF_KEY));
    } catch {
        return null;
    }
}

export function setLastDailyNotifDate(dateStr) {
    try {
        localStorage.setItem(getScopedKey(LAST_DAILY_NOTIF_KEY), dateStr);
    } catch (error) {
        console.error("Erro ao salvar data da notificação diária:", error);
    }
}

// ========================================================================
//  INDICAÇÕES DO AMOR (CINE AMOR)
// ========================================================================

export function getLoveRecommendations() {
    try {
        const listJson = localStorage.getItem('fudidoFlixLoveRecommendations');
        return listJson ? JSON.parse(listJson) : [];
    } catch (error) {
        console.error("Erro ao ler Indicações do Amor:", error);
        return [];
    }
}

export function saveLoveRecommendation(item, message = '', senderName = 'Meu amor', targetProfileName = 'Todos') {
    if (!item || !item.id) return null;
    try {
        let list = getLoveRecommendations();
        const newRec = {
            uniqueId: 'love_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
            id: item.id,
            type: item.type || item.media_type || 'movie',
            title: item.title || item.name,
            poster_path: item.poster_path,
            backdrop_path: item.backdrop_path,
            message: message.trim(),
            senderName: senderName.trim(),
            targetProfileName: targetProfileName.trim(),
            createdAt: new Date().toISOString()
        };
        list.unshift(newRec);
        localStorage.setItem('fudidoFlixLoveRecommendations', JSON.stringify(list));
        syncToFirestore('fudidoFlixLoveRecommendations', list);
        return newRec;
    } catch (error) {
        console.error("Erro ao salvar Indicação do Amor:", error);
        return null;
    }
}

export function deleteLoveRecommendation(id) {
    try {
        let list = getLoveRecommendations();
        list = list.filter(item => item.uniqueId !== id);
        localStorage.setItem('fudidoFlixLoveRecommendations', JSON.stringify(list));
        syncToFirestore('fudidoFlixLoveRecommendations', list);
    } catch (error) {
        console.error("Erro ao deletar Indicação do Amor:", error);
    }
}

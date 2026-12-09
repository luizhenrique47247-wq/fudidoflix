import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ArrowLeft,
  X,
  ListVideo,
  SkipForward,
  Loader2,
  Eye,
  Server,
  Heart,
  Zap,
  Shield,
  ShieldOff,
  SlidersHorizontal,
  Volume2,
  Moon,
  Sun,
  Maximize2,
  PictureInPicture2,
  RotateCcw,
  Play
} from 'lucide-react';
import { fetchTMDB, IMG_POSTER_URL } from '../services/api';
import * as Storage from '../services/storageService';
import NetflixDropdown from './NetflixDropdown';
import { showToast } from './ToastContainer';
import {
  getWatchPartyClientId,
  startOrUpdateWatchParty,
  updateWatchPartyMedia,
  publishWatchPartyPlayback,
  stopWatchParty
} from '../services/watchPartyService';

function formatTime(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatResolutionBadge(width, height) {
  const w = Number(width || 0);
  const h = Number(height || 0);
  if (h <= 0 && w <= 0) return null;
  if (h >= 2100 || w >= 3800) {
    return { label: '4K', badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-400/40' };
  }
  if (h >= 1000 || w >= 1880) {
    return { label: '1080p', badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' };
  }
  if (h >= 700 || w >= 1240) {
    return { label: '720p', badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-400/40' };
  }
  return { label: `${h || w}p`, badgeClass: 'bg-white/10 text-zinc-200 border-white/20' };
}

const DEFAULT_ENHANCEMENTS = {
  boostPct: 100,
  nightMode: false,
  darkScene: false,
  playbackRate: 1,
  zoom219: false
};

function getSeriesSlug(itemData) {
  if (!itemData) return '';
  const name =
    itemData.original_name || itemData.original_title || itemData.name || itemData.title || '';
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const PLAYER_APIS = {
  viewplayer: {
    needsImdbForMovie: true,
    movie: (id, imdbId) => `https://viewplayer.online/filme/${imdbId || id}`,
    tv: (id, s, e, imdbId, itemData) => {
      const slug = getSeriesSlug(itemData);
      return slug
        ? `https://viewplayer.online/embed/${slug}/`
        : `https://autoembed.co/tv/tmdb/${id}-${s}-${e}`;
    }
  },
  autoembed: {
    needsImdbForMovie: false,
    movie: (id) => `https://autoembed.co/movie/tmdb/${id}`,
    tv: (id, s, e) => `https://autoembed.co/tv/tmdb/${id}-${s}-${e}`
  },
  vidlink: {
    needsImdbForMovie: false,
    movie: (id) => `https://vidlink.pro/movie/${id}`,
    tv: (id, s, e) => `https://vidlink.pro/tv/${id}/${s}/${e}`
  },
  vidsrc: {
    needsImdbForMovie: true,
    movie: (id, imdbId) => `https://vidsrc.sh/embed/movie/${imdbId || id}`,
    tv: (id, s, e) => `https://vidsrc.sh/embed/tv/${id}/${s}/${e}`
  },
  multiembed: {
    needsImdbForMovie: true,
    movie: (id, imdbId) => `https://multiembed.mov/?video_id=${imdbId || id}`,
    tv: (id, s, e) => `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}`
  },
  twoembed: {
    needsImdbForMovie: true,
    movie: (id, imdbId) => `https://www.2embed.cc/embed/${imdbId || id}`,
    tv: (id, s, e) => `https://www.2embed.cc/embedtv/${id}&s=${s}&e=${e}`
  }
};

export default function PlayerModal({
  id,
  type: rawType,
  initialSeason,
  initialEpisode,
  itemData,
  resolvedStreamUrl,
  isTrailer,
  trailerKey,
  initialServer = null,
  initialWatchParty = false,
  watchPartySession = null,
  activeProfileName = 'Meu amor',
  onClose,
  onPlayerClose
}) {
  const type = rawType === 'anime' ? 'tv' : rawType;
  const normalizedInitialSeason = Number(initialSeason) || 1;
  const normalizedInitialEpisode = Number(initialEpisode) || 1;
  const [server, setServer] = useState(
    initialServer || (type === 'movie' ? 'viewplayer' : 'autoembed')
  );
  const [fetchedItemData, setFetchedItemData] = useState(null);

  const initialImdb =
    itemData?.imdb_id || (typeof id === 'string' && id.startsWith('tt') ? id : '');
  const [imdbId, setImdbId] = useState(initialImdb);
  const [imdbLoading, setImdbLoading] = useState(
    Boolean(!initialImdb && id && type !== 'channel' && !isTrailer)
  );

  const [currentSeason, setCurrentSeason] = useState(normalizedInitialSeason);
  const [currentEpisode, setCurrentEpisode] = useState(normalizedInitialEpisode);
  const [epListOpen, setEpListOpen] = useState(false);
  const [seasons, setSeasons] = useState([]);
  const [selectedEpListSeason, setSelectedEpListSeason] = useState(normalizedInitialSeason);
  const [epListEpisodes, setEpListEpisodes] = useState([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [playerUrl, setPlayerUrl] = useState('');

  const effectiveItemData = itemData || fetchedItemData;

  // Auto-hiding Netflix Top HUD
  const [hudVisible, setHudVisible] = useState(true);
  const [serverMenuOpen, setServerMenuOpen] = useState(false);
  const [enhancementsOpen, setEnhancementsOpen] = useState(false);
  const hudTimerRef = useRef(null);
  const videoRef = useRef(null);

  // Extensão Plus: Bloqueio de Pop-ups, Selo de Resolução, Progresso Real, Auto-Next e Ajustes Extras
  const [popupBlockerOn, setPopupBlockerOn] = useState(() => {
    try {
      return localStorage.getItem('fudidoFlixPopupBlocker') !== 'false';
    } catch {
      return true;
    }
  });
  const [blockedPopupsCount, setBlockedPopupsCount] = useState(0);
  const [videoMeta, setVideoMeta] = useState(null);
  const [enhancements, setEnhancements] = useState(DEFAULT_ENHANCEMENTS);
  const [autoNextCountdown, setAutoNextCountdown] = useState(null);

  const popupBlockerOnRef = useRef(popupBlockerOn);
  const enhancementsRef = useRef(enhancements);
  const latestProgressRef = useRef({ currentTime: 0, duration: 0 });
  const lastRemoteSyncAtRef = useRef(0);
  const completedReportedRef = useRef(false);
  const resumeRequestedForKeyRef = useRef('');
  const autoNextDismissedRef = useRef(false);
  const blockedToastShownRef = useRef(false);
  const directLastProgressEmitRef = useRef(0);
  const directAudioRef = useRef({ ctx: null, source: null, compressor: null, gain: null, videoEl: null });
  const preDuckDirectVolumeRef = useRef(null);
  const directDuckRampRef = useRef(null);
  const hasClosedRef = useRef(false);
  const handleNextEpisodeRef = useRef(null);

  // Watch Party ("Assistir Juntos") + Extensão Chrome Bridge
  const myWpClientId = getWatchPartyClientId();
  const [watchPartyOn, setWatchPartyOn] = useState(Boolean(initialWatchParty && !isTrailer));
  const [extReady, setExtReady] = useState(() =>
    Boolean(typeof document !== 'undefined' && document.documentElement.dataset.fudidoFlixSyncExt)
  );
  const [extVideoConnected, setExtVideoConnected] = useState(false);
  const watchPartyOnRef = useRef(watchPartyOn);
  const isWatchPartyHostRef = useRef(
    Boolean(
      initialWatchParty &&
        watchPartySession?.hostId &&
        watchPartySession.hostId === myWpClientId
    )
  );
  const wpSessionIdRef = useRef(
    initialWatchParty && watchPartySession?.sessionId ? watchPartySession.sessionId : null
  );
  const wpSeqRef = useRef(
    initialWatchParty && watchPartySession?.seq ? Number(watchPartySession.seq) : 0
  );
  const lastHandledSeqRef = useRef(
    initialWatchParty && watchPartySession?.seq ? Number(watchPartySession.seq) : 0
  );
  const wpConfirmedActiveRef = useRef(Boolean(initialWatchParty && watchPartySession?.active));
  const lastRemotePausedRef = useRef(watchPartySession?.paused ?? null);
  const localDirectSuppressUntilRef = useRef(0);

  useEffect(() => {
    watchPartyOnRef.current = watchPartyOn;
  }, [watchPartyOn]);

  const revealHud = () => {
    setHudVisible(true);
    if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    if (!serverMenuOpen && !epListOpen && !enhancementsOpen) {
      hudTimerRef.current = setTimeout(() => {
        setHudVisible(false);
      }, 3600);
    }
  };

  useEffect(() => {
    revealHud();
    return () => {
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    };
  }, [serverMenuOpen, epListOpen, enhancementsOpen, playerUrl]);

  useEffect(() => {
    popupBlockerOnRef.current = popupBlockerOn;
  }, [popupBlockerOn]);

  useEffect(() => {
    enhancementsRef.current = enhancements;
  }, [enhancements]);

  useEffect(() => {
    setExtVideoConnected(false);
    setVideoMeta(null);
    setAutoNextCountdown(null);
    autoNextDismissedRef.current = false;
    completedReportedRef.current = false;
    latestProgressRef.current = { currentTime: 0, duration: 0 };
    resumeRequestedForKeyRef.current = '';
  }, [id, type, currentSeason, currentEpisode, playerUrl]);

  const mediaTitle =
    effectiveItemData?.title || effectiveItemData?.name || (isTrailer ? 'Trailer' : 'Reproduzindo');

  const nextEpisodeTarget = useMemo(() => {
    if (type !== 'tv' || isTrailer || seasons.length === 0) return null;
    const currentSeasonData = seasons.find((s) => s.season_number === currentSeason);
    const maxEpisodes = currentSeasonData ? currentSeasonData.episode_count : 99;
    if (currentEpisode < maxEpisodes) {
      return { season: currentSeason, episode: currentEpisode + 1 };
    }
    const nextSeasonIdx = seasons.findIndex((s) => s.season_number === currentSeason) + 1;
    if (nextSeasonIdx > 0 && nextSeasonIdx < seasons.length) {
      return { season: seasons[nextSeasonIdx].season_number, episode: 1 };
    }
    return null;
  }, [type, isTrailer, seasons, currentSeason, currentEpisode]);

  const playerContextRef = useRef({});
  playerContextRef.current = {
    id,
    type,
    isTrailer,
    currentSeason,
    currentEpisode,
    server,
    playerUrl,
    mediaTitle,
    effectiveItemData,
    nextEpisodeTarget,
    autoNextCountdown
  };

  const handleProgressTick = ({ currentTime, duration, reason = 'tick' }) => {
    const ctx = playerContextRef.current;
    if (ctx.isTrailer || !ctx.id || !Number.isFinite(duration) || duration <= 30) return;

    latestProgressRef.current = { currentTime, duration };
    const shouldSyncRemote =
      reason === 'pause' ||
      reason === 'close' ||
      reason === 'ended' ||
      Date.now() - lastRemoteSyncAtRef.current >= 180000;

    const res = Storage.savePlaybackProgress(
      {
        id: ctx.id,
        type: ctx.type,
        title: ctx.mediaTitle,
        poster_path: ctx.effectiveItemData?.poster_path || '',
        backdrop_path: ctx.effectiveItemData?.backdrop_path || '',
        vote_average: ctx.effectiveItemData?.vote_average ?? null,
        release_date: ctx.effectiveItemData?.release_date || ctx.effectiveItemData?.first_air_date || '',
        season: ctx.currentSeason,
        episode: ctx.currentEpisode,
        server: ctx.server,
        currentTime,
        duration
      },
      { syncRemote: shouldSyncRemote, ended: reason === 'ended' }
    );

    if (res?.syncedRemote) {
      lastRemoteSyncAtRef.current = Date.now();
    }
    if (res?.status === 'completed' && !completedReportedRef.current) {
      completedReportedRef.current = true;
      showToast('✓ Marcado como visto', 'info');
    }
  };

  const maybeRequestResumeSeek = (directVideoEl = null) => {
    const ctx = playerContextRef.current;
    if (ctx.isTrailer || watchPartyOnRef.current || !ctx.id) return;
    const key = `${ctx.type}-${ctx.id}-${ctx.currentSeason}-${ctx.currentEpisode}-${ctx.playerUrl}`;
    if (resumeRequestedForKeyRef.current === key) return;

    const saved = Storage.getPlaybackProgress(
      ctx.id,
      ctx.type,
      ctx.type === 'tv' ? ctx.currentSeason : null,
      ctx.type === 'tv' ? ctx.currentEpisode : null
    );

    if (!saved || Number(saved.currentTime || 0) < 120 || Number(saved.progressPct || 0) >= 90) {
      resumeRequestedForKeyRef.current = key;
      return;
    }

    resumeRequestedForKeyRef.current = key;
    if (directVideoEl) {
      const target = Math.max(0, Number(saved.currentTime) - 5);
      if (
        Number.isFinite(directVideoEl.duration) &&
        target > 10 &&
        target < directVideoEl.duration - 15 &&
        Math.abs(directVideoEl.currentTime - target) > 8
      ) {
        try {
          directVideoEl.currentTime = target;
          showToast(`⏩ Retomado em ${formatTime(target)}`, 'info');
        } catch {
          // Ignore seek error before load
        }
      }
      return;
    }

    window.postMessage(
      {
        source: 'FF_SYNC_APP',
        type: 'FF_RESUME_SEEK',
        currentTime: Number(saved.currentTime)
      },
      '*'
    );
  };

  const triggerAutoNextIfEligible = () => {
    const ctx = playerContextRef.current;
    if (
      ctx.type !== 'tv' ||
      ctx.isTrailer ||
      !ctx.nextEpisodeTarget ||
      autoNextDismissedRef.current ||
      ctx.autoNextCountdown !== null
    ) {
      return;
    }
    setAutoNextCountdown(5);
  };

  // Bridge <-> Extensão Chrome (Sempre ativo com Player aberto: Progresso, Pop-ups, Resolução, Auto-Next, Ajustes & Sync)
  useEffect(() => {
    if (isTrailer) return;

    const handleExtMessage = (event) => {
      if (event.source !== window || !event.data || event.data.source !== 'FF_SYNC_EXT') return;
      const msg = event.data;

      if (msg.type === 'FF_EXT_READY') {
        setExtReady(true);
        window.postMessage(
          {
            source: 'FF_SYNC_APP',
            type: 'FF_SET_PLAYER_OPEN',
            open: true,
            popupBlocker: popupBlockerOnRef.current
          },
          '*'
        );
        window.postMessage(
          { source: 'FF_SYNC_APP', type: 'FF_SET_POPUP_BLOCKER', enabled: popupBlockerOnRef.current },
          '*'
        );
        if (watchPartyOnRef.current) {
          window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_SYNC_ACTIVE', active: true }, '*');
        }
      } else if (msg.type === 'FF_IFRAME_VIDEO_FOUND') {
        setExtVideoConnected(true);
        window.postMessage(
          {
            source: 'FF_SYNC_APP',
            type: 'FF_APPLY_ENHANCEMENTS',
            ...enhancementsRef.current
          },
          '*'
        );
        maybeRequestResumeSeek(null);
      } else if (msg.type === 'FF_VIDEO_META') {
        const badge = formatResolutionBadge(msg.videoWidth, msg.videoHeight);
        if (badge) {
          setVideoMeta({ width: msg.videoWidth, height: msg.videoHeight, ...badge });
        }
        maybeRequestResumeSeek(null);
      } else if (msg.type === 'FF_VIDEO_PROGRESS') {
        handleProgressTick({
          currentTime: Number(msg.currentTime || 0),
          duration: Number(msg.duration || 0),
          reason: msg.reason || 'tick'
        });
      } else if (msg.type === 'FF_EPISODE_ENDING') {
        triggerAutoNextIfEligible();
      } else if (msg.type === 'FF_RESUMED') {
        showToast(`⏩ Retomado em ${formatTime(msg.resumedAt)}`, 'info');
      } else if (msg.type === 'FF_POPUP_BLOCKED') {
        setBlockedPopupsCount((c) => c + 1);
        if (!blockedToastShownRef.current) {
          blockedToastShownRef.current = true;
          showToast('🛡️ Pop-up bloqueado automaticamente!', 'info');
        }
      } else if (msg.type === 'FF_WEBAUDIO_UNSUPPORTED') {
        setEnhancements((prev) => ({ ...prev, boostPct: 100, nightMode: false }));
        showToast(
          'Este servidor bloqueia boost de áudio (CORS). Teste no ViewPlayer ou AutoEmbed.',
          'info'
        );
      } else if (msg.type === 'FF_PIP_ERROR') {
        showToast('Picture-in-Picture não disponível neste player.', 'info');
      } else if (msg.type === 'FF_DUCK_MEDIA') {
        const v = videoRef.current;
        if (v) {
          const rampVolume = (targetVol, durationMs = 240) => {
            if (directDuckRampRef.current) {
              clearInterval(directDuckRampRef.current);
              directDuckRampRef.current = null;
            }
            const clampedTarget = Math.max(0, Math.min(1, Number(targetVol)));
            const startVol = Math.max(0, Math.min(1, Number(v.volume ?? 1)));
            const steps = 10;
            const stepMs = Math.max(16, Math.round(durationMs / steps));
            let step = 0;
            directDuckRampRef.current = setInterval(() => {
              step += 1;
              const ratio = Math.min(1, step / steps);
              try {
                v.volume = Math.max(0, Math.min(1, startVol + (clampedTarget - startVol) * ratio));
              } catch {
                clearInterval(directDuckRampRef.current);
                directDuckRampRef.current = null;
                return;
              }
              if (step >= steps) {
                clearInterval(directDuckRampRef.current);
                directDuckRampRef.current = null;
              }
            }, stepMs);
          };

          if (msg.active) {
            if (preDuckDirectVolumeRef.current === null) {
              preDuckDirectVolumeRef.current = Math.max(0, Math.min(1, Number(v.volume ?? 1)));
            }
            const factor = Math.max(0.15, Math.min(0.7, Number(msg.factor || 0.35)));
            rampVolume(Math.max(0.05, preDuckDirectVolumeRef.current * factor), 240);
          } else if (preDuckDirectVolumeRef.current !== null) {
            const target = preDuckDirectVolumeRef.current;
            preDuckDirectVolumeRef.current = null;
            rampVolume(target, 420);
          }
        }
      } else if (msg.type === 'FF_AUTOPLAY_BLOCKED') {
        showToast('Clique 1 vez dentro do player para liberar o Play automático!', 'info');
      } else if (msg.type === 'FF_LOCAL_VIDEO_EVENT') {
        if (!watchPartyOnRef.current || !wpSessionIdRef.current) return;
        const nextSeq = Math.max(wpSeqRef.current, lastHandledSeqRef.current) + 1;
        wpSeqRef.current = nextSeq;
        publishWatchPartyPlayback({
          sessionId: wpSessionIdRef.current,
          paused: Boolean(msg.paused),
          currentTime: Number(msg.currentTime || 0),
          seq: nextSeq,
          forceSeek: msg.eventType === 'seeked'
        }).catch(() => {});
      } else if (msg.type === 'FF_STATE_REPLY') {
        if (!watchPartyOnRef.current || !wpSessionIdRef.current) return;
        const nextSeq = Math.max(wpSeqRef.current, lastHandledSeqRef.current) + 1;
        wpSeqRef.current = nextSeq;
        publishWatchPartyPlayback({
          sessionId: wpSessionIdRef.current,
          paused: Boolean(msg.paused),
          currentTime: Number(msg.currentTime || 0),
          seq: nextSeq,
          forceSeek: true
        })
          .then(() => showToast('Tempo sincronizado com seu amor!', 'info'))
          .catch(() => {});
      }
    };

    const handlePageHide = () => {
      const latest = latestProgressRef.current;
      if (latest.duration > 30 && latest.currentTime > 0) {
        handleProgressTick({
          currentTime: latest.currentTime,
          duration: latest.duration,
          reason: 'close'
        });
      }
      window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_PLAYER_OPEN', open: false }, '*');
    };

    hasClosedRef.current = false;
    window.addEventListener('message', handleExtMessage);
    window.addEventListener('pagehide', handlePageHide);
    window.postMessage(
      {
        source: 'FF_SYNC_APP',
        type: 'FF_SET_PLAYER_OPEN',
        open: true,
        popupBlocker: popupBlockerOnRef.current
      },
      '*'
    );
    window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_EXT_PING' }, '*');

    return () => {
      window.removeEventListener('message', handleExtMessage);
      window.removeEventListener('pagehide', handlePageHide);
      if (!hasClosedRef.current) {
        const latest = latestProgressRef.current;
        if (latest.duration > 30 && latest.currentTime > 0) {
          handleProgressTick({
            currentTime: latest.currentTime,
            duration: latest.duration,
            reason: 'close'
          });
        }
        window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_PLAYER_OPEN', open: false }, '*');
        window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_SYNC_ACTIVE', active: false }, '*');
      }
    };
  }, [isTrailer]);

  useEffect(() => {
    if (isTrailer) return;
    window.postMessage(
      {
        source: 'FF_SYNC_APP',
        type: 'FF_SET_PLAYER_OPEN',
        open: true,
        popupBlocker: popupBlockerOnRef.current
      },
      '*'
    );
    window.postMessage(
      { source: 'FF_SYNC_APP', type: 'FF_SET_SYNC_ACTIVE', active: Boolean(watchPartyOn) },
      '*'
    );
  }, [watchPartyOn, isTrailer, playerUrl]);

  // Resolve IMDb ID if missing (prevents iframe double-reload flicker on ViewPlayer/VidSrc/MultiEmbed/2Embed)
  useEffect(() => {
    if (imdbId || !id || type === 'channel' || isTrailer) {
      setImdbLoading(false);
      return;
    }

    let cancelled = false;
    setImdbLoading(true);
    const endpoint = type === 'movie' ? `/movie/${id}/external_ids` : `/tv/${id}/external_ids`;

    fetchTMDB(endpoint)
      .then((data) => {
        if (cancelled) return;
        if (data?.imdb_id) {
          setImdbId(data.imdb_id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setImdbLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, type, imdbId, isTrailer]);

  // 1. Save watched history ONCE per title open (fetching TMDB metadata if opened without itemData)
  useEffect(() => {
    if (isTrailer || !id) return;
    let cancelled = false;
    setFetchedItemData(null);

    const persistHistory = (data) => {
      if (!data || !data.poster_path || !(data.title || data.name)) return;
      Storage.saveToWatchedHistory({
        id,
        type,
        title: data.title || data.name,
        poster_path: data.poster_path,
        backdrop_path: data.backdrop_path || '',
        vote_average: data.vote_average ?? null,
        release_date: data.release_date || data.first_air_date || ''
      });
    };

    if (itemData && itemData.poster_path && (itemData.title || itemData.name)) {
      persistHistory(itemData);
    } else {
      fetchTMDB(`/${type === 'tv' ? 'tv' : 'movie'}/${id}`)
        .then((fetched) => {
          if (!cancelled && fetched) {
            setFetchedItemData(fetched);
            persistHistory(fetched);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [id, type, isTrailer]);

  // 2. Fallback: salva episódio assistido imediatamente apenas se não houver extensão nem stream direto (com extensão/direto salva em >= 90%)
  useEffect(() => {
    const hasDirect = Boolean(
      type === 'channel' ||
        (resolvedStreamUrl &&
          currentSeason === normalizedInitialSeason &&
          currentEpisode === normalizedInitialEpisode)
    );
    if (isTrailer || type !== 'tv' || !id || extReady || hasDirect) return;
    Storage.saveWatchedEpisode({
      id,
      type: 'tv',
      season: currentSeason,
      episode: currentEpisode
    });
  }, [id, type, currentSeason, currentEpisode, isTrailer, extReady, resolvedStreamUrl, normalizedInitialSeason, normalizedInitialEpisode]);

  // 3. Pure player URL resolution (never writes to Firestore on server switch or IMDb resolve)
  useEffect(() => {
    if (isTrailer) {
      setPlayerUrl(
        trailerKey
          ? `https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&controls=1&rel=0`
          : ''
      );
      return;
    }

    if (
      resolvedStreamUrl &&
      currentSeason === normalizedInitialSeason &&
      currentEpisode === normalizedInitialEpisode
    ) {
      setPlayerUrl(resolvedStreamUrl);
      return;
    }

    const serverConfig = PLAYER_APIS[server] || PLAYER_APIS.autoembed;

    // Wait briefly until IMDb ID finishes resolving for movie servers that require ttXXXX
    if (type === 'movie' && serverConfig.needsImdbForMovie && imdbLoading) {
      setPlayerUrl('');
      return;
    }

    const targetId = imdbId || id;
    if (type === 'movie') {
      setPlayerUrl(serverConfig.movie(id, targetId));
    } else if (type === 'tv') {
      setPlayerUrl(serverConfig.tv(id, currentSeason, currentEpisode, targetId, effectiveItemData));
    }
  }, [
    id,
    type,
    currentSeason,
    currentEpisode,
    server,
    isTrailer,
    trailerKey,
    effectiveItemData,
    resolvedStreamUrl,
    normalizedInitialSeason,
    normalizedInitialEpisode,
    imdbId,
    imdbLoading
  ]);

  // Load Seasons for TV Shows
  useEffect(() => {
    if (type !== 'tv' || isTrailer) return;

    const loadSeasons = async () => {
      let fullSeasons = effectiveItemData?.fullSeasonsData || effectiveItemData?.seasons;

      if (!fullSeasons) {
        try {
          const details = await fetchTMDB(`/tv/${id}`);
          if (details?.seasons) {
            fullSeasons = details.seasons;
          }
        } catch (e) {
          console.error('Erro ao carregar temporadas para o player:', e);
        }
      }

      if (fullSeasons) {
        const validSeasons = fullSeasons.filter(
          (s) => s.season_number > 0 && s.episode_count > 0
        );
        setSeasons(validSeasons);
      }
    };

    loadSeasons();
  }, [id, type, isTrailer, effectiveItemData]);

  // Load episodes of selected season in side drawer
  useEffect(() => {
    if (type !== 'tv' || !epListOpen) return;
    let cancelled = false;

    const loadEpisodes = async () => {
      setLoadingEpisodes(true);
      try {
        const data = await fetchTMDB(`/tv/${id}/season/${selectedEpListSeason}`);
        if (!cancelled && data?.episodes) {
          setEpListEpisodes(data.episodes);
        }
      } catch (e) {
        if (!cancelled) {
          console.error('Erro ao carregar episódios da temporada:', e);
        }
      } finally {
        if (!cancelled) {
          setLoadingEpisodes(false);
        }
      }
    };

    loadEpisodes();
    return () => {
      cancelled = true;
    };
  }, [id, type, selectedEpListSeason, epListOpen]);

  useEffect(() => {
    const isCustomVideo = Boolean(
      resolvedStreamUrl &&
        currentSeason === normalizedInitialSeason &&
        currentEpisode === normalizedInitialEpisode
    );
    if (!isCustomVideo || !videoRef.current || !playerUrl) return;

    const video = videoRef.current;
    video.src = playerUrl;
    video.load();
    video.play().catch((err) => console.log('Direct video autoplay blocked:', err));
  }, [playerUrl, currentSeason, currentEpisode, resolvedStreamUrl, normalizedInitialSeason, normalizedInitialEpisode]);

  const isDirectVideo = Boolean(
    type === 'channel' ||
      (resolvedStreamUrl &&
        currentSeason === normalizedInitialSeason &&
        currentEpisode === normalizedInitialEpisode)
  );

  // Recebe eventos remotos da Watch Party (Firestore -> Extensão / Player)
  useEffect(() => {
    if (!watchPartyOn || isTrailer) return;

    if (!watchPartySession || !watchPartySession.active) {
      if (wpConfirmedActiveRef.current) {
        wpConfirmedActiveRef.current = false;
        wpSessionIdRef.current = null;
        setWatchPartyOn(false);
        showToast('Modo Assistir Juntos encerrado.', 'info');
      }
      return;
    }

    wpConfirmedActiveRef.current = true;

    if (!wpSessionIdRef.current || watchPartySession.sessionId !== wpSessionIdRef.current) {
      if (
        String(watchPartySession.mediaId) === String(id) &&
        watchPartySession.mediaType === type
      ) {
        wpSessionIdRef.current = watchPartySession.sessionId;
      }
    }

    if (watchPartySession.updatedBy === myWpClientId) return;

    const incomingSeq = Number(watchPartySession.seq || 0);
    if (incomingSeq <= lastHandledSeqRef.current) return;
    lastHandledSeqRef.current = incomingSeq;
    wpSeqRef.current = Math.max(wpSeqRef.current, incomingSeq);

    if (watchPartySession.server && watchPartySession.server !== server) {
      setServer(watchPartySession.server);
    }

    if (
      type === 'tv' &&
      (Number(watchPartySession.season) !== currentSeason ||
        Number(watchPartySession.episode) !== currentEpisode)
    ) {
      const nextS = Number(watchPartySession.season) || 1;
      const nextE = Number(watchPartySession.episode) || 1;
      setCurrentSeason(nextS);
      setSelectedEpListSeason(nextS);
      setCurrentEpisode(nextE);
      showToast(`Episódio sincronizado: T${nextS} · E${String(nextE).padStart(2, '0')}`, 'info');
      return;
    }

    window.postMessage(
      {
        source: 'FF_SYNC_APP',
        type: 'FF_APPLY_REMOTE',
        paused: Boolean(watchPartySession.paused),
        currentTime: Number(watchPartySession.currentTime || 0),
        updatedAt: Number(watchPartySession.updatedAt || Date.now()),
        forceSeek: Boolean(watchPartySession.forceSeek)
      },
      '*'
    );

    if (isDirectVideo && videoRef.current) {
      const v = videoRef.current;
      localDirectSuppressUntilRef.current = Date.now() + 900;
      let target = Number(watchPartySession.currentTime || 0);
      if (!watchPartySession.paused && watchPartySession.updatedAt) {
        target += Math.max(0, Math.min(8, (Date.now() - watchPartySession.updatedAt) / 1000));
      }
      if (
        Number.isFinite(target) &&
        target >= 0 &&
        (watchPartySession.forceSeek || Math.abs(v.currentTime - target) > 1.6)
      ) {
        try {
          v.currentTime = target;
        } catch {
          // Ignore seek before load
        }
      }
      if (watchPartySession.paused) {
        if (!v.paused) v.pause();
      } else if (v.paused) {
        v.play().catch(() =>
          showToast('Clique 1 vez no vídeo para liberar o Play automático!', 'info')
        );
      }
    }

    const pausedChanged = lastRemotePausedRef.current !== Boolean(watchPartySession.paused);
    lastRemotePausedRef.current = Boolean(watchPartySession.paused);
    if (pausedChanged) {
      showToast(watchPartySession.paused ? '⏸️ Pausado pelo seu amor' : '▶️ Play pelo seu amor', 'info');
    } else if (watchPartySession.forceSeek) {
      showToast('⚡ Tempo sincronizado pelo seu amor', 'info');
    }
  }, [
    watchPartyOn,
    watchPartySession,
    isTrailer,
    id,
    type,
    server,
    currentSeason,
    currentEpisode,
    myWpClientId,
    isDirectVideo
  ]);

  const broadcastMediaChange = (nextSeason, nextEpisode, nextServer) => {
    if (!watchPartyOn || !wpSessionIdRef.current) return;
    const nextSeq = Math.max(wpSeqRef.current, lastHandledSeqRef.current) + 1;
    wpSeqRef.current = nextSeq;
    updateWatchPartyMedia({
      sessionId: wpSessionIdRef.current,
      season: nextSeason,
      episode: nextEpisode,
      server: nextServer,
      seq: nextSeq,
      hostName: activeProfileName
    }).catch(() => {});
  };

  const handleToggleWatchParty = async () => {
    if (watchPartyOn) {
      const sid = wpSessionIdRef.current;
      const wasHost = isWatchPartyHostRef.current;
      wpConfirmedActiveRef.current = false;
      wpSessionIdRef.current = null;
      isWatchPartyHostRef.current = false;
      setWatchPartyOn(false);
      setExtVideoConnected(false);
      if (wasHost && sid && watchPartySession?.active) {
        stopWatchParty(sid).catch(() => {});
      }
      showToast('Assistir Juntos desligado.', 'info');
      return;
    }

    const joinExisting =
      watchPartySession?.active &&
      String(watchPartySession.mediaId) === String(id) &&
      watchPartySession.mediaType === type;

    if (joinExisting) {
      wpSessionIdRef.current = watchPartySession.sessionId;
      wpSeqRef.current = Number(watchPartySession.seq || 1);
      lastHandledSeqRef.current = Number(watchPartySession.seq || 0);
      wpConfirmedActiveRef.current = true;
      isWatchPartyHostRef.current = watchPartySession.hostId === myWpClientId;
      setWatchPartyOn(true);
      showToast('❤️ Conectado na sessão do seu amor!', 'success');
      return;
    }

    const newSid = `wp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    wpSessionIdRef.current = newSid;
    wpSeqRef.current = 1;
    lastHandledSeqRef.current = 1;
    wpConfirmedActiveRef.current = false;
    isWatchPartyHostRef.current = true;
    setWatchPartyOn(true);

    try {
      await startOrUpdateWatchParty({
        sessionId: newSid,
        mediaId: id,
        mediaType: type,
        title: mediaTitle,
        posterPath: effectiveItemData?.poster_path || '',
        season: currentSeason,
        episode: currentEpisode,
        server,
        hostName: activeProfileName,
        resolvedStreamUrl: resolvedStreamUrl || null
      });
      if (!extReady && !isDirectVideo) {
        showToast(
          'Assistir Juntos ligado! Para sincronizar Play/Pause dentro do player, ative a extensão em chrome://extensions.',
          'info'
        );
      } else {
        showToast('❤️ Assistir Juntos ativado! Convite enviado.', 'success');
      }
    } catch {
      showToast('Erro ao iniciar Assistir Juntos.', 'error');
    }
  };

  const handleManualForceSync = () => {
    if (!watchPartyOn || !wpSessionIdRef.current) return;
    if (isDirectVideo && videoRef.current) {
      const nextSeq = Math.max(wpSeqRef.current, lastHandledSeqRef.current) + 1;
      wpSeqRef.current = nextSeq;
      publishWatchPartyPlayback({
        sessionId: wpSessionIdRef.current,
        paused: Boolean(videoRef.current.paused),
        currentTime: Number(videoRef.current.currentTime || 0),
        seq: nextSeq,
        forceSeek: true
      })
        .then(() => showToast('⚡ Tempo enviado para o seu amor!', 'info'))
        .catch(() => {});
      return;
    }

    if (!extReady) {
      showToast('Instale a extensão FudidoFlix Sync (pasta extension/) para sincronizar o player.', 'info');
      return;
    }
    window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_QUERY_STATE' }, '*');
  };

  const handleTogglePopupBlocker = () => {
    const next = !popupBlockerOn;
    setPopupBlockerOn(next);
    try {
      localStorage.setItem('fudidoFlixPopupBlocker', String(next));
    } catch {
      // Ignore storage error
    }
    window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_POPUP_BLOCKER', enabled: next }, '*');
    showToast(
      next ? '🛡️ Bloqueador de pop-ups ativado.' : 'Bloqueador de pop-ups pausado.',
      'info'
    );
  };

  const applyDirectEnhancements = (opts, requestPiP = false) => {
    const v = videoRef.current;
    if (!v) return;
    try {
      v.playbackRate = Math.max(0.5, Math.min(2.5, Number(opts.playbackRate || 1)));
    } catch {
      // Ignore
    }
    v.style.filter = opts.darkScene ? 'brightness(1.3) contrast(1.12)' : '';
    v.style.objectFit = opts.zoom219 ? 'cover' : '';

    const needsWebAudio = Number(opts.boostPct || 100) > 100 || Boolean(opts.nightMode);
    if (needsWebAudio || directAudioRef.current.videoEl === v) {
      if (directAudioRef.current.videoEl !== v) {
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const source = ctx.createMediaElementSource(v);
            const compressor = ctx.createDynamicsCompressor();
            const gain = ctx.createGain();
            source.connect(compressor);
            compressor.connect(gain);
            gain.connect(ctx.destination);
            directAudioRef.current = { ctx, source, compressor, gain, videoEl: v };
          }
        } catch {
          showToast('Boost de áudio indisponível para esta fonte.', 'info');
          setEnhancements((prev) => ({ ...prev, boostPct: 100, nightMode: false }));
          return;
        }
      }
      const { ctx, compressor, gain } = directAudioRef.current;
      if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
      if (compressor) {
        if (opts.nightMode) {
          compressor.threshold.value = -28;
          compressor.knee.value = 24;
          compressor.ratio.value = 10;
          compressor.attack.value = 0.005;
          compressor.release.value = 0.25;
        } else {
          compressor.threshold.value = 0;
          compressor.knee.value = 0;
          compressor.ratio.value = 1;
        }
      }
      if (gain) {
        gain.gain.value = Math.max(1, Math.min(2, Number(opts.boostPct || 100) / 100));
      }
    }

    if (requestPiP) {
      if (document.pictureInPictureElement) {
        document.exitPictureInPicture().catch(() => showToast('PiP indisponível.', 'info'));
      } else if (v.requestPictureInPicture) {
        v.requestPictureInPicture().catch(() => showToast('PiP indisponível.', 'info'));
      }
    }
  };

  useEffect(() => {
    if (isTrailer) return;
    window.postMessage(
      {
        source: 'FF_SYNC_APP',
        type: 'FF_APPLY_ENHANCEMENTS',
        ...enhancements
      },
      '*'
    );
    if (isDirectVideo) {
      applyDirectEnhancements(enhancements, false);
    }
  }, [enhancements, isTrailer, isDirectVideo]);

  useEffect(() => {
    return () => {
      if (directDuckRampRef.current) {
        clearInterval(directDuckRampRef.current);
        directDuckRampRef.current = null;
      }
      if (directAudioRef.current.ctx) {
        directAudioRef.current.ctx.close().catch(() => {});
        directAudioRef.current = { ctx: null, source: null, compressor: null, gain: null, videoEl: null };
      }
      if (videoRef.current && preDuckDirectVolumeRef.current !== null) {
        videoRef.current.volume = preDuckDirectVolumeRef.current;
        preDuckDirectVolumeRef.current = null;
      }
    };
  }, []);

  const handleTriggerPiP = () => {
    if (isDirectVideo) {
      applyDirectEnhancements(enhancements, true);
      return;
    }
    if (!extReady) {
      showToast('Instale a extensão FudidoFlix Plus para usar o PiP neste servidor.', 'info');
      return;
    }
    window.postMessage(
      {
        source: 'FF_SYNC_APP',
        type: 'FF_APPLY_ENHANCEMENTS',
        ...enhancements,
        requestPiP: true
      },
      '*'
    );
  };

  const resolveTvSwitchServer = () => {
    if (type === 'tv' && server === 'viewplayer') {
      setServer('autoembed');
      showToast('Servidor alternado para AutoEmbed HD para carregar o episódio.', 'info');
      return 'autoembed';
    }
    return server;
  };

  const handleNextEpisode = () => {
    setAutoNextCountdown(null);
    const currentSeasonData = seasons.find((s) => s.season_number === currentSeason);
    const maxEpisodes = currentSeasonData ? currentSeasonData.episode_count : 99;
    const nextServer = resolveTvSwitchServer();

    if (currentEpisode < maxEpisodes) {
      const nextEp = currentEpisode + 1;
      setCurrentEpisode(nextEp);
      broadcastMediaChange(currentSeason, nextEp, nextServer);
    } else {
      const curIdx = seasons.findIndex((s) => s.season_number === currentSeason);
      if (curIdx !== -1 && curIdx + 1 < seasons.length) {
        const nextSeason = seasons[curIdx + 1].season_number;
        setCurrentSeason(nextSeason);
        setSelectedEpListSeason(nextSeason);
        setCurrentEpisode(1);
        broadcastMediaChange(nextSeason, 1, nextServer);
      } else {
        showToast('Você chegou ao último episódio da série!', 'info');
      }
    }
  };
  handleNextEpisodeRef.current = handleNextEpisode;

  useEffect(() => {
    if (autoNextCountdown === null) return;
    if (autoNextCountdown <= 0) {
      setAutoNextCountdown(null);
      handleNextEpisodeRef.current?.();
      return;
    }
    const timer = setTimeout(() => {
      setAutoNextCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [autoNextCountdown]);

  const handleClose = () => {
    if (!hasClosedRef.current) {
      hasClosedRef.current = true;
      const latest = latestProgressRef.current;
      if (latest.duration > 30 && latest.currentTime > 0) {
        handleProgressTick({
          currentTime: latest.currentTime,
          duration: latest.duration,
          reason: 'close'
        });
      }
      if (watchPartyOn && wpSessionIdRef.current && watchPartySession?.active && isWatchPartyHostRef.current) {
        stopWatchParty(wpSessionIdRef.current).catch(() => {});
      }
      window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_PLAYER_OPEN', open: false }, '*');
      window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_SYNC_ACTIVE', active: false }, '*');
    }
    onClose();
    if (onPlayerClose) {
      onPlayerClose();
    }
  };

  const escapeStateRef = useRef({});
  escapeStateRef.current = { enhancementsOpen, epListOpen, serverMenuOpen, handleClose };

  useEffect(() => {
    const origBody = document.body.style.overflow;
    const origHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        const cur = escapeStateRef.current;
        if (cur.enhancementsOpen) {
          setEnhancementsOpen(false);
        } else if (cur.epListOpen) {
          setEpListOpen(false);
        } else if (cur.serverMenuOpen) {
          setServerMenuOpen(false);
        } else {
          cur.handleClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = origBody;
      document.documentElement.style.overflow = origHtml;
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  const serverOptions = [
    {
      value: 'viewplayer',
      label: 'ViewPlayer (PT-BR)',
      sublabel: 'Dublado / Legendado em Português',
      icon: <Server className="w-3.5 h-3.5 text-[#E50914]" />
    },
    {
      value: 'autoembed',
      label: 'AutoEmbed HD',
      sublabel: 'Multi-áudio / Estável para Séries',
      icon: <Server className="w-3.5 h-3.5 text-sky-400" />
    },
    {
      value: 'vidlink',
      label: 'VidLink Pro',
      sublabel: 'Player rápido / Legendas CC',
      icon: <Server className="w-3.5 h-3.5 text-amber-400" />
    },
    {
      value: 'vidsrc',
      label: 'VidSrc HD',
      sublabel: 'Áudio Original / Legendas (CC)',
      icon: <Server className="w-3.5 h-3.5 text-emerald-400" />
    },
    {
      value: 'multiembed',
      label: 'MultiEmbed',
      sublabel: 'Múltiplas fontes alternativas',
      icon: <Server className="w-3.5 h-3.5 text-purple-400" />
    },
    {
      value: 'twoembed',
      label: '2Embed HD',
      sublabel: 'Servidor reserva internacional',
      icon: <Server className="w-3.5 h-3.5 text-zinc-400" />
    }
  ];

  const seasonOptions = seasons.map((s) => ({
    value: s.season_number,
    label: `Temporada ${s.season_number} (${s.episode_count} ep.)`
  }));

  const hasModifiedEnhancements =
    enhancements.boostPct !== 100 ||
    enhancements.nightMode ||
    enhancements.darkScene ||
    enhancements.playbackRate !== 1 ||
    enhancements.zoom219;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mediaTitle}
      className="fixed inset-0 z-[120] bg-black flex flex-col select-none overflow-hidden animate-fade-in"
    >
      {/* Backdrop outside transformed HUD for Adjustments & Episode drawer */}
      {(enhancementsOpen || epListOpen) && (
        <div
          className="fixed inset-0 z-35"
          onClick={() => {
            setEnhancementsOpen(false);
            setEpListOpen(false);
          }}
        />
      )}

      {/* Top hover/touch strip to wake up HUD when hidden */}
      <div
        onMouseEnter={revealHud}
        onMouseMove={revealHud}
        onTouchStart={revealHud}
        className="absolute top-0 left-0 right-0 h-14 z-30 pointer-events-auto"
      />

      {/* Touch helper pill to restore controls when HUD is hidden on mobile */}
      {!hudVisible && !serverMenuOpen && !epListOpen && !enhancementsOpen && (
        <button
          type="button"
          onClick={revealHud}
          className="sm:hidden absolute top-3 left-3 z-35 px-2.5 py-1.5 rounded-full bg-black/65 border border-white/20 text-white text-[11px] font-semibold backdrop-blur-md"
          aria-label="Mostrar controles"
        >
          Controles
        </button>
      )}

      {/* Netflix Auto-Hiding Top HUD */}
      <div
        onMouseEnter={revealHud}
        className={`absolute top-0 left-0 right-0 z-40 px-4 sm:px-8 pt-4 pb-10 bg-gradient-to-b from-black/90 via-black/45 to-transparent flex items-center justify-between gap-4 transition-all duration-300 ${
          hudVisible || serverMenuOpen || epListOpen || enhancementsOpen
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
      >
        {/* Left: Back button + Title + Episode pill + Resolution Badge */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleClose}
            className="w-10 h-10 rounded-full bg-black/75 hover:bg-white/20 text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Voltar"
            title="Voltar ao catálogo"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="min-w-0 flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-white truncate drop-shadow">
              {mediaTitle}
            </h3>
            {type === 'tv' && !isTrailer && (
              <span className="shrink-0 text-[11px] font-bold bg-white/15 border border-white/20 text-zinc-100 px-2 py-0.5 rounded-[3px]">
                T{currentSeason} · E{String(currentEpisode).padStart(2, '0')}
              </span>
            )}
            {videoMeta && !isTrailer && (
              <span
                className={`shrink-0 text-[10px] font-extrabold tracking-wide px-1.5 py-0.5 rounded-[3px] border ${videoMeta.badgeClass}`}
                title={`${videoMeta.width}×${videoMeta.height}`}
              >
                {videoMeta.label}
              </span>
            )}
          </div>
        </div>

        {/* Right: Pop-up Shield + Player Adjustments + Watch Party + Server Selector + TV Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
          {!isTrailer && (
            <>
              {!isDirectVideo && (
                <button
                  type="button"
                  onClick={handleTogglePopupBlocker}
                  className={`relative h-9 sm:h-10 px-2.5 sm:px-3 rounded-[4px] border flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    popupBlockerOn
                      ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
                      : 'bg-black/80 hover:bg-black text-zinc-400 border-white/20'
                  }`}
                  title={
                    popupBlockerOn
                      ? 'Bloqueador cirúrgico de pop-ups ativo (via extensão)'
                      : 'Bloqueador de pop-ups desativado'
                  }
                >
                  {popupBlockerOn ? (
                    <Shield className="w-4 h-4 shrink-0" />
                  ) : (
                    <ShieldOff className="w-4 h-4 shrink-0" />
                  )}
                  <span className="hidden xl:inline">Pop-ups</span>
                  {blockedPopupsCount > 0 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500 text-black leading-tight">
                      {blockedPopupsCount}
                    </span>
                  )}
                </button>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setEnhancementsOpen((o) => !o);
                    setServerMenuOpen(false);
                  }}
                  className={`h-9 sm:h-10 px-2.5 sm:px-3 rounded-[4px] border flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    enhancementsOpen || hasModifiedEnhancements
                      ? 'bg-white text-black border-white'
                      : 'bg-black/80 hover:bg-black text-white border-white/25'
                  }`}
                  title="Ajustes do player (Volume Boost, Modo Madrugada, Cena Escura, Velocidade, Zoom, PiP)"
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" />
                  <span className="hidden lg:inline">Ajustes</span>
                  {hasModifiedEnhancements && !enhancementsOpen && (
                    <span className="w-2 h-2 rounded-full bg-[#E50914]" />
                  )}
                </button>

                {enhancementsOpen && (
                  <div className="fixed sm:absolute right-2 left-2 sm:left-auto sm:right-0 top-16 sm:top-full sm:mt-2 sm:w-80 max-w-sm mx-auto sm:mx-0 max-h-[75vh] overflow-y-auto bg-[#141417]/95 backdrop-blur-md border border-white/15 rounded-lg shadow-[0_20px_50px_rgba(0,0,0,0.95)] p-4 z-50 text-white space-y-4">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                        <span className="text-sm font-bold flex items-center gap-2">
                          <SlidersHorizontal className="w-4 h-4 text-[#E50914]" />
                          Ajustes do Player
                        </span>
                        {hasModifiedEnhancements && (
                          <button
                            type="button"
                            onClick={() => setEnhancements(DEFAULT_ENHANCEMENTS)}
                            className="text-[11px] font-semibold text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Resetar
                          </button>
                        )}
                      </div>

                      {/* Volume Boost 100% - 200% */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
                            <Volume2 className="w-3.5 h-3.5 text-[#E50914]" />
                            Volume Boost
                          </span>
                          <span className="font-bold text-white tabular-nums">
                            {enhancements.boostPct}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={100}
                          max={200}
                          step={10}
                          value={enhancements.boostPct}
                          onChange={(e) =>
                            setEnhancements((prev) => ({
                              ...prev,
                              boostPct: Number(e.target.value)
                            }))
                          }
                          className="w-full accent-[#E50914] cursor-pointer"
                        />
                      </div>

                      {/* Toggles: Modo Madrugada, Cena Escura, Zoom 21:9 */}
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() =>
                            setEnhancements((prev) => ({ ...prev, nightMode: !prev.nightMode }))
                          }
                          className={`w-full px-3 py-2 rounded-[4px] border flex items-center justify-between text-xs transition-colors cursor-pointer ${
                            enhancements.nightMode
                              ? 'bg-[#E50914]/15 border-[#E50914]/50 text-white'
                              : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          <span className="flex items-center gap-2 font-semibold">
                            <Moon className="w-3.5 h-3.5 text-sky-400" />
                            Modo Madrugada
                          </span>
                          <span className="text-[10px] font-bold uppercase">
                            {enhancements.nightMode ? 'ON' : 'OFF'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setEnhancements((prev) => ({ ...prev, darkScene: !prev.darkScene }))
                          }
                          className={`w-full px-3 py-2 rounded-[4px] border flex items-center justify-between text-xs transition-colors cursor-pointer ${
                            enhancements.darkScene
                              ? 'bg-[#E50914]/15 border-[#E50914]/50 text-white'
                              : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          <span className="flex items-center gap-2 font-semibold">
                            <Sun className="w-3.5 h-3.5 text-amber-400" />
                            Modo Cena Escura
                          </span>
                          <span className="text-[10px] font-bold uppercase">
                            {enhancements.darkScene ? 'ON' : 'OFF'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setEnhancements((prev) => ({ ...prev, zoom219: !prev.zoom219 }))
                          }
                          className={`w-full px-3 py-2 rounded-[4px] border flex items-center justify-between text-xs transition-colors cursor-pointer ${
                            enhancements.zoom219
                              ? 'bg-[#E50914]/15 border-[#E50914]/50 text-white'
                              : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                          }`}
                        >
                          <span className="flex items-center gap-2 font-semibold">
                            <Maximize2 className="w-3.5 h-3.5 text-emerald-400" />
                            Zoom 21:9 (Sem bordas)
                          </span>
                          <span className="text-[10px] font-bold uppercase">
                            {enhancements.zoom219 ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      </div>

                      {/* Velocidade */}
                      <div className="space-y-1.5">
                        <span className="text-xs font-semibold text-zinc-200 block">
                          Velocidade
                        </span>
                        <div className="grid grid-cols-5 gap-1">
                          {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() =>
                                setEnhancements((prev) => ({ ...prev, playbackRate: rate }))
                              }
                              className={`py-1.5 rounded-[4px] text-[11px] font-bold border transition-colors cursor-pointer ${
                                enhancements.playbackRate === rate
                                  ? 'bg-[#E50914] border-[#E50914] text-white'
                                  : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                              }`}
                            >
                              {rate}x
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* PiP */}
                      <button
                        type="button"
                        onClick={handleTriggerPiP}
                        className="w-full py-2 px-3 rounded-[4px] bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <PictureInPicture2 className="w-4 h-4" />
                        Picture-in-Picture (Janela Flutuante)
                      </button>

                      {!extReady && !isDirectVideo && (
                        <p className="text-[11px] text-amber-300/90 leading-snug border-t border-white/10 pt-2">
                          Ative a extensão FudidoFlix Plus para controlar players externos.
                        </p>
                      )}
                    </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleToggleWatchParty}
                className={`h-9 sm:h-10 px-3 rounded-[4px] border flex items-center gap-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  watchPartyOn
                    ? 'bg-[#E50914] hover:bg-[#c11119] text-white border-[#E50914] shadow-lg'
                    : 'bg-black/80 hover:bg-black text-white border-white/25'
                }`}
                title={
                  watchPartyOn
                    ? extVideoConnected
                      ? 'Player conectado via extensão'
                      : extReady
                      ? 'Extensão ativa — dê Play no vídeo para conectar'
                      : 'Assistir Juntos ativo (sem extensão detectada)'
                    : 'Convidar meu amor e sincronizar Play/Pause'
                }
              >
                <Heart className={`w-4 h-4 ${watchPartyOn ? 'fill-white' : ''}`} />
                <span className="hidden sm:inline">
                  {watchPartyOn ? 'Juntos' : 'Assistir Juntos'}
                </span>
                {watchPartyOn && (
                  <span
                    className={`w-2 h-2 rounded-full ${
                      extVideoConnected || isDirectVideo
                        ? 'bg-[#46d369]'
                        : extReady
                        ? 'bg-amber-300 animate-pulse'
                        : 'bg-white/60'
                    }`}
                  />
                )}
              </button>

              {watchPartyOn && (
                <button
                  type="button"
                  onClick={handleManualForceSync}
                  className="h-9 sm:h-10 px-2.5 rounded-[4px] bg-black/80 hover:bg-black text-amber-300 border border-white/25 flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer"
                  title="Sincronizar o mesmo segundo para os dois"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Sincronizar</span>
                </button>
              )}

              <NetflixDropdown
                value={server}
                options={serverOptions}
                onChange={(val) => {
                  setServer(val);
                  broadcastMediaChange(currentSeason, currentEpisode, val);
                }}
                onOpenChange={setServerMenuOpen}
                align="right"
                menuClassName="w-64"
                footerHint="Dica: para alternar áudio dublado/original ou ativar legendas, use ⚙️ ou CC dentro do player."
              />
            </>
          )}

          {type === 'tv' && !isTrailer && (
            <>
              <button
                type="button"
                onClick={() => setEpListOpen(!epListOpen)}
                className={`h-9 sm:h-10 px-3 rounded-[4px] border flex items-center gap-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  epListOpen
                    ? 'bg-white text-black border-white'
                    : 'bg-black/80 hover:bg-black text-white border-white/25'
                }`}
                aria-label="Lista de episódios"
              >
                <ListVideo className="w-4 h-4" />
                <span className="hidden md:inline">Episódios</span>
              </button>

              <button
                type="button"
                onClick={handleNextEpisode}
                className="h-9 sm:h-10 px-3 rounded-[4px] bg-black/80 hover:bg-black text-white border border-white/25 flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                aria-label="Próximo episódio"
                title="Próximo episódio"
              >
                <SkipForward className="w-4 h-4" />
                <span className="hidden lg:inline">Próximo</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Player Screen (NO restrictive sandbox on iframe!) */}
      <div className="w-full h-full flex-grow relative bg-black flex items-center justify-center">
        {isDirectVideo ? (
          <video
            ref={videoRef}
            className="w-full h-full object-contain"
            controls
            autoPlay
            muted={type === 'channel'}
            playsInline
            onLoadedMetadata={() => {
              const v = videoRef.current;
              if (!v) return;
              const badge = formatResolutionBadge(v.videoWidth, v.videoHeight);
              if (badge) setVideoMeta({ width: v.videoWidth, height: v.videoHeight, ...badge });
              maybeRequestResumeSeek(v);
              applyDirectEnhancements(enhancements, false);
            }}
            onTimeUpdate={() => {
              const v = videoRef.current;
              if (!v || !Number.isFinite(v.duration) || v.duration <= 30) return;
              if (v.duration > 60 && v.duration - v.currentTime <= 30 && v.currentTime > 30) {
                triggerAutoNextIfEligible();
              }
              const now = Date.now();
              if (now - directLastProgressEmitRef.current >= 15000) {
                directLastProgressEmitRef.current = now;
                handleProgressTick({
                  currentTime: v.currentTime,
                  duration: v.duration,
                  reason: 'tick'
                });
              }
            }}
            onEnded={() => {
              const v = videoRef.current;
              if (v && Number.isFinite(v.duration) && v.duration > 30) {
                handleProgressTick({
                  currentTime: v.duration,
                  duration: v.duration,
                  reason: 'ended'
                });
              }
              triggerAutoNextIfEligible();
            }}
            onPlay={() => {
              if (!watchPartyOn || !wpSessionIdRef.current || Date.now() < localDirectSuppressUntilRef.current) return;
              const nextSeq = Math.max(wpSeqRef.current, lastHandledSeqRef.current) + 1;
              wpSeqRef.current = nextSeq;
              publishWatchPartyPlayback({
                sessionId: wpSessionIdRef.current,
                paused: false,
                currentTime: videoRef.current?.currentTime || 0,
                seq: nextSeq,
                forceSeek: false
              }).catch(() => {});
            }}
            onPause={() => {
              const v = videoRef.current;
              if (v && !v.ended && !v.seeking && Number.isFinite(v.duration) && v.duration > 30) {
                handleProgressTick({
                  currentTime: v.currentTime,
                  duration: v.duration,
                  reason: 'pause'
                });
              }
              if (!watchPartyOn || !wpSessionIdRef.current || Date.now() < localDirectSuppressUntilRef.current) return;
              const nextSeq = Math.max(wpSeqRef.current, lastHandledSeqRef.current) + 1;
              wpSeqRef.current = nextSeq;
              publishWatchPartyPlayback({
                sessionId: wpSessionIdRef.current,
                paused: true,
                currentTime: videoRef.current?.currentTime || 0,
                seq: nextSeq,
                forceSeek: false
              }).catch(() => {});
            }}
            onSeeked={() => {
              if (!watchPartyOn || !wpSessionIdRef.current || Date.now() < localDirectSuppressUntilRef.current) return;
              const nextSeq = Math.max(wpSeqRef.current, lastHandledSeqRef.current) + 1;
              wpSeqRef.current = nextSeq;
              publishWatchPartyPlayback({
                sessionId: wpSessionIdRef.current,
                paused: Boolean(videoRef.current?.paused),
                currentTime: videoRef.current?.currentTime || 0,
                seq: nextSeq,
                forceSeek: true
              }).catch(() => {});
            }}
          />
        ) : playerUrl ? (
          <iframe
            key={playerUrl}
            src={playerUrl}
            title="Player de Vídeo"
            width="100%"
            height="100%"
            frameBorder="0"
            scrolling="no"
            allow="autoplay *; encrypted-media *; fullscreen *; picture-in-picture *;"
            className="w-full h-full"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="w-9 h-9 text-[#E50914] animate-spin" />
            <span className="text-xs font-medium tracking-wider uppercase">
              Conectando ao servidor...
            </span>
          </div>
        )}

        {/* Netflix Auto-Next Episode Card */}
        {autoNextCountdown !== null && nextEpisodeTarget && type === 'tv' && !isTrailer && (
          <div className="absolute bottom-6 right-5 sm:bottom-10 sm:right-8 z-50 w-72 sm:w-80 bg-[#141417]/95 backdrop-blur-md border border-white/15 rounded-lg shadow-[0_20px_50px_rgba(0,0,0,0.95)] p-4 text-white animate-fade-in">
            <div className="flex items-center justify-between text-xs text-zinc-400 font-semibold mb-1">
              <span>Próximo episódio</span>
              <span className="text-[#E50914] font-extrabold tabular-nums">
                em {autoNextCountdown}s
              </span>
            </div>
            <p className="text-sm font-bold text-white mb-3">
              Temporada {nextEpisodeTarget.season} · Episódio{' '}
              {String(nextEpisodeTarget.episode).padStart(2, '0')}
            </p>
            <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden mb-3">
              <div
                className="h-full bg-[#E50914] transition-all duration-1000 ease-linear"
                style={{ width: `${Math.max(0, ((5 - autoNextCountdown) / 5) * 100)}%` }}
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleNextEpisode}
                className="flex-1 py-2 px-3 rounded-[4px] bg-white hover:bg-white/90 text-black font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-black" />
                Assistir agora
              </button>
              <button
                type="button"
                onClick={() => {
                  autoNextDismissedRef.current = true;
                  setAutoNextCountdown(null);
                }}
                className="py-2 px-3 rounded-[4px] bg-white/10 hover:bg-white/20 text-zinc-200 font-semibold text-xs border border-white/15 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Slide-out TV Episodes Guide Drawer */}
      {type === 'tv' && !isTrailer && (
        <div
          aria-hidden={!epListOpen}
          className={`player-episode-panel shadow-2xl ${
            epListOpen ? 'visible pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div className="flex justify-between items-center px-5 py-4 border-b border-white/10">
            <h4 className="text-lg font-bold text-white">Episódios</h4>
            <button
              type="button"
              onClick={() => setEpListOpen(false)}
              className="p-1.5 text-zinc-400 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Fechar guia"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 border-b border-white/10 bg-black/30">
            <NetflixDropdown
              value={selectedEpListSeason}
              options={seasonOptions}
              onChange={(val) => setSelectedEpListSeason(Number(val))}
              className="w-full"
              menuClassName="w-full"
            />
          </div>

          <ul className="flex-grow overflow-y-auto divide-y divide-white/10 scrollbar-none">
            {loadingEpisodes ? (
              <li className="flex items-center justify-center p-12 text-zinc-400 font-medium text-sm">
                <Loader2 className="w-5 h-5 text-[#E50914] animate-spin mr-2" />
                Buscando episódios...
              </li>
            ) : (
              epListEpisodes.map((ep) => {
                const isActive =
                  currentSeason === selectedEpListSeason && currentEpisode === ep.episode_number;
                const isWatched = Storage.isEpisodeWatched(
                  id,
                  'tv',
                  selectedEpListSeason,
                  ep.episode_number
                );
                const fallbackImg = 'https://placehold.co/160x90/181818/555?text=EP';
                const epImg = ep.still_path ? `${IMG_POSTER_URL}${ep.still_path}` : fallbackImg;

                return (
                  <li
                    key={ep.id}
                    onClick={() => {
                      const nextServer = resolveTvSwitchServer();
                      setCurrentSeason(selectedEpListSeason);
                      setCurrentEpisode(ep.episode_number);
                      broadcastMediaChange(selectedEpListSeason, ep.episode_number, nextServer);
                    }}
                    className={`p-4 flex gap-3 hover:bg-white/5 cursor-pointer transition-colors ${
                      isActive ? 'bg-white/10 border-l-[3px] border-[#E50914] pl-3.5' : ''
                    }`}
                  >
                    <span className="text-zinc-400 font-bold text-sm w-5 text-center mt-1 shrink-0">
                      {ep.episode_number}
                    </span>

                    <div className="relative shrink-0 w-24 aspect-video rounded-[4px] overflow-hidden bg-zinc-900 border border-white/10">
                      <img
                        src={epImg}
                        alt={ep.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.target.src = fallbackImg;
                        }}
                      />
                      {isWatched && !isActive && (
                        <div className="absolute bottom-1 right-1 bg-black/80 rounded-full p-0.5 border border-white/15">
                          <Eye className="w-3 h-3 text-[#E50914]" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5 mb-0.5">
                        <h5 className="text-white text-xs sm:text-sm font-semibold truncate">
                          {ep.name}
                        </h5>
                        {isActive && (
                          <span className="shrink-0 text-[9px] font-bold uppercase bg-[#E50914] text-white px-1.5 py-0.5 rounded-[2px]">
                            No ar
                          </span>
                        )}
                      </div>
                      <p className="text-zinc-400 text-xs line-clamp-2 leading-relaxed">
                        {ep.overview || 'Sem descrição.'}
                      </p>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

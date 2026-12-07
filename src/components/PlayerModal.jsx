import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, X, ListVideo, SkipForward, Loader2, Eye, Server, Heart, Zap } from 'lucide-react';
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
  const hudTimerRef = useRef(null);
  const videoRef = useRef(null);

  // Watch Party ("Assistir Juntos") + Extensão Chrome Bridge
  const myWpClientId = getWatchPartyClientId();
  const [watchPartyOn, setWatchPartyOn] = useState(Boolean(initialWatchParty && !isTrailer));
  const [extReady, setExtReady] = useState(() =>
    Boolean(typeof document !== 'undefined' && document.documentElement.dataset.fudidoFlixSyncExt)
  );
  const [extVideoConnected, setExtVideoConnected] = useState(false);
  const watchPartyOnRef = useRef(watchPartyOn);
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
    if (!serverMenuOpen && !epListOpen) {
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
  }, [serverMenuOpen, epListOpen, playerUrl]);

  useEffect(() => {
    setExtVideoConnected(false);
  }, [playerUrl]);

  // Bridge <-> Extensão Chrome (Assistir Juntos)
  useEffect(() => {
    if (isTrailer) return;

    const handleExtMessage = (event) => {
      if (event.source !== window || !event.data || event.data.source !== 'FF_SYNC_EXT') return;
      const msg = event.data;

      if (msg.type === 'FF_EXT_READY') {
        setExtReady(true);
        if (watchPartyOnRef.current) {
          window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_SYNC_ACTIVE', active: true }, '*');
        }
      } else if (msg.type === 'FF_IFRAME_VIDEO_FOUND') {
        setExtVideoConnected(true);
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

    window.addEventListener('message', handleExtMessage);
    window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_EXT_PING' }, '*');

    return () => {
      window.removeEventListener('message', handleExtMessage);
      window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_SYNC_ACTIVE', active: false }, '*');
    };
  }, [isTrailer]);

  useEffect(() => {
    if (isTrailer) return;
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

  // 2. Save watched TV episode ONLY for series
  useEffect(() => {
    if (isTrailer || type !== 'tv' || !id) return;
    Storage.saveWatchedEpisode({
      id,
      type: 'tv',
      season: currentSeason,
      episode: currentEpisode
    });
  }, [id, type, currentSeason, currentEpisode, isTrailer]);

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

    const loadEpisodes = async () => {
      setLoadingEpisodes(true);
      try {
        const data = await fetchTMDB(`/tv/${id}/season/${selectedEpListSeason}`);
        if (data?.episodes) {
          setEpListEpisodes(data.episodes);
        }
      } catch (e) {
        console.error('Erro ao carregar episódios da temporada:', e);
      } finally {
        setLoadingEpisodes(false);
      }
    };

    loadEpisodes();
  }, [id, type, selectedEpListSeason, epListOpen]);

  useEffect(() => {
    const isCustomVideo = Boolean(
      resolvedStreamUrl &&
        currentSeason === (initialSeason || 1) &&
        currentEpisode === (initialEpisode || 1)
    );
    if (!isCustomVideo || !videoRef.current || !playerUrl) return;

    const video = videoRef.current;
    video.src = playerUrl;
    video.load();
    video.play().catch((err) => console.log('Direct video autoplay blocked:', err));
  }, [playerUrl, currentSeason, currentEpisode, resolvedStreamUrl, initialSeason, initialEpisode]);

  const isDirectVideo = Boolean(
    type === 'channel' ||
      (resolvedStreamUrl &&
        currentSeason === (initialSeason || 1) &&
        currentEpisode === (initialEpisode || 1))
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
      wpConfirmedActiveRef.current = false;
      wpSessionIdRef.current = null;
      setWatchPartyOn(false);
      setExtVideoConnected(false);
      if (sid && watchPartySession?.active) {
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
      setWatchPartyOn(true);
      showToast('❤️ Conectado na sessão do seu amor!', 'success');
      return;
    }

    const newSid = `wp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    wpSessionIdRef.current = newSid;
    wpSeqRef.current = 1;
    lastHandledSeqRef.current = 1;
    wpConfirmedActiveRef.current = false;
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

  const handleNextEpisode = () => {
    const currentSeasonData = seasons.find((s) => s.season_number === currentSeason);
    const maxEpisodes = currentSeasonData ? currentSeasonData.episode_count : 99;

    if (currentEpisode < maxEpisodes) {
      const nextEp = currentEpisode + 1;
      setCurrentEpisode(nextEp);
      broadcastMediaChange(currentSeason, nextEp, server);
    } else {
      const nextSeasonIdx = seasons.findIndex((s) => s.season_number === currentSeason) + 1;
      if (nextSeasonIdx < seasons.length) {
        const nextSeason = seasons[nextSeasonIdx].season_number;
        setCurrentSeason(nextSeason);
        setSelectedEpListSeason(nextSeason);
        setCurrentEpisode(1);
        broadcastMediaChange(nextSeason, 1, server);
      } else {
        showToast('Você chegou ao último episódio da série!', 'info');
      }
    }
  };

  const handleClose = () => {
    if (watchPartyOn && wpSessionIdRef.current && watchPartySession?.active) {
      stopWatchParty(wpSessionIdRef.current).catch(() => {});
    }
    window.postMessage({ source: 'FF_SYNC_APP', type: 'FF_SET_SYNC_ACTIVE', active: false }, '*');
    onClose();
    if (onPlayerClose) {
      onPlayerClose();
    }
  };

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

  const mediaTitle =
    effectiveItemData?.title || effectiveItemData?.name || (isTrailer ? 'Trailer' : 'Reproduzindo');

  return (
    <div className="fixed inset-0 z-[120] bg-black flex flex-col select-none overflow-hidden animate-fade-in">
      {/* Top hover strip to wake up HUD when hidden */}
      <div
        onMouseEnter={revealHud}
        onMouseMove={revealHud}
        className="absolute top-0 left-0 right-0 h-14 z-30 pointer-events-auto"
      />

      {/* Netflix Auto-Hiding Top HUD */}
      <div
        onMouseEnter={revealHud}
        className={`absolute top-0 left-0 right-0 z-40 px-4 sm:px-8 pt-4 pb-10 bg-gradient-to-b from-black/90 via-black/45 to-transparent flex items-center justify-between gap-4 transition-all duration-300 ${
          hudVisible || serverMenuOpen || epListOpen
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
      >
        {/* Left: Back button + Title + Episode pill */}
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

          <div className="min-w-0 flex items-center gap-2.5">
            <h3 className="text-sm sm:text-base font-bold text-white truncate drop-shadow">
              {mediaTitle}
            </h3>
            {type === 'tv' && !isTrailer && (
              <span className="shrink-0 text-[11px] font-bold bg-white/15 border border-white/20 text-zinc-100 px-2 py-0.5 rounded-[3px]">
                T{currentSeason} · E{String(currentEpisode).padStart(2, '0')}
              </span>
            )}
          </div>
        </div>

        {/* Right: Watch Party + Server Selector Dropdown + TV Episode Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {!isTrailer && (
            <>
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
      </div>

      {/* Slide-out TV Episodes Guide Drawer */}
      {type === 'tv' && !isTrailer && (
        <div className={`player-episode-panel shadow-2xl ${epListOpen ? 'visible' : ''}`}>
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
                      setCurrentSeason(selectedEpListSeason);
                      setCurrentEpisode(ep.episode_number);
                      broadcastMediaChange(selectedEpListSeason, ep.episode_number, server);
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

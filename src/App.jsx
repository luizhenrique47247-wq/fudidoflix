import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import DetailsModal from './components/DetailsModal';
import MediaCard from './components/MediaCard';
import ToastContainer, { showToast } from './components/ToastContainer';
import Login from './views/Login';
import Home from './views/Home';
import Browse from './views/Browse';
import CategoryPage from './views/CategoryPage';
import MinhaLista from './views/MinhaLista';
import Historico from './views/Historico';
import Profiles from './views/Profiles';
import * as Storage from './services/storageService';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './services/firebase';
import { ArrowLeft, Loader2, ArrowUp, Trash2, LogOut, History, Search, Heart, Play, X } from 'lucide-react';
import { fetchTMDB, IMG_POSTER_URL } from './services/api';
import { getWatchPartyClientId, subscribeWatchParty } from './services/watchPartyService';

const PlayerModal = lazy(() => import('./components/PlayerModal'));
const Sorte = lazy(() => import('./views/Sorte'));
const Calendario = lazy(() => import('./views/Calendario'));

const INTRO_WATCHED_KEY = 'fudidoFlixIntroWatched';

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(
    sessionStorage.getItem('fudidoFlixAccess') === 'granted'
  );
  const [activeTab, setActiveTab] = useState('inicio');
  const previousTabRef = useRef('inicio');
  const [introOpen, setIntroOpen] = useState(!sessionStorage.getItem(INTRO_WATCHED_KEY));
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [activeProfile, setActiveProfile] = useState(Storage.getActiveProfile());

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setIsAuthenticated(true);
        sessionStorage.setItem('fudidoFlixAccess', 'granted');
        Storage.initFirestoreSync();
      } else {
        setIsAuthenticated(false);
        sessionStorage.removeItem('fudidoFlixAccess');
      }
      setIsAuthChecking(false);
    });
    return () => unsubscribe();
  }, []);

  // Search, Actor, and Genre filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchPeople, setSearchPeople] = useState([]);
  const [searchFilter, setSearchFilter] = useState('all'); // 'all' | 'movie' | 'tv'
  const [loadingSearch, setLoadingSearch] = useState(false);

  const [actorDetails, setActorDetails] = useState(null);
  const [actorCredits, setActorCredits] = useState([]);
  const [actorBioExpanded, setActorBioExpanded] = useState(false);
  const [loadingActor, setLoadingActor] = useState(false);
  const [genreFilter, setGenreFilter] = useState(null);

  const searchReqRef = useRef(0);
  const actorReqRef = useRef(0);

  // Modal overlays states
  const [detailsMedia, setDetailsMedia] = useState(null);
  const [playerMedia, setPlayerMedia] = useState(null);
  const uiStateRef = useRef({});
  uiStateRef.current = { detailsMedia, playerMedia, activeTab };

  useEffect(() => {
    const handlePopState = () => {
      const { playerMedia: pm, detailsMedia: dm, activeTab: tab } = uiStateRef.current;
      if (pm) {
        setPlayerMedia(null);
      } else if (dm) {
        setDetailsMedia(null);
      } else if (tab !== 'inicio') {
        setActiveTab(previousTabRef.current && previousTabRef.current !== tab ? previousTabRef.current : 'inicio');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const pushHistoryMarker = () => {
    try {
      window.history.pushState({ ffNav: true }, '', window.location.href);
    } catch {
      // Ignore history errors
    }
  };

  // Watch Party ("Assistir Juntos") global listener
  const [watchPartySession, setWatchPartySession] = useState(null);
  const [dismissedWpSessionId, setDismissedWpSessionId] = useState('');
  const myWpClientId = getWatchPartyClientId();

  useEffect(() => {
    if (!isAuthenticated || !activeProfile?.id) {
      setWatchPartySession(null);
      return;
    }
    const unsub = subscribeWatchParty((session) => {
      setWatchPartySession(session);
    });
    return () => unsub();
  }, [isAuthenticated, activeProfile?.id]);

  // App confirm actions modals states
  const [confirmModal, setConfirmModal] = useState(null);

  // Scroll back to top state
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 400);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      sessionStorage.removeItem(INTRO_WATCHED_KEY);
      Storage.clearActiveProfileId();
      setActiveProfile(null);
      setIntroOpen(true);
    }
  }, [isAuthenticated]);

  // Sync real profile-scoped notifications (Love recs, new TV episodes, continue watching, daily trending)
  const notifiedProfileToastRef = useRef('');

  useEffect(() => {
    if (!isAuthenticated || !activeProfile?.id) return;
    let cancelled = false;

    const syncLoveRecNotifications = () => {
      const loveRecs = Storage.getLoveRecommendations() || [];
      loveRecs.slice(0, 5).forEach((rec) => {
        if (!rec || !rec.id) return;
        const target = (rec.targetProfileName || 'Todos').trim().toLowerCase();
        const myName = (activeProfile.name || '').trim().toLowerCase();
        if (target === 'todos' || target === myName) {
          const poster = rec.poster_path || rec.backdrop_path;
          Storage.saveToInbox({
            uniqueId: `love_${rec.uniqueId}`,
            id: rec.id,
            mediaType: rec.type === 'tv' || rec.type === 'movie' ? rec.type : 'movie',
            tag: 'Indicação do Amor',
            badgeColor: 'bg-pink-600',
            title: rec.title || rec.name,
            subtitle: rec.message
              ? `"${rec.message}" — ${rec.senderName || 'Meu amor'}`
              : `Recomendado por ${rec.senderName || 'Meu amor'}`,
            timeAgo: 'Especial',
            image: poster ? `${IMG_POSTER_URL}${poster}` : ''
          });
        }
      });
    };

    const runSync = async () => {
      const now = new Date();
      const todayStr = now.toLocaleDateString('en-CA');

      // 1. Always reflect Indicações do Amor for the active profile
      syncLoveRecNotifications();

      // 2. Real daily TMDB "Em Alta Hoje" picks (1x/day per profile, without wiping unread items)
      if (Storage.getLastDailyNotifDate() !== todayStr) {
        try {
          const trending = await fetchTMDB('/trending/all/day');
          if (!cancelled && trending?.results?.length > 0) {
            const picks = trending.results
              .filter(
                (t) => (t.media_type === 'movie' || t.media_type === 'tv') && t.poster_path
              )
              .slice(0, 2);

            picks.reverse().forEach((item, idx) => {
              Storage.saveToInbox({
                uniqueId: `trending_${todayStr}_${item.id}`,
                id: item.id,
                mediaType: item.media_type,
                tag: idx === picks.length - 1 ? 'Em Alta #1' : 'Destaque Hoje',
                badgeColor: 'bg-amber-600',
                title: item.title || item.name,
                subtitle:
                  item.media_type === 'tv'
                    ? 'Série em alta hoje no catálogo'
                    : 'Filme em alta hoje no catálogo',
                timeAgo: 'Hoje',
                image: `${IMG_POSTER_URL}${item.poster_path}`
              });
            });
            Storage.setLastDailyNotifDate(todayStr);
          }
        } catch (err) {
          console.warn('Erro ao buscar destaques para notificações:', err);
        }
      }

      // 3. Throttled (every 4h) check for new episodes in Minha Lista + Continue Watching
      const lastCheck = Storage.getLastCheck();
      const lastCheckDate = lastCheck ? new Date(lastCheck) : null;
      const hoursDiff = lastCheckDate
        ? (now.getTime() - lastCheckDate.getTime()) / (1000 * 60 * 60)
        : 999;

      if (hoursDiff >= 4) {
        const continueList = Storage.getContinueWatchingList();
        const tvOrMovieHistory = continueList.filter(
          (h) => h && h.id && (h.type === 'tv' || h.type === 'movie' || h.media_type === 'tv' || h.media_type === 'movie')
        );

        if (tvOrMovieHistory.length > 0) {
          const lastItem = tvOrMovieHistory[0];
          const itemMediaType = lastItem.type || lastItem.media_type || 'movie';
          const poster = lastItem.poster_path || lastItem.backdrop_path;
          Storage.saveToInbox({
            uniqueId: `cw_${lastItem.id}_${todayStr}`,
            id: lastItem.id,
            mediaType: itemMediaType,
            tag: 'Continue Assistindo',
            badgeColor: 'bg-blue-600',
            title: lastItem.title || lastItem.name,
            subtitle:
              itemMediaType === 'tv'
                ? 'Retome o próximo episódio de onde parou'
                : 'Continue assistindo de onde parou',
            timeAgo: 'Recente',
            image: poster ? `${IMG_POSTER_URL}${poster}` : ''
          });
        }

        const myList = Storage.getMyList();
        const tvList = myList
          .filter((item) => item.type === 'tv' || item.media_type === 'tv')
          .slice(0, 5);

        const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
        const seriesResults = await Promise.allSettled(
          tvList.map(async (series) => {
            const details = await fetchTMDB(`/tv/${series.id}`);
            return { series, details };
          })
        );
        if (!cancelled) {
          seriesResults.forEach((res) => {
            if (res.status !== 'fulfilled') return;
            const { series, details } = res.value;
            const ep = details?.last_episode_to_air;
            if (ep?.air_date) {
              const epDate = new Date(ep.air_date);
              if (epDate >= fourteenDaysAgo) {
                const poster = details.poster_path || series.poster_path || details.backdrop_path;
                Storage.saveToInbox({
                  uniqueId: `ep_${details.id}_S${ep.season_number}E${ep.episode_number}`,
                  id: details.id,
                  mediaType: 'tv',
                  tag: 'Novo Episódio',
                  badgeColor: 'bg-[#E50914]',
                  title: details.name,
                  subtitle: `T${ep.season_number}:E${ep.episode_number} — ${ep.name || 'Disponível agora'}`,
                  timeAgo: 'Recente',
                  image: poster ? `${IMG_POSTER_URL}${poster}` : ''
                });
              }
            }
          });
        }

        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        const movieList = myList
          .filter((item) => item.type === 'movie' || item.media_type === 'movie')
          .slice(0, 5);
        const movieResults = await Promise.allSettled(
          movieList.map(async (movie) => {
            const details = await fetchTMDB(`/movie/${movie.id}`);
            return { movie, details };
          })
        );
        if (!cancelled) {
          movieResults.forEach((res) => {
            if (res.status !== 'fulfilled') return;
            const { movie, details } = res.value;
            if (!details?.release_date) return;
            const relDate = new Date(details.release_date);
            if (relDate >= sevenDaysAgo && relDate <= now) {
              const poster = details.poster_path || movie.poster_path || details.backdrop_path;
              Storage.saveToInbox({
                uniqueId: `mov_rel_${details.id}_${details.release_date}`,
                id: details.id,
                mediaType: 'movie',
                tag: 'Estreia Disponível',
                badgeColor: 'bg-emerald-600',
                title: details.title || movie.title,
                subtitle: 'Lançamento da sua lista já liberado!',
                timeAgo: 'Recente',
                image: poster ? `${IMG_POSTER_URL}${poster}` : ''
              });
            }
          });
        }

        Storage.setLastCheck(now.toISOString());
      }

      if (!cancelled && notifiedProfileToastRef.current !== activeProfile.id) {
        const unreadCount = Storage.getInbox().length;
        notifiedProfileToastRef.current = activeProfile.id;
        if (unreadCount > 0) {
          showToast(
            unreadCount === 1
              ? 'Você tem 1 novidade! Confira no sino.'
              : `Você tem ${unreadCount} novidades! Confira no sino.`,
            'info'
          );
        }
      }
    };

    runSync();

    const handleLoveUpdate = (e) => {
      if (e.detail?.key === 'fudidoFlixLoveRecommendations') {
        syncLoveRecNotifications();
      }
    };
    window.addEventListener('fudidoFlixStorageUpdated', handleLoveUpdate);

    return () => {
      cancelled = true;
      window.removeEventListener('fudidoFlixStorageUpdated', handleLoveUpdate);
    };
  }, [isAuthenticated, activeProfile?.id]);

  const handleSkipIntro = () => {
    setIntroOpen(false);
    sessionStorage.setItem(INTRO_WATCHED_KEY, 'true');
  };

  const navigateTab = (tabId) => {
    if (tabId !== 'search') {
      previousTabRef.current = tabId;
    }
    setActiveTab(tabId);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleSearch = async (query) => {
    const reqId = ++searchReqRef.current;
    if (activeTab !== 'search') {
      previousTabRef.current = activeTab;
      pushHistoryMarker();
    }
    setSearchQuery(query);
    setSearchFilter('all');
    setActiveTab('search');
    setLoadingSearch(true);
    try {
      const data = await fetchTMDB(`/search/multi?query=${encodeURIComponent(query)}`);
      if (reqId !== searchReqRef.current) return;
      if (data?.results) {
        setSearchResults(
          data.results.filter(
            (item) => item.media_type !== 'person' && (item.poster_path || item.backdrop_path)
          )
        );
        setSearchPeople(
          data.results
            .filter((item) => item.media_type === 'person')
            .slice(0, 8)
        );
      } else {
        setSearchResults([]);
        setSearchPeople([]);
      }
    } catch (e) {
      if (reqId !== searchReqRef.current) return;
      console.error(e);
      setSearchResults([]);
      setSearchPeople([]);
    } finally {
      if (reqId === searchReqRef.current) {
        setLoadingSearch(false);
      }
    }
  };

  const handleClearSearch = () => {
    searchReqRef.current += 1;
    setSearchQuery('');
    setSearchResults([]);
    setSearchPeople([]);
    if (activeTab === 'search') {
      setActiveTab(previousTabRef.current || 'inicio');
    }
  };

  const handleSelectActor = async (actorId, actorName) => {
    const reqId = ++actorReqRef.current;
    if (activeTab !== 'actor' && activeTab !== 'search') {
      previousTabRef.current = activeTab;
    }
    pushHistoryMarker();
    setActorDetails({ id: actorId, name: actorName });
    setActorBioExpanded(false);
    setActiveTab('actor');
    setLoadingActor(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const [personInfo, movieData, tvData] = await Promise.all([
        fetchTMDB(`/person/${actorId}`),
        fetchTMDB(`/person/${actorId}/movie_credits`),
        fetchTMDB(`/person/${actorId}/tv_credits`)
      ]);
      if (reqId !== actorReqRef.current) return;

      if (personInfo) {
        setActorDetails({
          id: actorId,
          name: personInfo.name || actorName,
          profile_path: personInfo.profile_path,
          known_for_department: personInfo.known_for_department,
          biography: personInfo.biography
        });
      }

      const movieCast = (movieData?.cast || []).map((m) => ({ ...m, media_type: 'movie' }));
      const movieCrew = (movieData?.crew || []).map((m) => ({ ...m, media_type: 'movie' }));
      const tvCast = (tvData?.cast || []).map((t) => ({ ...t, media_type: 'tv' }));
      const tvCrew = (tvData?.crew || []).map((t) => ({ ...t, media_type: 'tv' }));

      const allCredits = [...movieCast, ...movieCrew, ...tvCast, ...tvCrew];
      const unique = [
        ...new Map(allCredits.map((item) => [`${item.media_type}-${item.id}`, item])).values()
      ];
      const sorted = unique
        .filter((item) => item.poster_path)
        .sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
      setActorCredits(sorted);
    } catch (e) {
      if (reqId !== actorReqRef.current) return;
      console.error(e);
      setActorCredits([]);
    } finally {
      if (reqId === actorReqRef.current) {
        setLoadingActor(false);
      }
    }
  };

  const handleSelectGenre = (genreId, genreName, type) => {
    if (activeTab !== 'genre' && activeTab !== 'search') {
      previousTabRef.current = activeTab;
    }
    pushHistoryMarker();
    setGenreFilter({ id: genreId, name: genreName, type });
    setActiveTab('genre');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlayMedia = (
    id,
    type,
    season = null,
    episode = null,
    itemData = null,
    resolvedStreamUrl = null,
    extra = {}
  ) => {
    pushHistoryMarker();
    setPlayerMedia({
      id,
      type,
      season,
      episode,
      itemData,
      resolvedStreamUrl,
      isTrailer: false,
      initialServer: extra.initialServer || null,
      initialWatchParty: Boolean(extra.initialWatchParty)
    });
  };

  const handleJoinWatchParty = (wp) => {
    if (!wp) return;
    setDetailsMedia(null);
    handlePlayMedia(
      wp.mediaId,
      wp.mediaType || 'movie',
      wp.mediaType === 'tv' ? wp.season || 1 : null,
      wp.mediaType === 'tv' ? wp.episode || 1 : null,
      {
        id: wp.mediaId,
        title: wp.title,
        name: wp.title,
        poster_path: wp.posterPath || ''
      },
      wp.resolvedStreamUrl || null,
      { initialServer: wp.server || null, initialWatchParty: true }
    );
  };

  const handlePlayTrailer = async (id, type) => {
    const endpoint = type === 'movie' ? `/movie/${id}/videos` : `/tv/${id}/videos`;
    try {
      const data = await fetchTMDB(endpoint);
      if (data?.results?.length > 0) {
        const trailers = data.results.filter((v) => v.site === 'YouTube' && v.type === 'Trailer');
        let official = trailers.find(
          (t) => t.official && (t.iso_639_1 === 'pt' || t.iso_639_1 === 'en')
        );
        if (!official) official = trailers.find((t) => t.official);
        if (!official) official = trailers[0];

        const targetKey = official ? official.key : data.results[0].key;
        setPlayerMedia({ id, type, isTrailer: true, trailerKey: targetKey });
      } else {
        showToast('Nenhum trailer encontrado para este título.', 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('Erro ao buscar trailer.', 'error');
    }
  };

  const handleChangeProfile = () => {
    Storage.clearActiveProfileId();
    setActiveProfile(null);
    sessionStorage.removeItem(INTRO_WATCHED_KEY);
    setIntroOpen(true);
  };

  const triggerConfirmModal = (title, msg, action) => {
    setConfirmModal({ title, msg, action });
  };

  const executeConfirmAction = () => {
    if (!confirmModal) return;
    const { action } = confirmModal;
    setConfirmModal(null);

    if (action === 'clearList') {
      Storage.clearMyList();
      window.dispatchEvent(new CustomEvent('fudidoFlixStorageUpdated', { detail: { key: 'MyList' } }));
      showToast('Sua lista foi limpa.', 'info');
    } else if (action === 'clearHistory') {
      Storage.clearAllHistory();
      window.dispatchEvent(
        new CustomEvent('fudidoFlixStorageUpdated', { detail: { key: 'WatchedHistory' } })
      );
      showToast('Histórico de exibição limpo.', 'info');
    } else if (action === 'logout') {
      Storage.stopFirestoreSync();
      signOut(auth).catch(console.error);
      sessionStorage.removeItem('fudidoFlixAccess');
      sessionStorage.removeItem(INTRO_WATCHED_KEY);
      Storage.clearActiveProfileId();
      setActiveProfile(null);
      setIntroOpen(true);
      setIsAuthenticated(false);
    }
  };

  const handleMediaSelection = (id, type, mode = 'info', data = null) => {
    const cleanType = type === 'anime' ? 'tv' : type;
    if (mode === 'play') {
      const saved = Storage.getPlaybackProgress(id, cleanType);
      handlePlayMedia(
        id,
        cleanType,
        cleanType === 'tv' ? Number(data?.season || saved?.season || 1) : null,
        cleanType === 'tv' ? Number(data?.episode || saved?.episode || 1) : null,
        data,
        null,
        { initialServer: data?.server || saved?.server || null }
      );
    } else {
      pushHistoryMarker();
      setDetailsMedia({ id, type: cleanType });
    }
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-[#141414] flex flex-col items-center justify-center text-white font-sans">
        <span className="font-brand text-4xl text-[#E50914] tracking-wider mb-6">FUDIDOFLIX</span>
        <Loader2 className="w-8 h-8 animate-spin text-[#E50914] mb-3" />
        <span className="text-xs font-medium tracking-widest uppercase text-zinc-400">
          Conectando...
        </span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Login
        onLoginSuccess={() => {
          setIsAuthenticated(true);
          Storage.initFirestoreSync();
        }}
      />
    );
  }

  if (!activeProfile) {
    return (
      <Profiles
        onSelectProfile={(profile) => {
          Storage.setActiveProfileId(profile.id);
          setActiveProfile(profile);
        }}
      />
    );
  }

  if (introOpen) {
    return (
      <div id="intro-modal" className="fixed inset-0 z-[200] bg-black select-none">
        <video
          id="intro-video"
          className="w-full h-full object-cover"
          autoPlay
          muted
          playsInline
          onEnded={handleSkipIntro}
          onError={handleSkipIntro}
        >
          <source src="./mQfvVxg.mp4" type="video/mp4" />
        </video>
        <button
          type="button"
          onClick={handleSkipIntro}
          className="absolute bottom-8 right-8 sm:bottom-12 sm:right-12 z-[201] px-6 py-2.5 bg-black/60 hover:bg-black/85 border border-white/60 hover:border-white text-white text-sm font-bold rounded-[4px] transition-all cursor-pointer backdrop-blur-md shadow-xl"
        >
          Pular abertura
        </button>
      </div>
    );
  }

  const filteredSearchResults = searchResults.filter((item) => {
    if (searchFilter === 'all') return true;
    return item.media_type === searchFilter;
  });

  const watchPartyBannerVisible = Boolean(
    watchPartySession?.active &&
      watchPartySession.hostId !== myWpClientId &&
      watchPartySession.sessionId !== dismissedWpSessionId &&
      !playerMedia
  );

  return (
    <div className="min-h-screen bg-[#141414] text-white flex flex-col font-sans select-none">
      <Navbar
        activeTab={activeTab}
        setActiveTab={navigateTab}
        onSearch={handleSearch}
        onClearSearch={handleClearSearch}
        onClearList={() =>
          triggerConfirmModal(
            'Limpar Minha Lista',
            'Deseja remover todos os títulos salvos na sua lista?',
            'clearList'
          )
        }
        onClearHistory={() =>
          triggerConfirmModal(
            'Limpar Histórico',
            'Deseja apagar todo o seu histórico de exibição?',
            'clearHistory'
          )
        }
        onLogout={() =>
          triggerConfirmModal('Sair da FudidoFlix', 'Deseja encerrar a sua sessão atual?', 'logout')
        }
        activeProfile={activeProfile}
        onChangeProfile={handleChangeProfile}
        openDetails={(id, type) => {
          pushHistoryMarker();
          setDetailsMedia({ id, type });
        }}
      />

      <main className={activeTab === 'sorte' ? 'flex-1 xl:h-screen xl:overflow-hidden' : 'flex-1'}>
        {activeTab === 'inicio' && (
          <Home
            onSelectMedia={handleMediaSelection}
            heroPaused={Boolean(detailsMedia || playerMedia)}
          />
        )}

        {(activeTab === 'tv' || activeTab === 'movie' || activeTab === 'anime') && (
          <CategoryPage
            type={activeTab}
            title={activeTab === 'tv' ? 'Séries' : activeTab === 'movie' ? 'Filmes' : 'Animes'}
            onSelectMedia={handleMediaSelection}
            heroPaused={Boolean(detailsMedia || playerMedia)}
          />
        )}

        {activeTab === 'minha-lista' && (
          <MinhaLista
            onSelectMedia={handleMediaSelection}
            onExplore={() => navigateTab('inicio')}
          />
        )}

        {activeTab === 'historico' && (
          <Historico
            onSelectMedia={handleMediaSelection}
            onExplore={() => navigateTab('inicio')}
          />
        )}

        {activeTab === 'sorte' && (
          <Suspense
            fallback={
              <div className="min-h-[70vh] flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-[#E50914]" />
              </div>
            }
          >
            <Sorte
              openDetails={(id, type) => {
                pushHistoryMarker();
                setDetailsMedia({ id, type });
              }}
              openPlayer={(id, type, data = null) =>
                handleMediaSelection(id, type, 'play', data)
              }
            />
          </Suspense>
        )}

        {activeTab === 'estreias' && (
          <Suspense
            fallback={
              <div className="min-h-[70vh] flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-[#E50914]" />
              </div>
            }
          >
            <Calendario
              openDetails={(id, type) => {
                pushHistoryMarker();
                setDetailsMedia({ id, type });
              }}
              openPlayer={(id, type, season = null, episode = null, data = null) =>
                handlePlayMedia(id, type, season, episode, data)
              }
            />
          </Suspense>
        )}

        {/* Live Search View */}
        {activeTab === 'search' && (
          <div className="pt-24 px-4 md:px-14 pb-20 route-transition min-h-[80vh]">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 border-b border-white/10 pb-5">
              <div>
                <p className="text-xs text-zinc-400 uppercase tracking-wider font-semibold mb-1">
                  Resultados da busca
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-white select-text">
                  "{searchQuery}"
                </h2>
              </div>

              {searchResults.length > 0 && (
                <div className="flex items-center gap-1.5 bg-[#1d1d21] p-1 rounded-[4px] border border-white/10 self-start sm:self-auto">
                  {[
                    { id: 'all', label: 'Todos' },
                    { id: 'movie', label: 'Filmes' },
                    { id: 'tv', label: 'Séries' }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSearchFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-[3px] text-xs font-semibold transition-colors cursor-pointer ${
                        searchFilter === tab.id
                          ? 'bg-white text-black font-bold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {loadingSearch ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
                {Array.from({ length: 12 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="w-full aspect-[2/3] rounded-[4px] bg-zinc-900 skeleton-shimmer border border-white/5"
                  />
                ))}
              </div>
            ) : (
              <>
                {searchPeople.length > 0 && (
                  <div className="mb-8">
                    <p className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3">
                      Elenco &amp; Direção
                    </p>
                    <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-2">
                      {searchPeople.map((person) => (
                        <button
                          key={`person-${person.id}`}
                          type="button"
                          onClick={() => handleSelectActor(person.id, person.name)}
                          className="shrink-0 inline-flex items-center gap-2.5 bg-[#1d1d22] hover:bg-[#2a2a32] border border-white/10 rounded-full pr-4 pl-1.5 py-1.5 transition-colors cursor-pointer"
                        >
                          {person.profile_path ? (
                            <img
                              src={`${IMG_POSTER_URL}${person.profile_path}`}
                              alt={person.name}
                              className="w-8 h-8 rounded-full object-cover shrink-0"
                            />
                          ) : (
                            <span className="w-8 h-8 rounded-full bg-zinc-700 text-xs font-bold text-white flex items-center justify-center shrink-0">
                              {(person.name || '?')[0]}
                            </span>
                          )}
                          <span className="text-xs sm:text-sm font-semibold text-white whitespace-nowrap">
                            {person.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {filteredSearchResults.length === 0 && searchPeople.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-24 text-center">
                    <Search className="w-10 h-10 text-zinc-600 mb-3" />
                    <p className="text-zinc-300 font-semibold mb-1">
                      Nenhum resultado encontrado para "{searchQuery}".
                    </p>
                    <p className="text-zinc-500 text-sm">
                      Tente outro título, nome de ator ou gênero.
                    </p>
                  </div>
                ) : filteredSearchResults.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
                    {filteredSearchResults.map((item) => (
                      <MediaCard
                        key={`${item.id}-${item.media_type}`}
                        item={item}
                        type={item.media_type}
                        variant="portrait"
                        onClick={handleMediaSelection}
                      />
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </div>
        )}

        {/* Actor Filmography View */}
        {activeTab === 'actor' && actorDetails && (
          <div className="pt-24 px-4 md:px-14 pb-20 route-transition min-h-[80vh]">
            <button
              type="button"
              onClick={() => navigateTab(previousTabRef.current || 'inicio')}
              className="inline-flex items-center gap-2 text-zinc-400 hover:text-white mb-6 font-semibold text-sm cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> <span>Voltar</span>
            </button>

            <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-6 mb-8 pb-6 border-b border-white/10">
              {actorDetails.profile_path && (
                <img
                  src={`${IMG_POSTER_URL}${actorDetails.profile_path}`}
                  alt={actorDetails.name}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-white/20 shrink-0"
                />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-xs text-zinc-400 uppercase tracking-wider font-semibold mb-0.5">
                  {actorDetails.known_for_department || 'Filmografia'}
                </p>
                <h2 className="text-2xl sm:text-4xl font-bold text-white select-text">
                  {actorDetails.name}
                </h2>
                {!loadingActor && (
                  <p className="text-xs text-zinc-400 mt-1">
                    {actorCredits.length} {actorCredits.length === 1 ? 'título' : 'títulos'} encontrados
                  </p>
                )}
                {actorDetails.biography && (
                  <div className="mt-3 max-w-3xl">
                    <p
                      className={`text-xs sm:text-sm text-zinc-300 leading-relaxed ${
                        actorBioExpanded ? '' : 'line-clamp-3'
                      }`}
                    >
                      {actorDetails.biography}
                    </p>
                    {actorDetails.biography.length > 220 && (
                      <button
                        type="button"
                        onClick={() => setActorBioExpanded((v) => !v)}
                        className="mt-1 text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {actorBioExpanded ? 'Ler menos' : 'Ler biografia completa'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {loadingActor ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
                {Array.from({ length: 12 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="w-full aspect-[2/3] rounded-[4px] bg-zinc-900 skeleton-shimmer border border-white/5"
                  />
                ))}
              </div>
            ) : actorCredits.length === 0 ? (
              <p className="text-zinc-400 font-medium">Nenhuma produção registrada.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
                {actorCredits.map((item) => (
                  <MediaCard
                    key={`${item.id}-${item.media_type}`}
                    item={item}
                    type={item.media_type}
                    variant="portrait"
                    onClick={handleMediaSelection}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Genre Filter View */}
        {activeTab === 'genre' && genreFilter && (
          <div className="pt-20 md:pt-24 route-transition">
            <div className="px-4 md:px-14">
              <button
                type="button"
                onClick={() => navigateTab(previousTabRef.current || 'inicio')}
                className="inline-flex items-center gap-2 text-zinc-400 hover:text-white font-semibold text-sm cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-4 h-4" /> <span>Voltar</span>
              </button>
            </div>
            <Browse
              type={genreFilter.type}
              title={`${genreFilter.type === 'movie' ? 'Filmes' : 'Séries'} de ${genreFilter.name}`}
              onSelectMedia={handleMediaSelection}
              initialGenre={genreFilter.id}
              hideHeaderTitle={false}
              compactTop={true}
            />
          </div>
        )}
      </main>

      {/* Minimalist Netflix Footer (hidden on zero-scroll Central da Sorte) */}
      {activeTab !== 'sorte' && (
        <footer className="border-t border-white/10 bg-[#141414] px-4 md:px-14 py-10 text-zinc-500 text-xs select-none">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="font-brand text-xl text-[#E50914] tracking-wider">FUDIDOFLIX</span>
            <span>•</span>
            <span>Catálogo TMDB • © {new Date().getFullYear()}</span>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-zinc-400">
            <button
              type="button"
              onClick={() => navigateTab('inicio')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Início
            </button>
            <button
              type="button"
              onClick={() => navigateTab('tv')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Séries
            </button>
            <button
              type="button"
              onClick={() => navigateTab('movie')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Filmes
            </button>
            <button
              type="button"
              onClick={() => navigateTab('minha-lista')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Minha lista
            </button>
            <button
              type="button"
              onClick={() => navigateTab('estreias')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Estreias
            </button>
            <button
              type="button"
              onClick={() => navigateTab('sorte')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Central da Sorte
            </button>
          </div>
        </div>
      </footer>
      )}

      {/* Floating Scroll to Top Button */}
      {showScrollTop && activeTab !== 'sorte' && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className={`fixed right-6 z-40 p-3 bg-[#1f1f24]/90 hover:bg-[#E50914] rounded-full text-white cursor-pointer active:scale-95 transition-all shadow-xl border border-white/15 backdrop-blur-md ${
            watchPartyBannerVisible ? 'bottom-32' : 'bottom-6'
          }`}
          aria-label="Voltar ao topo"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {/* Details Modal Overlay */}
      {detailsMedia && (
        <DetailsModal
          id={detailsMedia.id}
          type={detailsMedia.type}
          onClose={() => setDetailsMedia(null)}
          onPlay={handlePlayMedia}
          onPlayTrailer={handlePlayTrailer}
          onSelectActor={handleSelectActor}
          onSelectGenre={handleSelectGenre}
          onSelectMedia={(id, type) => setDetailsMedia({ id, type })}
        />
      )}

      {/* Player Modal Overlay */}
      {playerMedia && (
        <Suspense fallback={null}>
          <PlayerModal
            id={playerMedia.id}
            type={playerMedia.type}
            initialSeason={playerMedia.season}
            initialEpisode={playerMedia.episode}
            itemData={playerMedia.itemData}
            resolvedStreamUrl={playerMedia.resolvedStreamUrl}
            isTrailer={playerMedia.isTrailer}
            trailerKey={playerMedia.trailerKey}
            initialServer={playerMedia.initialServer}
            initialWatchParty={playerMedia.initialWatchParty}
            watchPartySession={watchPartySession}
            activeProfileName={activeProfile?.name || 'Meu amor'}
            onClose={() => setPlayerMedia(null)}
            onPlayerClose={() => {
              window.dispatchEvent(
                new CustomEvent('fudidoFlixStorageUpdated', { detail: { key: 'WatchedHistory' } })
              );
            }}
          />
        </Suspense>
      )}

      {/* Watch Party Invite Banner ("Assistir Juntos") */}
      {watchPartyBannerVisible && (
          <div className="fixed bottom-5 right-5 z-[110] max-w-sm w-[calc(100vw-2.5rem)] bg-[#18181c]/95 border border-[#E50914]/50 rounded-xl shadow-[0_20px_60px_rgba(0,0,0,0.9)] backdrop-blur-md p-3.5 flex items-center gap-3.5 animate-slide-up">
            {watchPartySession.posterPath ? (
              <img
                src={`${IMG_POSTER_URL}${watchPartySession.posterPath}`}
                alt={watchPartySession.title}
                className="w-12 h-[72px] object-cover rounded-[4px] border border-white/15 shrink-0"
              />
            ) : (
              <div className="w-12 h-[72px] rounded-[4px] bg-[#E50914]/20 border border-[#E50914]/40 flex items-center justify-center shrink-0">
                <Heart className="w-5 h-5 text-[#E50914] fill-[#E50914]" />
              </div>
            )}

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#E50914]">
                <Heart className="w-3 h-3 fill-[#E50914]" />
                <span>Assistir Juntos</span>
              </div>
              <p className="text-xs sm:text-sm font-bold text-white truncate mt-0.5">
                {watchPartySession.hostName || 'Seu amor'} abriu {watchPartySession.title}
              </p>
              {watchPartySession.mediaType === 'tv' && (
                <p className="text-[11px] text-zinc-400">
                  T{watchPartySession.season || 1} · E
                  {String(watchPartySession.episode || 1).padStart(2, '0')}
                </p>
              )}
              <div className="flex items-center gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => handleJoinWatchParty(watchPartySession)}
                  className="px-3 py-1.5 bg-white hover:bg-zinc-200 text-black text-xs font-bold rounded-[4px] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-black" />
                  <span>Assistir Junto</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDismissedWpSessionId(watchPartySession.sessionId)}
              className="self-start p-1 text-zinc-400 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Dispensar convite"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

      {/* Unified App Confirmation Dialog Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-[150] details-modal-backdrop flex items-center justify-center p-4 animate-fade-in">
          <div className="absolute inset-0" onClick={() => setConfirmModal(null)} />
          <div className="bg-[#181818] border border-white/15 rounded-xl shadow-[0_25px_70px_rgba(0,0,0,0.95)] w-full max-w-sm p-6 z-10 animate-scale-up">
            <h4 className="text-lg font-bold text-white mb-2 flex items-center gap-2.5">
              {confirmModal.action === 'logout' ? (
                <LogOut className="w-5 h-5 text-[#E50914]" />
              ) : confirmModal.action === 'clearList' ? (
                <Trash2 className="w-5 h-5 text-[#E50914]" />
              ) : (
                <History className="w-5 h-5 text-[#E50914]" />
              )}
              <span>{confirmModal.title}</span>
            </h4>
            <p className="text-zinc-400 text-sm mb-6 leading-relaxed select-text">
              {confirmModal.msg}
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 bg-transparent hover:bg-white/10 text-zinc-300 hover:text-white font-semibold rounded-[4px] border border-white/20 transition-colors text-xs sm:text-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={executeConfirmAction}
                className="px-5 py-2 bg-[#E50914] hover:bg-[#c11119] text-white font-bold rounded-[4px] transition-colors text-xs sm:text-sm cursor-pointer"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Toast Notifications */}
      <ToastContainer />
    </div>
  );
}

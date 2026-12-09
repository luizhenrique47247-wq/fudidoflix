import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Dices,
  Disc,
  Compass,
  Swords,
  Heart,
  Play,
  Info,
  Loader2,
  Star,
  Sparkles,
  RefreshCw,
  Film,
  Tv,
  Shuffle,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Trophy,
  Search,
  X,
  Send,
  MessageCircle,
  UserCheck,
  Clock,
  Bookmark,
  Plus,
  Flame
} from 'lucide-react';
import { fetchTMDB, IMG_BASE_URL, IMG_POSTER_URL } from '../services/api';
import * as Storage from '../services/storageService';
import MediaCard from '../components/MediaCard';
import { showToast } from '../components/ToastContainer';

const STUDIO_LIST = [
  {
    id: 41077,
    name: 'A24',
    logo_path: 'https://image.tmdb.org/t/p/w500/1ZXsGaFPgrgS6ZZGS37AqD5uU12.png',
    glow: 'from-zinc-400/20 via-zinc-700/10 to-transparent border-zinc-400/35'
  },
  {
    id: 10342,
    name: 'Studio Ghibli',
    logo_path: 'https://image.tmdb.org/t/p/w500/uFuxPEZRUcBTEiYIxjHJq62Vr77.png',
    glow: 'from-emerald-500/25 via-emerald-900/10 to-transparent border-emerald-400/35'
  },
  {
    id: 3,
    name: 'Pixar',
    logo_path: 'https://image.tmdb.org/t/p/w500/1TjvGVDMYsj6JBxOAkUHpPEwLf7.png',
    glow: 'from-sky-500/25 via-sky-900/10 to-transparent border-sky-400/35'
  },
  {
    id: 420,
    name: 'Marvel Studios',
    logo_path: 'https://image.tmdb.org/t/p/w500/hUzeosd33nzE5MCNsZxCGEKTXaQ.png',
    glow: 'from-red-600/25 via-red-950/15 to-transparent border-red-500/40'
  },
  {
    id: 174,
    name: 'Warner Bros.',
    logo_path: 'https://upload.wikimedia.org/wikipedia/commons/6/64/Warner_Bros_logo.svg',
    glow: 'from-amber-500/25 via-amber-900/10 to-transparent border-amber-400/35'
  },
  {
    id: 33,
    name: 'Universal Pictures',
    logo_path: 'https://image.tmdb.org/t/p/w500/8lvHyhjr8oUKOOy2dKXoALWKdp0.png',
    glow: 'from-cyan-500/25 via-cyan-900/10 to-transparent border-cyan-400/35'
  },
  {
    id: 521,
    name: 'DreamWorks',
    logo_path: 'https://image.tmdb.org/t/p/w500/3BPX5VGBov8SDqTV7wC1L1xShAS.png',
    glow: 'from-indigo-500/25 via-indigo-900/10 to-transparent border-indigo-400/35'
  },
  {
    id: 2,
    name: 'Disney',
    logo_path: 'https://image.tmdb.org/t/p/w500/6SeZO9r3RpIGezMELFj8iiz3UEG.png',
    glow: 'from-blue-600/25 via-blue-950/15 to-transparent border-blue-400/35'
  },
  {
    id: 128064,
    name: 'DC Films',
    logo_path: 'https://image.tmdb.org/t/p/w500/eOL4PkiC0zkDpxKFQhBnmCtwx5p.png',
    glow: 'from-slate-400/25 via-slate-800/15 to-transparent border-slate-400/35'
  },
  {
    id: 34,
    name: 'Sony Pictures',
    logo_path: 'https://upload.wikimedia.org/wikipedia/commons/5/5f/Sony_Pictures_Television_logo.svg',
    glow: 'from-violet-500/25 via-violet-900/10 to-transparent border-violet-400/35'
  }
];

const ROMANTIC_SUGGESTIONS = [
  'Meu amor',
  'Marido',
  'Esposa',
  'Denguinho',
  'Vida',
  'Amor Henrique',
  'Moreco',
  'Vida Bahia'
];

const CONSOLE_MODES = [
  {
    id: 'surprise',
    num: '01',
    title: 'Surpreenda-me',
    subtitle: 'Caça-níquel com 3 rolos instantâneos de filmes, séries e animes.',
    tag: 'Clássico instantâneo',
    cta: 'Abrir Surpreenda-me',
    accent: 'text-[#E50914]',
    border: 'border-[#E50914]/60',
    glowHex: 'rgba(229, 9, 20, 0.22)',
    icon: Dices
  },
  {
    id: 'roulette',
    num: '02',
    title: 'Roleta da Sorte',
    subtitle: 'Gire uma roleta personalizada com sua Minha Lista ou buscas.',
    tag: 'Sua curadoria',
    cta: 'Montar Roleta',
    accent: 'text-emerald-400',
    border: 'border-emerald-400/55',
    glowHex: 'rgba(16, 185, 129, 0.18)',
    icon: Disc
  },
  {
    id: 'duelo',
    num: '03',
    title: 'Duelo Mata-Mata',
    subtitle: 'Torneio eliminatório 1v1 até sobrar o grande campeão da noite.',
    tag: 'Chave 8 ou 16',
    cta: 'Iniciar Duelo',
    accent: 'text-amber-400',
    border: 'border-amber-400/55',
    glowHex: 'rgba(245, 158, 11, 0.18)',
    icon: Swords
  },
  {
    id: 'discover',
    num: '04',
    title: 'Estúdios & Atores',
    subtitle: 'Navegue por acervos de grandes estúdios e astros do cinema.',
    tag: 'Curadoria visual',
    cta: 'Explorar Acervos',
    accent: 'text-sky-400',
    border: 'border-sky-400/55',
    glowHex: 'rgba(56, 189, 248, 0.18)',
    icon: Compass
  },
  {
    id: 'love',
    num: '05',
    title: 'Indicações do Amor',
    subtitle: 'Envie filmes e séries com recados especiais entre perfis.',
    tag: 'Cine Amor',
    cta: 'Abrir Recados',
    accent: 'text-rose-400',
    border: 'border-rose-400/55',
    glowHex: 'rgba(244, 63, 94, 0.2)',
    icon: Heart
  }
];

const ConfettiExplosion = () => {
  const particles = useMemo(() => {
    const colors = ['#E50914', '#FFD700', '#FF4081', '#FFFFFF', '#FF9100', '#46d369'];
    return Array.from({ length: 110 }).map((_, i) => {
      const size = Math.floor(Math.random() * 7) + 5;
      return {
        left: Math.random() * 100,
        color: colors[i % colors.length],
        animationDelay: (Math.random() * 1.1).toFixed(2),
        animationDuration: (2.2 + Math.random() * 2.0).toFixed(2),
        size,
        height: size * (Math.random() > 0.4 ? 1.7 : 1),
        initialRotation: Math.floor(Math.random() * 360)
      };
    });
  }, []);

  return (
    <div className="fixed inset-0 pointer-events-none z-[200] overflow-hidden">
      {particles.map((p, i) => (
        <div
          key={i}
          className="absolute rounded-sm animate-confetti-fall"
          style={{
            left: `${p.left}%`,
            top: '-30px',
            width: `${p.size}px`,
            height: `${p.height}px`,
            backgroundColor: p.color,
            animationDelay: `${p.animationDelay}s`,
            animationDuration: `${p.animationDuration}s`,
            transform: `rotate(${p.initialRotation}deg)`
          }}
        />
      ))}
    </div>
  );
};

export default function Sorte({ openDetails, openPlayer }) {
  const [activeFeature, setActiveFeature] = useState(''); // '' | 'surprise' | 'roulette' | 'duelo' | 'discover' | 'love'
  const [hoveredModeId, setHoveredModeId] = useState('surprise');
  const [showConfetti, setShowConfetti] = useState(false);
  const [trendingItems, setTrendingItems] = useState([]);
  const [receivedLove, setReceivedLove] = useState([]);
  const [myListCount, setMyListCount] = useState(() => Storage.getMyList()?.length || 0);
  const activeProfile = Storage.getActiveProfile();

  // Sync trending items + active profile list/love counts
  useEffect(() => {
    fetchTMDB('/trending/all/week')
      .then((data) => {
        if (data?.results) {
          setTrendingItems(
            data.results.filter((i) => i.poster_path && i.backdrop_path).slice(0, 12)
          );
        }
      })
      .catch(() => {});

    const syncCounts = () => {
      setMyListCount(Storage.getMyList()?.length || 0);
      const prof = Storage.getActiveProfile();
      const myName = (prof?.name || '').trim().toLowerCase();
      const allRecs = Storage.getLoveRecommendations() || [];
      const filtered = allRecs.filter((rec) => {
        if (!prof) return true;
        const target = (rec.targetProfileName || 'Todos').trim().toLowerCase();
        return !rec.targetProfileName || target === myName || target === 'todos';
      });
      setReceivedLove(filtered);
    };

    syncCounts();
    window.addEventListener('fudidoFlixStorageUpdated', syncCounts);
    window.addEventListener('storage', syncCounts);
    return () => {
      window.removeEventListener('fudidoFlixStorageUpdated', syncCounts);
      window.removeEventListener('storage', syncCounts);
    };
  }, [activeProfile?.id]);

  // =========================================================================
  // 1. SURPREENDA-ME (3-REEL VERTICAL POSTER SLOT CABINET)
  // =========================================================================
  const [surpriseFilter, setSurpriseFilter] = useState('movie'); // 'movie' | 'tv' | 'anime' | 'all'
  const [isSlotSpinning, setIsSlotSpinning] = useState(false);
  const [spinTick, setSpinTick] = useState(0);
  const [slotWinner, setSlotWinner] = useState(null);
  const [leverPulled, setLeverPulled] = useState(false);
  const slotSpinTimerRef = useRef(null);
  const leverTimerRef = useRef(null);

  useEffect(() => {
    if (!isSlotSpinning) return;
    const interval = setInterval(() => {
      setSpinTick((prev) => prev + 1);
    }, 90);
    return () => clearInterval(interval);
  }, [isSlotSpinning]);

  const spinSlotMachine = async (overrideFilter = null) => {
    if (isSlotSpinning) return;
    if (slotSpinTimerRef.current) clearTimeout(slotSpinTimerRef.current);
    if (leverTimerRef.current) clearTimeout(leverTimerRef.current);

    const activeF = overrideFilter || surpriseFilter;
    setIsSlotSpinning(true);
    setLeverPulled(true);
    setSlotWinner(null);
    setShowConfetti(false);

    leverTimerRef.current = setTimeout(() => {
      leverTimerRef.current = null;
      setLeverPulled(false);
    }, 380);

    try {
      let chosenType = activeF;
      let extraParams = '';
      if (activeF === 'all') {
        chosenType = Math.random() > 0.45 ? 'movie' : 'tv';
      } else if (activeF === 'anime') {
        chosenType = 'tv';
        extraParams = '&with_genres=16&with_origin_country=JP';
      }

      const randomPage = Math.floor(Math.random() * 6) + 1;
      const data = await fetchTMDB(
        `/discover/${chosenType}?sort_by=popularity.desc&page=${randomPage}&vote_count.gte=80${extraParams}`
      );

      let selected = null;
      if (data?.results?.length > 0) {
        const valid = data.results.filter((item) => item.poster_path && item.overview);
        if (valid.length > 0) {
          selected = valid[Math.floor(Math.random() * valid.length)];
          selected.mediaType = chosenType;
        }
      }

      slotSpinTimerRef.current = setTimeout(() => {
        slotSpinTimerRef.current = null;
        setIsSlotSpinning(false);
        if (selected) {
          setSlotWinner(selected);
          setShowConfetti(true);
        } else {
          showToast('Não foi possível sortear agora. Tente novamente!', 'error');
        }
      }, 2000);
    } catch (e) {
      console.error('Erro no Surpreenda-me:', e);
      setIsSlotSpinning(false);
    }
  };

  // =========================================================================
  // 2. ROLETA DA SORTE (HIGH-DPI WHEEL)
  // =========================================================================
  const [rouletteItems, setRouletteItems] = useState([]);
  const [rouletteSearchQuery, setRouletteSearchQuery] = useState('');
  const [rouletteSearchResults, setRouletteSearchResults] = useState([]);
  const [isRouletteSpinning, setIsRouletteSpinning] = useState(false);
  const [rouletteWinner, setRouletteWinner] = useState(null);
  const [rouletteRotation, setRouletteRotation] = useState(0);

  const canvasRef = useRef(null);
  const rouletteSpinTimerRef = useRef(null);
  const rouletteSearchTimerRef = useRef(null);
  const rouletteSearchReqRef = useRef(0);
  const spinDuration = 5400;
  const sliceColors = ['#E50914', '#222229', '#990a12', '#17171d'];

  useEffect(() => {
    if (activeFeature !== 'roulette' || rouletteWinner) return;
    const timer = setTimeout(() => drawWheel(), 30);
    return () => clearTimeout(timer);
  }, [rouletteItems, activeFeature, rouletteWinner]);

  const drawWheel = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const logicalSize = 420;
    if (canvas.width !== logicalSize * dpr) {
      canvas.width = logicalSize * dpr;
      canvas.height = logicalSize * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    const displayItems =
      rouletteItems.length > 0
        ? rouletteItems
        : [
            { title: 'Adicione filmes' },
            { title: 'Importe a lista' },
            { title: 'Ou puxe Em Alta' }
          ];

    const n = displayItems.length;
    ctx.clearRect(0, 0, logicalSize, logicalSize);

    const center = logicalSize / 2;
    const radius = center - 12;
    const arcSize = (2 * Math.PI) / n;

    for (let i = 0; i < n; i++) {
      const item = displayItems[i];
      const angle = i * arcSize - Math.PI / 2;

      ctx.beginPath();
      let colorIdx = i % (n % 2 === 0 ? 2 : 4);
      if (n > 2 && i === n - 1 && colorIdx === 0) {
        colorIdx = 2;
      }
      ctx.fillStyle = sliceColors[colorIdx];
      ctx.moveTo(center, center);
      ctx.arc(center, center, radius, angle, angle + arcSize);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#0e0e11';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.save();
      ctx.translate(center, center);
      ctx.rotate(angle + arcSize / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 13px Inter, sans-serif';

      let label = item.title || item.name || '';
      if (label.length > 20) label = label.substring(0, 17) + '...';

      ctx.fillText(label, radius - 18, 4);
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(center, center, 24, 0, 2 * Math.PI);
    ctx.fillStyle = '#141414';
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center, center, 9, 0, 2 * Math.PI);
    ctx.fillStyle = '#E50914';
    ctx.fill();

    ctx.restore();
  };

  const importFromMyList = () => {
    const myList = Storage.getMyList();
    if (!myList || myList.length === 0) {
      showToast('Sua Minha Lista está vazia! Use "Em Alta" para preencher.', 'info');
      return;
    }
    const map = new Map();
    [...rouletteItems, ...myList].forEach((item) => map.set(item.id, item));
    const next = Array.from(map.values()).slice(0, 16);
    const addedCount = Math.max(0, next.length - rouletteItems.length);
    setRouletteItems(next);
    showToast(
      addedCount > 0
        ? `${addedCount} ${addedCount === 1 ? 'título adicionado' : 'títulos adicionados'} da Minha Lista.`
        : 'Sua Minha Lista já está carregada na roleta (máx. 16).',
      'success'
    );
  };

  const fillRouletteTrending = () => {
    if (trendingItems.length === 0) return;
    const picks = trendingItems.slice(0, 8).map((item) => ({
      id: item.id,
      type: item.media_type || (item.title ? 'movie' : 'tv'),
      title: item.title || item.name,
      poster_path: item.poster_path,
      backdrop_path: item.backdrop_path || '',
      overview: item.overview,
      vote_average: item.vote_average,
      release_date: item.release_date || item.first_air_date
    }));
    setRouletteItems(picks);
    setRouletteWinner(null);
    showToast('Roleta preenchida com os sucessos da semana!', 'success');
  };

  const handleRouletteSearch = (e) => {
    const query = e.target.value;
    setRouletteSearchQuery(query);
    if (rouletteSearchTimerRef.current) clearTimeout(rouletteSearchTimerRef.current);
    if (query.trim().length < 2) {
      rouletteSearchReqRef.current += 1;
      setRouletteSearchResults([]);
      return;
    }
    const reqId = ++rouletteSearchReqRef.current;
    rouletteSearchTimerRef.current = setTimeout(async () => {
      try {
        const data = await fetchTMDB(`/search/multi?query=${encodeURIComponent(query.trim())}`);
        if (reqId !== rouletteSearchReqRef.current) return;
        if (data?.results) {
          setRouletteSearchResults(
            data.results
              .filter((i) => (i.media_type === 'movie' || i.media_type === 'tv') && i.poster_path)
              .slice(0, 5)
          );
        }
      } catch (err) {
        console.error(err);
      }
    }, 300);
  };

  const addItemToRoulette = (item) => {
    if (rouletteItems.some((i) => i.id === item.id)) return;
    if (rouletteItems.length >= 16) {
      showToast('Limite de 16 títulos na roleta atingido.', 'info');
      return;
    }
    const itemData = {
      id: item.id,
      type: item.media_type || (item.title ? 'movie' : 'tv'),
      title: item.title || item.name,
      poster_path: item.poster_path,
      backdrop_path: item.backdrop_path || '',
      overview: item.overview,
      vote_average: item.vote_average,
      release_date: item.release_date || item.first_air_date
    };
    setRouletteItems([...rouletteItems, itemData]);
    setRouletteSearchQuery('');
    setRouletteSearchResults([]);
  };

  const removeItemFromRoulette = (id) => {
    setRouletteItems(rouletteItems.filter((item) => item.id !== id));
  };

  const spinRoulette = () => {
    if (isRouletteSpinning) return;
    if (rouletteItems.length < 2) {
      showToast('Adicione pelo menos 2 títulos ou preencha a roleta!', 'info');
      return;
    }
    if (rouletteSpinTimerRef.current) clearTimeout(rouletteSpinTimerRef.current);

    setIsRouletteSpinning(true);
    setRouletteWinner(null);
    setShowConfetti(false);

    const n = rouletteItems.length;
    const segmentDegrees = 360 / n;
    const winningIndex = Math.floor(Math.random() * n);
    const stopAngle = winningIndex * segmentDegrees + segmentDegrees / 2;
    const extraSpins = 6 * 360;
    // Anchor from full 360° revolutions so spin 2, 3... always stops dead-center on winningIndex
    const baseRotation = rouletteRotation - (rouletteRotation % 360);
    const targetRotation = baseRotation + extraSpins + (360 - stopAngle);

    setRouletteRotation(targetRotation);

    rouletteSpinTimerRef.current = setTimeout(() => {
      rouletteSpinTimerRef.current = null;
      setIsRouletteSpinning(false);
      setRouletteWinner(rouletteItems[winningIndex]);
      setShowConfetti(true);
    }, spinDuration);
  };

  // =========================================================================
  // 3. DUELO 1V1 (TORNEIO MATA-MATA)
  // =========================================================================
  const [dueloType, setDueloType] = useState('movie'); // 'movie' | 'tv' | 'anime' | 'mylist'
  const [dueloCount, setDueloCount] = useState(8);
  const [dueloStage, setDueloStage] = useState('setup');
  const [dueloItems, setDueloItems] = useState([]);
  const [nextRoundWinners, setNextRoundWinners] = useState([]);
  const [matchIndex, setMatchIndex] = useState(0);
  const [dueloChampion, setDueloChampion] = useState(null);
  const [loadingDuelo, setLoadingDuelo] = useState(false);

  const shuffleArray = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const snapPowerOfTwo = (len, target) => {
    const capped = Math.min(len, target);
    if (capped >= 16) return 16;
    if (capped >= 8) return 8;
    if (capped >= 4) return 4;
    return 0;
  };

  const startDueloTournament = async () => {
    setLoadingDuelo(true);
    setDueloChampion(null);
    setShowConfetti(false);
    try {
      if (dueloType === 'mylist') {
        const list = (Storage.getMyList() || []).filter((i) => i.poster_path);
        if (list.length < 4) {
          showToast('Você precisa de pelo menos 4 títulos na Minha Lista.', 'info');
          setLoadingDuelo(false);
          return;
        }
        const shuffled = shuffleArray(list);
        const cap = snapPowerOfTwo(shuffled.length, Math.max(dueloCount, 8));
        setDueloItems(shuffled.slice(0, cap));
        setNextRoundWinners([]);
        setMatchIndex(0);
        setDueloStage('playing');
        setLoadingDuelo(false);
        return;
      }

      const apiType = dueloType === 'anime' ? 'tv' : dueloType;
      const animeParams = dueloType === 'anime' ? '&with_genres=16&with_origin_country=JP' : '';
      const randomPage = Math.floor(Math.random() * 5) + 1;
      const data = await fetchTMDB(
        `/discover/${apiType}?sort_by=popularity.desc&page=${randomPage}&vote_count.gte=120${animeParams}`
      );

      if (data?.results) {
        const validPool = shuffleArray(
          data.results
            .filter((item) => item.poster_path)
            .map((item) => ({ ...item, mediaType: apiType }))
        );
        const bracketSize = snapPowerOfTwo(validPool.length, dueloCount);
        if (bracketSize >= 4) {
          setDueloItems(validPool.slice(0, bracketSize));
          setNextRoundWinners([]);
          setMatchIndex(0);
          setDueloStage('playing');
        } else {
          showToast('Participantes insuficientes. Tente outra categoria.', 'error');
        }
      }
    } catch (e) {
      console.error('Erro no Duelo:', e);
    } finally {
      setLoadingDuelo(false);
    }
  };

  const handleVoteDuelo = (winnerItem) => {
    const updatedWinners = [...nextRoundWinners, winnerItem];
    const nextMatch = matchIndex + 2;

    if (nextMatch < dueloItems.length) {
      setNextRoundWinners(updatedWinners);
      setMatchIndex(nextMatch);
    } else if (updatedWinners.length === 1) {
      setDueloChampion(updatedWinners[0]);
      setDueloStage('winner');
      setShowConfetti(true);
    } else {
      setDueloItems(updatedWinners);
      setNextRoundWinners([]);
      setMatchIndex(0);
    }
  };

  // =========================================================================
  // 4. ESTÚDIOS & ATORES (PAGINATED HORIZONTAL SHELF — ZERO SCROLL)
  // =========================================================================
  const [selectedStudio, setSelectedStudio] = useState(null);
  const [studioMovies, setStudioMovies] = useState([]);
  const [loadingStudioMovies, setLoadingStudioMovies] = useState(false);

  const [popularActors, setPopularActors] = useState([]);
  const [actorSearchQuery, setActorSearchQuery] = useState('');
  const [actorSearchResults, setActorSearchResults] = useState([]);
  const [selectedActor, setSelectedActor] = useState(null);
  const [actorMovies, setActorMovies] = useState([]);
  const [loadingActorMovies, setLoadingActorMovies] = useState(false);
  const [discoverPage, setDiscoverPage] = useState(0);

  const actorSearchTimerRef = useRef(null);
  const actorSearchReqRef = useRef(0);
  const ITEMS_PER_DISCOVER_PAGE = 6;

  useEffect(() => {
    if (activeFeature === 'discover' && popularActors.length === 0) {
      fetchTMDB('/person/popular')
        .then((data) => {
          if (data?.results) {
            setPopularActors(data.results.filter((p) => p.profile_path).slice(0, 6));
          }
        })
        .catch(() => {});
    }
  }, [activeFeature, popularActors.length]);

  const handleSelectStudio = async (studio) => {
    setSelectedStudio(studio);
    setSelectedActor(null);
    setDiscoverPage(0);
    setLoadingStudioMovies(true);
    try {
      const data = await fetchTMDB(`/discover/movie?with_companies=${studio.id}&sort_by=popularity.desc`);
      if (data?.results) {
        setStudioMovies(data.results.filter((m) => m.poster_path));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingStudioMovies(false);
    }
  };

  const handleActorSearch = (e) => {
    const query = e.target.value;
    setActorSearchQuery(query);
    if (actorSearchTimerRef.current) clearTimeout(actorSearchTimerRef.current);
    if (query.trim().length < 2) {
      actorSearchReqRef.current += 1;
      setActorSearchResults([]);
      return;
    }
    const reqId = ++actorSearchReqRef.current;
    actorSearchTimerRef.current = setTimeout(async () => {
      try {
        const data = await fetchTMDB(`/search/person?query=${encodeURIComponent(query.trim())}`);
        if (reqId !== actorSearchReqRef.current) return;
        if (data?.results) {
          setActorSearchResults(data.results.filter((p) => p.profile_path));
        }
      } catch (err) {
        console.error(err);
      }
    }, 300);
  };

  const handleSelectActor = async (actor) => {
    setSelectedActor(actor);
    setSelectedStudio(null);
    setDiscoverPage(0);
    setLoadingActorMovies(true);
    try {
      const data = await fetchTMDB(`/person/${actor.id}/movie_credits`);
      if (data?.cast) {
        const seen = new Set();
        const unique = data.cast
          .filter((m) => m.poster_path && !seen.has(m.id) && seen.add(m.id))
          .sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
        setActorMovies(unique);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingActorMovies(false);
    }
  };

  // =========================================================================
  // 5. INDICAÇÕES DO AMOR (2x2 PAGINATED + HORIZONTAL COMPOSER — ZERO SCROLL)
  // =========================================================================
  const [loveTab, setLoveTab] = useState('received'); // 'received' | 'sent' | 'send'
  const [lovePage, setLovePage] = useState(0);
  const [loveRecommendations, setLoveRecommendations] = useState([]);
  const [sentLoveRecommendations, setSentLoveRecommendations] = useState([]);
  const [loveSearchQuery, setLoveSearchQuery] = useState('');
  const [loveSearchResults, setLoveSearchResults] = useState([]);
  const [selectedLoveItem, setSelectedLoveItem] = useState(null);
  const [loveNote, setLoveNote] = useState('');
  const [senderName, setSenderName] = useState('');
  const [targetProfileName, setTargetProfileName] = useState('');
  const [otherProfiles, setOtherProfiles] = useState([]);
  const loveSearchTimerRef = useRef(null);
  const loveSearchReqRef = useRef(0);

  const loadLoveState = () => {
    const allRecs = Storage.getLoveRecommendations() || [];
    const activeProf = Storage.getActiveProfile();
    const myName = (activeProf?.name || '').trim().toLowerCase();

    const filteredForMe = allRecs.filter((rec) => {
      if (!activeProf) return true;
      const target = (rec.targetProfileName || 'Todos').trim().toLowerCase();
      return !rec.targetProfileName || target === myName || target === 'todos';
    });
    setLoveRecommendations(filteredForMe);

    const sentByMe = allRecs.filter((rec) => {
      if (!activeProf) return true;
      return (rec.senderName || '').trim().toLowerCase() === myName;
    });
    setSentLoveRecommendations(sentByMe);

    const allProfiles = Storage.getProfiles();
    const filteredOther = allProfiles.filter((p) => !activeProf || p.id !== activeProf.id);
    setOtherProfiles(filteredOther);
    if (!targetProfileName) {
      setTargetProfileName(filteredOther.length > 0 ? filteredOther[0].name : 'Todos');
    }
  };

  useEffect(() => {
    if (activeFeature !== 'love') return;
    loadLoveState();
    const handleSync = (e) => {
      const k = e?.detail?.key || '';
      if (!k || k === 'fudidoFlixLoveRecommendations' || k === 'fudidoFlixProfiles') {
        loadLoveState();
      }
    };
    window.addEventListener('fudidoFlixStorageUpdated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('fudidoFlixStorageUpdated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [activeFeature]);

  useEffect(() => {
    return () => {
      if (slotSpinTimerRef.current) clearTimeout(slotSpinTimerRef.current);
      if (leverTimerRef.current) clearTimeout(leverTimerRef.current);
      if (rouletteSpinTimerRef.current) clearTimeout(rouletteSpinTimerRef.current);
      if (rouletteSearchTimerRef.current) clearTimeout(rouletteSearchTimerRef.current);
      if (actorSearchTimerRef.current) clearTimeout(actorSearchTimerRef.current);
      if (loveSearchTimerRef.current) clearTimeout(loveSearchTimerRef.current);
    };
  }, []);

  const handleLoveSearch = (e) => {
    const query = e.target.value;
    setLoveSearchQuery(query);
    if (loveSearchTimerRef.current) clearTimeout(loveSearchTimerRef.current);
    if (query.trim().length < 2) {
      loveSearchReqRef.current += 1;
      setLoveSearchResults([]);
      return;
    }
    const reqId = ++loveSearchReqRef.current;
    loveSearchTimerRef.current = setTimeout(async () => {
      try {
        const data = await fetchTMDB(`/search/multi?query=${encodeURIComponent(query.trim())}`);
        if (reqId !== loveSearchReqRef.current) return;
        if (data?.results) {
          setLoveSearchResults(
            data.results
              .filter((i) => (i.media_type === 'movie' || i.media_type === 'tv') && i.poster_path)
              .slice(0, 5)
          );
        }
      } catch (err) {
        console.error(err);
      }
    }, 300);
  };

  const handleSendLoveRecommendation = () => {
    if (!selectedLoveItem) {
      showToast('Selecione um filme ou série para recomendar!', 'error');
      return;
    }

    const finalSender = senderName.trim() || activeProfile?.name || 'Meu amor';
    const destName = targetProfileName || 'Todos';
    Storage.saveLoveRecommendation(selectedLoveItem, loveNote, finalSender, destName);

    loadLoveState();
    setSelectedLoveItem(null);
    setLoveNote('');
    setLoveSearchQuery('');
    setLoveSearchResults([]);
    const sentToSelfOrAll =
      destName.trim().toLowerCase() === 'todos' ||
      destName.trim().toLowerCase() === (activeProfile?.name || '').trim().toLowerCase();
    setLoveTab(sentToSelfOrAll ? 'received' : 'sent');
    setLovePage(0);
    setShowConfetti(true);
    showToast(`Indicação enviada para ${destName}!`, 'success');
  };

  const handleDeleteLoveRec = (recId) => {
    Storage.deleteLoveRecommendation(recId);
    loadLoveState();
    showToast('Indicação removida.', 'info');
  };

  // =========================================================================
  // HELPERS & NAVIGATION
  // =========================================================================
  const cancelActiveTimers = () => {
    if (slotSpinTimerRef.current) {
      clearTimeout(slotSpinTimerRef.current);
      slotSpinTimerRef.current = null;
    }
    if (leverTimerRef.current) {
      clearTimeout(leverTimerRef.current);
      leverTimerRef.current = null;
    }
    if (rouletteSpinTimerRef.current) {
      clearTimeout(rouletteSpinTimerRef.current);
      rouletteSpinTimerRef.current = null;
    }
    setIsSlotSpinning(false);
    setIsRouletteSpinning(false);
  };

  const enterFeature = (featureId) => {
    cancelActiveTimers();
    setActiveFeature(featureId);
    setShowConfetti(false);
    if (featureId === 'surprise') {
      setSlotWinner(null);
    } else if (featureId === 'roulette') {
      setRouletteWinner(null);
    } else if (featureId === 'discover') {
      setSelectedStudio(null);
      setSelectedActor(null);
      setDiscoverPage(0);
    } else if (featureId === 'duelo') {
      setDueloStage('setup');
      setDueloChampion(null);
    } else if (featureId === 'love') {
      setLovePage(0);
    }
  };

  const resetToHub = () => {
    cancelActiveTimers();
    setActiveFeature('');
    setSlotWinner(null);
    setRouletteWinner(null);
    setShowConfetti(false);
    setSelectedStudio(null);
    setSelectedActor(null);
    setDiscoverPage(0);
    setDueloStage('setup');
    setDueloChampion(null);
  };

  const activeModeObj = CONSOLE_MODES.find((m) => m.id === hoveredModeId) || CONSOLE_MODES[0];
  const featureMeta = CONSOLE_MODES.find((m) => m.id === activeFeature);

  // Determine dynamic ambient backdrop behind main stage
  const stageBackdropIdx = Math.max(
    0,
    CONSOLE_MODES.findIndex((m) => m.id === (activeFeature || hoveredModeId))
  );
  const ambientBackdropItem =
    trendingItems[stageBackdropIdx % Math.max(1, trendingItems.length)] || trendingItems[0];

  const renderWinnerCard = (winner, labelText, onReset, fallbackType, resetLabel = 'Sortear outro') => {
    const mediaType =
      winner.mediaType || winner.type || winner.media_type || (winner.title ? 'movie' : fallbackType || 'movie');
    const cleanType = mediaType === 'tv' ? 'tv' : 'movie';
    const bgUrl = winner.backdrop_path
      ? `${IMG_BASE_URL}${winner.backdrop_path}`
      : winner.poster_path
      ? `${IMG_BASE_URL}${winner.poster_path}`
      : '';

    return (
      <div className="relative w-full max-w-3xl mx-auto rounded-2xl overflow-hidden border border-white/15 bg-[#18181c] shadow-[0_30px_80px_rgba(0,0,0,0.92)] animate-scale-up">
        {bgUrl && (
          <img
            src={bgUrl}
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-20 blur-sm scale-105 pointer-events-none"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#141416] via-[#141416]/90 to-[#141416]/75 pointer-events-none" />

        <div className="relative z-10 p-5 sm:p-7 flex flex-col sm:flex-row items-center gap-6">
          {winner.poster_path && (
            <img
              src={`${IMG_POSTER_URL}${winner.poster_path}`}
              alt={winner.title || winner.name}
              onClick={() => openDetails(winner.id, cleanType)}
              className="w-36 sm:w-44 aspect-[2/3] object-cover rounded-md shadow-2xl border border-white/20 shrink-0 cursor-pointer hover:scale-[1.03] transition-transform"
            />
          )}

          <div className="flex-1 text-center sm:text-left space-y-2.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-amber-400 font-bold text-[11px] uppercase tracking-widest bg-amber-500/10 border border-amber-500/25 px-3 py-1 rounded-full">
              <Trophy className="w-3.5 h-3.5" />
              <span>{labelText}</span>
            </div>

            <h3 className="text-2xl sm:text-3xl font-bold text-white leading-tight line-clamp-2">
              {winner.title || winner.name}
            </h3>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 text-xs font-semibold">
              {winner.vote_average ? (
                <span className="inline-flex items-center gap-1 text-amber-400">
                  <Star className="w-3.5 h-3.5 fill-amber-400 stroke-amber-400" />
                  {Number(winner.vote_average).toFixed(1)}
                </span>
              ) : null}
              {(winner.release_date || winner.first_air_date) && (
                <span className="text-zinc-300">
                  {(winner.release_date || winner.first_air_date).substring(0, 4)}
                </span>
              )}
              <span className="border border-white/30 text-zinc-200 px-1.5 py-0.5 rounded-[2px] text-[10px] uppercase">
                {cleanType === 'movie' ? 'Filme' : 'Série'}
              </span>
            </div>

            <p className="text-zinc-300 text-xs sm:text-sm line-clamp-3 leading-relaxed">
              {winner.overview || 'Pronto para começar a assistir agora mesmo!'}
            </p>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
              {openPlayer && (
                <button
                  type="button"
                  onClick={() => openPlayer(winner.id, cleanType, winner)}
                  className="flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-white/85 text-black font-bold rounded-[4px] text-xs sm:text-sm transition-colors cursor-pointer shadow-lg"
                >
                  <Play className="w-4 h-4 fill-black" />
                  <span>Assistir agora</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openDetails(winner.id, cleanType)}
                className="flex items-center gap-2 px-4 py-2.5 bg-[#2a2a30] hover:bg-[#383840] text-white font-semibold rounded-[4px] text-xs sm:text-sm transition-colors cursor-pointer border border-white/15"
              >
                <Info className="w-4 h-4" />
                <span>Detalhes</span>
              </button>

              <button
                type="button"
                onClick={onReset}
                className="flex items-center gap-2 px-4 py-2.5 bg-transparent hover:bg-white/10 text-zinc-200 font-semibold rounded-[4px] text-xs sm:text-sm transition-colors cursor-pointer border border-white/15"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{resetLabel}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Discover pagination calculations
  const activeDiscoverItems = selectedStudio ? studioMovies : selectedActor ? actorMovies : [];
  const totalDiscoverPages = Math.max(
    1,
    Math.ceil(activeDiscoverItems.length / ITEMS_PER_DISCOVER_PAGE)
  );
  const pagedDiscoverItems = activeDiscoverItems.slice(
    discoverPage * ITEMS_PER_DISCOVER_PAGE,
    (discoverPage + 1) * ITEMS_PER_DISCOVER_PAGE
  );

  // Love pagination calculations (max 4 per screen for zero scroll)
  const LOVE_PER_PAGE = 4;
  const activeLoveList = loveTab === 'sent' ? sentLoveRecommendations : loveRecommendations;
  const totalLovePages = Math.max(1, Math.ceil(activeLoveList.length / LOVE_PER_PAGE));

  useEffect(() => {
    const maxPage = Math.max(0, totalLovePages - 1);
    if (lovePage > maxPage) {
      setLovePage(maxPage);
    }
  }, [totalLovePages, lovePage]);

  const pagedLoveRecs = activeLoveList.slice(
    lovePage * LOVE_PER_PAGE,
    (lovePage + 1) * LOVE_PER_PAGE
  );

  return (
    <div className="min-h-screen xl:h-screen xl:overflow-hidden pt-[68px] px-4 md:px-14 pb-6 flex flex-col bg-[#141414] relative route-transition select-none">
      {showConfetti && <ConfettiExplosion />}

      {/* Ambient Cinema Backdrop behind the Stage */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        {ambientBackdropItem?.backdrop_path && (
          <img
            src={`${IMG_BASE_URL}${ambientBackdropItem.backdrop_path}`}
            alt=""
            className="w-full h-full object-cover opacity-[0.14] scale-105 transition-all duration-700"
          />
        )}
        <div
          className="absolute inset-0 transition-all duration-700"
          style={{
            background: `radial-gradient(circle at 72% 45%, ${
              (featureMeta || activeModeObj).glowHex
            } 0%, rgba(20,20,20,0.92) 55%, #141414 100%)`
          }}
        />
      </div>

      {/* =========================================================================
          COMPACT EDITORIAL TOP BAR (Holds mode-specific header controls!)
         ========================================================================= */}
      <div className="relative z-10 shrink-0 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 mb-3">
        <div className="flex items-center gap-3">
          {activeFeature && (
            <button
              type="button"
              onClick={resetToHub}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] bg-white/10 hover:bg-white hover:text-black text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Central</span>
            </button>
          )}
          <div className="flex items-baseline gap-2.5">
            <span className="font-brand text-2xl sm:text-3xl text-[#E50914] leading-none">
              {featureMeta ? featureMeta.num : 'F'}
            </span>
            <h1 className="font-brand text-2xl sm:text-3xl text-white tracking-wider leading-none">
              {featureMeta ? featureMeta.title : 'CENTRAL DA SORTE'}
            </h1>
          </div>
          {!activeFeature && (
            <span className="hidden lg:inline text-zinc-400 text-xs font-medium pl-1 border-l border-white/15">
              Escolha interativa do catálogo • Zero indecisão
            </span>
          )}
        </div>

        {/* Right Header Area: Context-aware controls */}
        <div className="flex flex-wrap items-center gap-2">
          {!activeFeature && (
            <>
              {activeProfile && (
                <div className="hidden sm:flex items-center gap-2 bg-white/5 border border-white/10 px-2.5 py-1 rounded-full">
                  <img
                    src={activeProfile.avatar}
                    alt={activeProfile.name}
                    className="w-4 h-4 rounded-[2px] object-cover"
                  />
                  <span className="text-[11px] font-semibold text-zinc-200">
                    {activeProfile.name}
                  </span>
                </div>
              )}
              <div className="flex items-center gap-1.5 bg-white/5 border border-white/10 px-3 py-1 rounded-full text-[11px] font-semibold text-zinc-200">
                <Bookmark className="w-3 h-3 text-[#E50914] fill-[#E50914]" />
                <span>Lista: {myListCount}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSurpriseFilter('all');
                  setActiveFeature('surprise');
                  spinSlotMachine('all');
                }}
                className="flex items-center gap-1.5 bg-[#E50914] hover:bg-[#c11119] text-white px-3.5 py-1.5 rounded-[4px] text-xs font-bold transition-colors cursor-pointer shadow-lg"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Sorteio Rápido</span>
              </button>
            </>
          )}

          {/* Surpreenda-me inline filter */}
          {activeFeature === 'surprise' && (
            <div className="flex items-center gap-1 bg-[#1b1b20] p-1 rounded-[4px] border border-white/10">
              {[
                { id: 'movie', label: 'Filmes', icon: Film },
                { id: 'tv', label: 'Séries', icon: Tv },
                { id: 'anime', label: 'Animes', icon: Flame },
                { id: 'all', label: 'Tudo', icon: Shuffle }
              ].map((tab) => {
                const TabIcon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setSurpriseFilter(tab.id);
                      setSlotWinner(null);
                    }}
                    className={`flex items-center gap-1.5 py-1 px-2.5 rounded-[3px] text-xs font-semibold transition-colors cursor-pointer ${
                      surpriseFilter === tab.id
                        ? 'bg-white text-black font-bold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <TabIcon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Roleta inline actions */}
          {activeFeature === 'roulette' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={importFromMyList}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-[4px] border border-white/10 transition-colors cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#E50914]" />
                <span>Importar Minha Lista</span>
              </button>
              <button
                type="button"
                onClick={fillRouletteTrending}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#E50914]/20 hover:bg-[#E50914] text-red-200 hover:text-white text-xs font-semibold rounded-[4px] border border-[#E50914]/40 transition-colors cursor-pointer"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Preencher Em Alta</span>
              </button>
              {rouletteItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setRouletteItems([]);
                    setRouletteWinner(null);
                  }}
                  className="px-2.5 py-1.5 bg-white/5 hover:bg-white/15 text-zinc-300 text-xs font-semibold rounded-[4px] border border-white/10 transition-colors cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
          )}

          {/* Duelo inline action */}
          {activeFeature === 'duelo' && dueloStage !== 'setup' && (
            <button
              type="button"
              onClick={() => {
                setDueloStage('setup');
                setDueloChampion(null);
                setShowConfetti(false);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-[4px] border border-white/15 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Trocar Categoria</span>
            </button>
          )}

          {/* Discover (Estúdios & Atores) inline back + pagination */}
          {activeFeature === 'discover' && (selectedStudio || selectedActor) && (
            <div className="flex items-center gap-2">
              {totalDiscoverPages > 1 && (
                <div className="flex items-center gap-1.5 bg-[#1b1b20] border border-white/10 rounded-[4px] px-2 py-1">
                  <button
                    type="button"
                    disabled={discoverPage === 0}
                    onClick={() => setDiscoverPage((p) => Math.max(0, p - 1))}
                    className="p-1 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-default"
                    aria-label="Página anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-semibold text-zinc-300 px-1">
                    {discoverPage + 1} / {totalDiscoverPages}
                  </span>
                  <button
                    type="button"
                    disabled={discoverPage >= totalDiscoverPages - 1}
                    onClick={() => setDiscoverPage((p) => Math.min(totalDiscoverPages - 1, p + 1))}
                    className="p-1 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-default"
                    aria-label="Próxima página"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedStudio(null);
                  setSelectedActor(null);
                  setDiscoverPage(0);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-[4px] border border-white/15 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Estúdios & Atores</span>
              </button>
            </div>
          )}

          {/* Love inline tabs & pagination */}
          {activeFeature === 'love' && (
            <div className="flex flex-wrap items-center gap-2">
              {(loveTab === 'received' || loveTab === 'sent') && totalLovePages > 1 && (
                <div className="flex items-center gap-1 bg-[#1b1b20] border border-white/10 rounded-[4px] px-2 py-1">
                  <button
                    type="button"
                    disabled={lovePage === 0}
                    onClick={() => setLovePage((p) => Math.max(0, p - 1))}
                    className="p-0.5 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-semibold text-zinc-300 px-1">
                    {lovePage + 1}/{totalLovePages}
                  </span>
                  <button
                    type="button"
                    disabled={lovePage >= totalLovePages - 1}
                    onClick={() => setLovePage((p) => Math.min(totalLovePages - 1, p + 1))}
                    className="p-0.5 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-1 bg-[#1b1b20] p-1 rounded-[4px] border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setLoveTab('received');
                    setLovePage(0);
                  }}
                  className={`py-1 px-3 rounded-[3px] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    loveTab === 'received'
                      ? 'bg-white text-black font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" />
                  <span>Recebidas ({loveRecommendations.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoveTab('sent');
                    setLovePage(0);
                  }}
                  className={`py-1 px-3 rounded-[3px] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    loveTab === 'sent'
                      ? 'bg-white text-black font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <span>Enviadas ({sentLoveRecommendations.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLoveTab('send')}
                  className={`py-1 px-3 rounded-[3px] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    loveTab === 'send'
                      ? 'bg-white text-black font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
          MAIN STAGE: PALCO DA SORTE (BESPOKE SPLIT CONSOLE — ZERO SCROLL)
         ========================================================================= */}
      {!activeFeature && (
        <div className="relative z-10 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-10 items-center pb-2">
          {/* LEFT: Numbered Interactive Cinema Mode Rail */}
          <div className="lg:col-span-5 flex flex-col justify-center gap-2">
            {CONSOLE_MODES.map((mode) => {
              const Icon = mode.icon;
              const isSelected = hoveredModeId === mode.id;
              const badgeCount =
                mode.id === 'love' && receivedLove.length > 0
                  ? `${receivedLove.length} ${receivedLove.length === 1 ? 'nova' : 'novas'}`
                  : mode.id === 'roulette' && myListCount > 0
                  ? `${myListCount} na lista`
                  : null;

              return (
                <div
                  key={mode.id}
                  onMouseEnter={() => setHoveredModeId(mode.id)}
                  onClick={() => enterFeature(mode.id)}
                  className={`group relative flex items-center gap-4 px-4 py-3 xl:py-3.5 rounded-xl border transition-all duration-200 cursor-pointer ${
                    isSelected
                      ? `bg-[#1c1c22] ${mode.border} translate-x-1 shadow-[0_12px_30px_rgba(0,0,0,0.55)]`
                      : 'bg-[#16161a]/80 border-white/10 hover:bg-[#1a1a20] hover:border-white/20'
                  }`}
                >
                  {/* Active Left Accent Bar */}
                  <div
                    className={`w-1 self-stretch rounded-full transition-colors ${
                      isSelected ? 'bg-[#E50914]' : 'bg-white/10 group-hover:bg-white/25'
                    }`}
                  />

                  <span
                    className={`font-brand text-2xl xl:text-3xl leading-none w-7 shrink-0 transition-colors ${
                      isSelected ? 'text-white' : 'text-zinc-600'
                    }`}
                  >
                    {mode.num}
                  </span>

                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                      isSelected
                        ? 'bg-white/10 border-white/20 text-white'
                        : 'bg-black/30 border-white/5 text-zinc-400'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isSelected ? mode.accent : ''}`} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm xl:text-base font-bold text-white truncate">
                        {mode.title}
                      </h3>
                      {badgeCount && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E50914]/20 text-red-200 border border-[#E50914]/40 shrink-0">
                          {badgeCount}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] xl:text-xs text-zinc-400 truncate mt-0.5">
                      {mode.subtitle}
                    </p>
                  </div>

                  <ArrowRight
                    className={`w-4 h-4 shrink-0 transition-all ${
                      isSelected
                        ? 'text-white translate-x-0 opacity-100'
                        : 'text-zinc-500 -translate-x-1 opacity-0 group-hover:opacity-70 group-hover:translate-x-0'
                    }`}
                  />
                </div>
              );
            })}

            {/* Subtle Coming Soon Strip */}
            <div className="flex items-center justify-between px-4 py-2 rounded-lg border border-dashed border-white/10 bg-black/25 text-zinc-500">
              <div className="flex items-center gap-2.5 text-xs">
                <Clock className="w-3.5 h-3.5" />
                <span>Match de Casal • Em breve novos modos</span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/5 border border-white/10">
                Em breve
              </span>
            </div>
          </div>

          {/* RIGHT: Live Morphing Cinema Preview Stage */}
          <div className="lg:col-span-7 h-[390px] sm:h-[440px] xl:h-[510px] rounded-2xl border border-white/15 bg-[#121216]/90 shadow-[0_30px_90px_rgba(0,0,0,0.85)] relative overflow-hidden flex flex-col justify-between p-6 xl:p-8">
            {ambientBackdropItem?.backdrop_path && (
              <img
                src={`${IMG_BASE_URL}${ambientBackdropItem.backdrop_path}`}
                alt=""
                className="absolute inset-0 w-full h-full object-cover opacity-20 scale-105 pointer-events-none transition-all duration-700"
              />
            )}
            <div
              className="absolute inset-0 pointer-events-none transition-all duration-500"
              style={{
                background: `radial-gradient(circle at 50% 42%, ${activeModeObj.glowHex} 0%, rgba(16,16,20,0.88) 65%, #111115 100%)`
              }}
            />

            {/* Top Stage Eyebrow */}
            <div className="relative z-10 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] px-3 py-1 rounded-full bg-white/10 border border-white/15 text-zinc-200">
                <activeModeObj.icon className={`w-3.5 h-3.5 ${activeModeObj.accent}`} />
                <span>
                  {activeModeObj.num} • {activeModeObj.tag}
                </span>
              </span>
              <span className="text-[11px] font-semibold text-zinc-400 hidden sm:inline">
                Palco Interativo FudidoFlix
              </span>
            </div>

            {/* Dynamic Centerpiece per Mode */}
            <div className="relative z-10 flex-1 flex items-center justify-center my-2">
              {hoveredModeId === 'surprise' && (
                <div className="flex items-center justify-center gap-0">
                  {[0, 1, 2].map((idx) => {
                    const posterItem = trendingItems[idx];
                    const rot = idx === 0 ? '-rotate-9 translate-y-2' : idx === 2 ? 'rotate-9 translate-y-2' : 'z-20 -translate-y-2 scale-105';
                    return (
                      <div
                        key={idx}
                        onClick={() => enterFeature('surprise')}
                        className={`w-28 sm:w-32 xl:w-36 aspect-[2/3] rounded-md overflow-hidden border border-white/25 bg-zinc-900 shadow-2xl cursor-pointer transition-all duration-300 hover:scale-110 -mx-2.5 ${rot}`}
                      >
                        {posterItem?.poster_path && (
                          <img
                            src={`${IMG_POSTER_URL}${posterItem.poster_path}`}
                            alt={posterItem.title || posterItem.name}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {hoveredModeId === 'roulette' && (
                <div
                  onClick={() => enterFeature('roulette')}
                  className="flex items-center gap-6 sm:gap-8 cursor-pointer group"
                >
                  <div className="relative w-40 h-40 sm:w-48 sm:h-48 rounded-full border-[5px] border-white/20 shadow-[0_0_50px_rgba(16,185,129,0.25)] overflow-hidden group-hover:scale-105 transition-transform duration-300">
                    <div
                      className="w-full h-full rounded-full animate-spin"
                      style={{
                        animationDuration: '14s',
                        background:
                          'conic-gradient(#E50914 0deg 45deg, #222229 45deg 90deg, #a30d15 90deg 135deg, #17171d 135deg 180deg, #E50914 180deg 225deg, #222229 225deg 270deg, #a30d15 270deg 315deg, #17171d 315deg 360deg)'
                      }}
                    />
                    <div className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-[#141414] border-2 border-amber-400 flex items-center justify-center shadow-lg">
                      <Disc className="w-5 h-5 text-white" />
                    </div>
                  </div>
                  <div className="hidden sm:flex -space-x-6 items-center">
                    {trendingItems.slice(3, 6).map((item, i) => (
                      <img
                        key={item.id}
                        src={`${IMG_POSTER_URL}${item.poster_path}`}
                        alt=""
                        className={`w-20 aspect-[2/3] object-cover rounded-[4px] border border-white/20 shadow-xl ${
                          i === 1 ? '-translate-y-3 z-10' : ''
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}

              {hoveredModeId === 'duelo' && (
                <div
                  onClick={() => enterFeature('duelo')}
                  className="flex items-center justify-center gap-4 sm:gap-7 cursor-pointer group"
                >
                  {trendingItems[0]?.poster_path && (
                    <img
                      src={`${IMG_POSTER_URL}${trendingItems[0].poster_path}`}
                      alt=""
                      className="w-28 sm:w-32 xl:w-36 aspect-[2/3] object-cover rounded-md border border-white/25 shadow-2xl -rotate-3 group-hover:scale-105 transition-transform"
                    />
                  )}
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-gradient-to-br from-[#E50914] to-amber-500 border-2 border-white/40 flex items-center justify-center shadow-[0_0_30px_rgba(245,158,11,0.45)] shrink-0">
                    <span className="font-brand text-xl text-white tracking-wider">VS</span>
                  </div>
                  {trendingItems[1]?.poster_path && (
                    <img
                      src={`${IMG_POSTER_URL}${trendingItems[1].poster_path}`}
                      alt=""
                      className="w-28 sm:w-32 xl:w-36 aspect-[2/3] object-cover rounded-md border border-white/25 shadow-2xl rotate-3 group-hover:scale-105 transition-transform"
                    />
                  )}
                </div>
              )}

              {hoveredModeId === 'discover' && (
                <div
                  onClick={() => enterFeature('discover')}
                  className="grid grid-cols-3 gap-3 w-full max-w-md cursor-pointer"
                >
                  {STUDIO_LIST.slice(0, 6).map((studio) => (
                    <div
                      key={studio.id}
                      className="h-16 sm:h-20 rounded-xl bg-white/5 hover:bg-white/10 border border-white/12 p-3 flex items-center justify-center transition-all hover:-translate-y-0.5"
                    >
                      <img
                        src={studio.logo_path}
                        alt={studio.name}
                        className="max-h-full max-w-full object-contain brightness-0 invert opacity-85"
                      />
                    </div>
                  ))}
                </div>
              )}

              {hoveredModeId === 'love' && (
                <div
                  onClick={() => enterFeature('love')}
                  className="flex items-center gap-5 cursor-pointer group max-w-md"
                >
                  {receivedLove[0] && (receivedLove[0].item?.poster_path || receivedLove[0].poster_path) ? (
                    <img
                      src={`${IMG_POSTER_URL}${
                        receivedLove[0].item?.poster_path || receivedLove[0].poster_path
                      }`}
                      alt=""
                      className="w-28 sm:w-32 aspect-[2/3] object-cover rounded-md border-2 border-rose-400/50 shadow-[0_0_35px_rgba(244,63,94,0.3)] group-hover:scale-105 transition-transform shrink-0"
                    />
                  ) : (
                    <div className="w-28 sm:w-32 aspect-[2/3] rounded-md border border-rose-400/35 bg-rose-500/10 flex flex-col items-center justify-center shrink-0">
                      <Heart className="w-10 h-10 text-rose-400 fill-rose-500/30 mb-2" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-200">
                        Cine Amor
                      </span>
                    </div>
                  )}
                  <div className="space-y-2 text-left">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-300 bg-rose-500/15 border border-rose-500/30 px-2.5 py-1 rounded-full">
                      <Heart className="w-3.5 h-3.5 fill-rose-400" />
                      <span>
                        {receivedLove.length > 0
                          ? `${receivedLove.length} ${
                              receivedLove.length === 1 ? 'recado recebido' : 'recados recebidos'
                            }`
                          : 'Envie um recado especial'}
                      </span>
                    </span>
                    <p className="text-sm text-zinc-200 font-medium leading-relaxed">
                      {receivedLove[0]?.title || receivedLove[0]?.item?.title
                        ? `Última indicação: "${receivedLove[0].title || receivedLove[0].item?.title}"`
                        : 'Compartilhe aquele filme perfeito com um recado carinhoso entre perfis.'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Stage Caption & CTA */}
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-t border-white/10 pt-4">
              <div className="space-y-1 max-w-md">
                <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  {activeModeObj.title}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {activeModeObj.subtitle}
                </p>
              </div>

              <button
                type="button"
                onClick={() => enterFeature(activeModeObj.id)}
                className="flex items-center justify-center gap-2 px-6 py-3 bg-white hover:bg-white/85 text-black font-bold text-sm rounded-[4px] transition-all cursor-pointer shadow-xl active:scale-95 shrink-0"
              >
                <Play className="w-4 h-4 fill-black" />
                <span>{activeModeObj.cta}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          ACTIVE SUB-VIEWS (EVERY SINGLE MODE ZERO-SCROLL ON DESKTOP)
         ========================================================================= */}
      {activeFeature && (
        <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-center overflow-x-hidden overflow-y-auto py-2">
          {/* 1. SURPREENDA-ME */}
          {activeFeature === 'surprise' && (
            <div className="w-full h-full flex flex-col items-center justify-center">
              {!slotWinner ? (
                <div className="w-full max-w-2xl bg-[#18181d]/95 border border-white/15 rounded-2xl p-5 sm:p-6 shadow-2xl flex flex-col items-center">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400 mb-4 bg-amber-500/10 border border-amber-500/25 px-3.5 py-1 rounded-full">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Roleta Cinema • Posters Oficiais</span>
                  </div>

                  {/* 3 Vertical 2:3 Poster Reels + Right Lever */}
                  <div className="relative w-full flex items-center justify-center gap-3 sm:gap-4 p-4 bg-[#0d0d10] border border-white/10 rounded-xl shadow-inner">
                    <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-24 border-y border-[#E50914]/70 bg-[#E50914]/10 pointer-events-none z-10" />

                    {[0, 1, 2].map((reelIndex) => {
                      const pool = trendingItems.filter((i) => i.poster_path);
                      const posterIdx = isSlotSpinning
                        ? (spinTick + reelIndex * 4) % Math.max(1, pool.length)
                        : (reelIndex * 3) % Math.max(1, pool.length);
                      const activePoster = pool[posterIdx];

                      return (
                        <div
                          key={reelIndex}
                          className="w-[100px] sm:w-[130px] xl:w-[148px] aspect-[2/3] rounded-md bg-[#16161b] border border-white/15 overflow-hidden relative shadow-xl"
                        >
                          {activePoster ? (
                            <img
                              src={`${IMG_POSTER_URL}${activePoster.poster_path}`}
                              alt="Slot Reel"
                              className={`w-full h-full object-cover transition-all duration-100 ${
                                isSlotSpinning ? 'blur-[1.5px] scale-105 opacity-95' : 'opacity-90'
                              }`}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Dices className="w-8 h-8 text-zinc-600" />
                            </div>
                          )}
                        </div>
                      );
                    })}

                    <div
                      onClick={() => spinSlotMachine()}
                      className="hidden md:block absolute -right-11 top-1/2 -translate-y-1/2 cursor-pointer z-30 group"
                      title="Puxar alavanca"
                    >
                      <svg width="56" height="140" viewBox="0 0 60 150" className="overflow-visible">
                        <defs>
                          <linearGradient id="metalShaftGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#52525b" />
                            <stop offset="50%" stopColor="#e4e4e7" />
                            <stop offset="100%" stopColor="#3f3f46" />
                          </linearGradient>
                          <radialGradient id="redKnobGrad" cx="35%" cy="35%" r="65%">
                            <stop offset="0%" stopColor="#ff4d4d" />
                            <stop offset="60%" stopColor="#E50914" />
                            <stop offset="100%" stopColor="#7f0000" />
                          </radialGradient>
                        </defs>
                        <circle cx="30" cy="120" r="15" fill="#18181b" stroke="#52525b" strokeWidth="3" />
                        <circle cx="30" cy="120" r="6" fill="#09090b" />
                        <g
                          style={{
                            transformOrigin: '30px 120px',
                            transform: leverPulled ? 'rotate(55deg)' : 'rotate(0deg)',
                            transition: 'transform 350ms cubic-bezier(0.4, 0, 0.2, 1)'
                          }}
                        >
                          <rect x="26" y="24" width="8" height="96" rx="4" fill="url(#metalShaftGrad)" />
                          <circle
                            cx="30"
                            cy="20"
                            r="15"
                            fill="url(#redKnobGrad)"
                            className="group-hover:brightness-110 drop-shadow-[0_4px_12px_rgba(229,9,20,0.85)]"
                          />
                        </g>
                      </svg>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => spinSlotMachine()}
                    disabled={isSlotSpinning}
                    className="mt-5 w-full max-w-xs py-3 bg-[#E50914] hover:bg-[#c11119] text-white font-bold text-sm rounded-[4px] shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50"
                  >
                    {isSlotSpinning ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Sorteando...</span>
                      </>
                    ) : (
                      <>
                        <Dices className="w-4 h-4" />
                        <span>Puxar alavanca</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                renderWinnerCard(
                  slotWinner,
                  'Escolhido pela Sorte',
                  () => {
                    setSlotWinner(null);
                    setShowConfetti(false);
                  },
                  surpriseFilter === 'anime' || surpriseFilter === 'tv' ? 'tv' : 'movie'
                )
              )}
            </div>
          )}

          {/* 2. ROLETA DA SORTE */}
          {activeFeature === 'roulette' && (
            <div className="w-full h-full flex items-center justify-center">
              {rouletteWinner ? (
                renderWinnerCard(
                  rouletteWinner,
                  'Resultado da Roleta!',
                  () => {
                    setRouletteWinner(null);
                    setShowConfetti(false);
                  },
                  rouletteWinner.type || 'movie',
                  'Girar novamente'
                )
              ) : (
                <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  {/* Left: Contender Search + Internal Scroll List */}
                  <div className="lg:col-span-5 h-[360px] xl:h-[440px] flex flex-col bg-[#18181c]/95 border border-white/12 rounded-2xl p-4 shadow-2xl">
                    <div className="relative mb-3 shrink-0">
                      <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={rouletteSearchQuery}
                        onChange={handleRouletteSearch}
                        placeholder="Adicionar filme ou série na roleta..."
                        className="w-full bg-[#24242a] border border-white/15 rounded-[4px] pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-white transition-colors"
                      />

                      {rouletteSearchResults.length > 0 && (
                        <div className="absolute top-full left-0 right-0 z-50 bg-[#1f1f26] border border-white/15 rounded-[4px] mt-1 shadow-2xl divide-y divide-white/10 max-h-52 overflow-y-auto">
                          {rouletteSearchResults.map((res) => (
                            <div
                              key={res.id}
                              onClick={() => addItemToRoulette(res)}
                              className="flex items-center gap-3 p-2 hover:bg-white/10 cursor-pointer transition-colors"
                            >
                              <img
                                src={`${IMG_POSTER_URL}${res.poster_path}`}
                                alt={res.title || res.name}
                                className="w-7 h-10 object-cover rounded-[2px]"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-white truncate">
                                  {res.title || res.name}
                                </p>
                                <p className="text-[10px] text-zinc-400 uppercase">
                                  {res.media_type === 'movie' ? 'Filme' : 'Série'}
                                </p>
                              </div>
                              <Plus className="w-4 h-4 text-[#E50914] shrink-0" />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-2 pr-1">
                      {rouletteItems.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center text-zinc-500 px-4 gap-2">
                          <Disc className="w-8 h-8 opacity-40" />
                          <p className="text-xs leading-relaxed">
                            Busque títulos acima, clique em <strong className="text-zinc-300">Importar Minha Lista</strong> ou em <strong className="text-zinc-300">Preencher Em Alta</strong> no topo.
                          </p>
                        </div>
                      ) : (
                        rouletteItems.map((item, idx) => (
                          <div
                            key={item.id}
                            className="flex items-center gap-3 bg-white/5 border border-white/10 rounded-lg p-2 group hover:bg-white/10 transition-colors"
                          >
                            <span className="text-[11px] font-bold text-zinc-500 w-4 text-center">
                              {idx + 1}
                            </span>
                            {item.poster_path && (
                              <img
                                src={`${IMG_POSTER_URL}${item.poster_path}`}
                                alt=""
                                className="w-7 h-10 object-cover rounded-[2px] shrink-0"
                              />
                            )}
                            <span className="flex-1 text-xs font-semibold text-zinc-100 truncate">
                              {item.title || item.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeItemFromRoulette(item.id)}
                              className="p-1 text-zinc-500 hover:text-white cursor-pointer"
                              aria-label="Remover"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="shrink-0 pt-2.5 mt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-zinc-400">
                      <span>{rouletteItems.length} itens na roleta</span>
                      <span>Mínimo 2 para girar</span>
                    </div>
                  </div>

                  {/* Right: Illuminated Wheel + Spin CTA */}
                  <div className="lg:col-span-7 flex flex-col items-center justify-center gap-4">
                    <div className="relative flex items-center justify-center">
                      {/* Top Pointer */}
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-20">
                        <div className="w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[22px] border-t-amber-400 drop-shadow-[0_4px_10px_rgba(251,191,36,0.65)]" />
                      </div>

                      <div className="p-2 rounded-full bg-gradient-to-b from-white/15 to-white/5 border border-white/15 shadow-[0_25px_70px_rgba(0,0,0,0.9)]">
                        <canvas
                          ref={canvasRef}
                          style={{
                            transform: `rotate(${rouletteRotation}deg)`,
                            transition: `transform ${spinDuration}ms cubic-bezier(0.15, 0.85, 0.25, 1)`
                          }}
                          className="w-[240px] h-[240px] sm:w-[290px] sm:h-[290px] xl:w-[340px] xl:h-[340px] rounded-full block"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={spinRoulette}
                      disabled={isRouletteSpinning}
                      className="px-8 py-3 bg-[#E50914] hover:bg-[#c11119] text-white font-bold text-sm rounded-[4px] shadow-xl transition-all cursor-pointer flex items-center gap-2 active:scale-95 disabled:opacity-50"
                    >
                      {isRouletteSpinning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Girando...</span>
                        </>
                      ) : (
                        <>
                          <Disc className="w-4 h-4" />
                          <span>Girar roleta</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. DUELO 1V1 */}
          {activeFeature === 'duelo' && (
            <div className="w-full h-full flex flex-col items-center justify-center">
              {dueloStage === 'setup' && (
                <div className="w-full max-w-lg bg-[#18181c]/95 border border-white/15 rounded-2xl p-6 shadow-2xl flex flex-col items-center">
                  <div className="w-11 h-11 bg-gradient-to-br from-amber-500 to-red-600 rounded-xl flex items-center justify-center text-white shadow-lg mb-3">
                    <Swords className="w-5 h-5" />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-1">Torneio Mata-Mata 1v1</h3>
                  <p className="text-zinc-400 text-xs text-center mb-5 leading-relaxed">
                    Vote no seu favorito a cada confronto direto até sobrar o campeão da noite.
                  </p>

                  <div className="w-full space-y-3.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5 uppercase tracking-wider">
                        Origem dos Títulos
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#101013] p-1 rounded-[4px] border border-white/10">
                        {[
                          { id: 'movie', label: 'Filmes' },
                          { id: 'tv', label: 'Séries' },
                          { id: 'anime', label: 'Animes' },
                          { id: 'mylist', label: 'Minha Lista' }
                        ].map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setDueloType(cat.id)}
                            className={`py-2 px-2 rounded-[3px] text-xs font-semibold transition-colors cursor-pointer ${
                              dueloType === cat.id
                                ? 'bg-white text-black font-bold'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {dueloType !== 'mylist' && (
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5 uppercase tracking-wider">
                          Tamanho da Chave
                        </label>
                        <div className="grid grid-cols-2 gap-1.5 bg-[#101013] p-1 rounded-[4px] border border-white/10">
                          {[8, 16].map((cnt) => (
                            <button
                              key={cnt}
                              type="button"
                              onClick={() => setDueloCount(cnt)}
                              className={`py-2 rounded-[3px] text-xs font-semibold transition-colors cursor-pointer ${
                                dueloCount === cnt
                                  ? 'bg-white text-black font-bold'
                                  : 'text-zinc-400 hover:text-white'
                              }`}
                            >
                              {cnt} participantes
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={startDueloTournament}
                      disabled={loadingDuelo}
                      className="w-full py-3 bg-[#E50914] hover:bg-[#c11119] text-white font-bold text-sm rounded-[4px] transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 mt-1 shadow-lg"
                    >
                      {loadingDuelo ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Montando chaves...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>Iniciar torneio</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {dueloStage === 'playing' && dueloItems.length >= 2 && (
                <div className="w-full max-w-4xl flex flex-col justify-center">
                  <div className="flex items-center justify-between gap-2 bg-[#18181c]/90 border border-white/10 rounded-xl px-4 py-2 mb-4">
                    <span className="text-xs font-bold text-amber-400 uppercase tracking-widest flex items-center gap-2">
                      <Trophy className="w-4 h-4" />
                      {dueloItems.length === 2
                        ? 'Grande Final'
                        : dueloItems.length === 4
                        ? 'Semifinal'
                        : dueloItems.length === 8
                        ? 'Quartas de Final'
                        : `Oitavas (${dueloItems.length} títulos)`}
                    </span>
                    <span className="text-xs font-semibold text-zinc-300 bg-white/10 px-3 py-0.5 rounded-full">
                      Confronto {Math.floor(matchIndex / 2) + 1} de {dueloItems.length / 2}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-8 relative items-center">
                    <div className="hidden md:flex absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-12 bg-gradient-to-br from-[#E50914] to-amber-500 border-4 border-[#141414] rounded-full items-center justify-center z-30 shadow-2xl">
                      <span className="text-white font-black text-xs">VS</span>
                    </div>

                    {[dueloItems[matchIndex], dueloItems[matchIndex + 1]].map(
                      (contender, idx) =>
                        contender && (
                          <div
                            key={`${contender.id}-${idx}`}
                            onClick={() => handleVoteDuelo(contender)}
                            className="relative overflow-hidden bg-[#18181c] border border-white/15 hover:border-amber-400/70 rounded-2xl p-4 sm:p-5 shadow-2xl hover:-translate-y-0.5 transition-all cursor-pointer group flex flex-col items-center text-center"
                          >
                            {contender.backdrop_path && (
                              <img
                                src={`${IMG_BASE_URL}${contender.backdrop_path}`}
                                alt=""
                                className="absolute inset-0 w-full h-full object-cover opacity-15 group-hover:opacity-25 transition-opacity pointer-events-none"
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-[#141416] via-[#141416]/80 to-transparent pointer-events-none" />

                            <div className="relative z-10 flex flex-col items-center space-y-2.5 w-full">
                              <div className="relative">
                                <img
                                  src={`${IMG_POSTER_URL}${contender.poster_path}`}
                                  alt={contender.title || contender.name}
                                  className="h-[200px] sm:h-[235px] xl:h-[280px] aspect-[2/3] object-cover rounded-md shadow-2xl border border-white/20 group-hover:scale-[1.03] transition-transform"
                                />
                                {contender.vote_average > 0 && (
                                  <div className="absolute top-2 right-2 bg-black/80 px-2 py-0.5 rounded-[3px] text-amber-400 text-xs font-bold flex items-center gap-1">
                                    <Star className="w-3 h-3 fill-amber-400 stroke-amber-400" />
                                    <span>{Number(contender.vote_average).toFixed(1)}</span>
                                  </div>
                                )}
                              </div>

                              <div className="w-full">
                                <h4 className="text-base sm:text-lg font-bold text-white line-clamp-1">
                                  {contender.title || contender.name}
                                </h4>
                                {(contender.release_date || contender.first_air_date) && (
                                  <p className="text-xs text-zinc-400">
                                    {(
                                      contender.release_date || contender.first_air_date
                                    ).substring(0, 4)}
                                  </p>
                                )}
                              </div>

                              <button
                                type="button"
                                className="w-full py-2 bg-white/15 group-hover:bg-white text-white group-hover:text-black font-bold text-xs rounded-[4px] transition-colors cursor-pointer uppercase tracking-wider"
                              >
                                Votar neste
                              </button>
                            </div>
                          </div>
                        )
                    )}
                  </div>
                </div>
              )}

              {dueloStage === 'winner' &&
                dueloChampion &&
                renderWinnerCard(
                  dueloChampion,
                  'Grande Campeão do Torneio!',
                  () => {
                    setDueloStage('setup');
                    setDueloChampion(null);
                    setShowConfetti(false);
                  },
                  dueloChampion.mediaType || (dueloType === 'tv' || dueloType === 'anime' ? 'tv' : 'movie'),
                  'Novo torneio'
                )}
            </div>
          )}

          {/* 4. ESTÚDIOS & ATORES (PAGINATED ZERO-SCROLL BROWSER) */}
          {activeFeature === 'discover' && (
            <div className="w-full h-full flex flex-col justify-center">
              {selectedStudio || selectedActor ? (
                <div className="w-full flex flex-col gap-4">
                  {/* Context Title Strip */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {selectedStudio ? (
                        <div className="w-16 h-10 bg-[#222228] border border-white/15 rounded-[4px] p-1.5 flex items-center justify-center shrink-0">
                          <img
                            src={selectedStudio.logo_path}
                            alt={selectedStudio.name}
                            className="max-h-7 max-w-full object-contain brightness-0 invert"
                          />
                        </div>
                      ) : (
                        selectedActor?.profile_path && (
                          <img
                            src={`${IMG_POSTER_URL}${selectedActor.profile_path}`}
                            alt={selectedActor.name}
                            className="w-11 h-11 object-cover rounded-full border border-white/20 shrink-0"
                          />
                        )
                      )}
                      <div>
                        <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                          <span>{selectedStudio ? selectedStudio.name : selectedActor.name}</span>
                          <span className="bg-white/10 text-zinc-200 px-2.5 py-0.5 rounded-full text-xs font-semibold">
                            {activeDiscoverItems.length} títulos
                          </span>
                        </h3>
                        <p className="text-xs text-zinc-400">
                          {selectedStudio
                            ? 'Produções populares do estúdio (use as setas no topo)'
                            : 'Filmografia principal'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Single Horizontal 6-Poster Page (Zero Vertical Scroll!) */}
                  {(selectedStudio ? loadingStudioMovies : loadingActorMovies) ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                      {Array.from({ length: 6 }).map((_, idx) => (
                        <div
                          key={idx}
                          className="w-full aspect-[2/3] rounded-[4px] bg-zinc-900 skeleton-shimmer border border-white/5"
                        />
                      ))}
                    </div>
                  ) : pagedDiscoverItems.length === 0 ? (
                    <div className="py-16 text-center text-zinc-400 text-sm">
                      Nenhum filme encontrado nesta coleção.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                      {pagedDiscoverItems.map((movie) => (
                        <MediaCard
                          key={movie.id}
                          item={movie}
                          type="movie"
                          variant="portrait"
                          onClick={(id, mediaType) => openDetails(id, mediaType)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="w-full flex flex-col justify-between gap-4 max-w-6xl mx-auto">
                  {/* Top Half: Compact 10 Studios Strip (2x5) */}
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-zinc-300 uppercase tracking-wider mb-2.5">
                      Grandes Estúdios
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      {STUDIO_LIST.map((studio) => (
                        <div
                          key={studio.id}
                          onClick={() => handleSelectStudio(studio)}
                          className={`relative overflow-hidden bg-[#19191f] rounded-xl px-3 py-2 flex flex-col items-center justify-center h-[68px] xl:h-[82px] border border-white/10 hover:-translate-y-0.5 transition-all cursor-pointer group ${studio.glow}`}
                        >
                          <div
                            className={`absolute inset-0 bg-gradient-to-br ${studio.glow} opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none`}
                          />
                          {studio.logo_path && (
                            <img
                              src={studio.logo_path}
                              alt={studio.name}
                              className="relative z-10 max-h-7 xl:max-h-9 max-w-[110px] object-contain brightness-0 invert opacity-80 group-hover:opacity-100 group-hover:scale-105 transition-all"
                              onError={(e) => {
                                e.target.style.display = 'none';
                              }}
                            />
                          )}
                          <span className="relative z-10 text-[10px] font-semibold text-zinc-400 group-hover:text-white mt-1.5 text-center truncate max-w-full">
                            {studio.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bottom Half: 6 Popular / Searched Actors */}
                  <div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-2.5 gap-2">
                      <h3 className="text-xs sm:text-sm font-bold text-zinc-300 uppercase tracking-wider">
                        Astros & Elenco Popular
                      </h3>
                      <div className="relative w-full sm:w-64">
                        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={actorSearchQuery}
                          onChange={handleActorSearch}
                          placeholder="Buscar ator ou atriz..."
                          className="w-full bg-[#1f1f25] border border-white/15 rounded-[4px] pl-8 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-white transition-colors"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
                      {(actorSearchResults.length > 0 ? actorSearchResults : popularActors)
                        .slice(0, 6)
                        .map((actor) => (
                          <div
                            key={actor.id}
                            onClick={() => handleSelectActor(actor)}
                            className="bg-[#18181c] border border-white/10 hover:border-white/35 rounded-xl overflow-hidden hover:-translate-y-0.5 transition-all cursor-pointer group text-center p-2 shadow-lg"
                          >
                            <img
                              src={`${IMG_POSTER_URL}${actor.profile_path}`}
                              alt={actor.name}
                              className="w-full h-[128px] sm:h-[145px] xl:h-[185px] object-cover rounded-md mb-1.5 group-hover:brightness-110 transition-all"
                            />
                            <p className="text-xs font-semibold text-zinc-200 group-hover:text-white truncate">
                              {actor.name}
                            </p>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. INDICAÇÕES DO AMOR (2x2 PAGINATED + 2-COL HORIZONTAL COMPOSER) */}
          {activeFeature === 'love' && (
            <div className="w-full h-full flex flex-col items-center justify-center max-w-5xl mx-auto">
              {loveTab === 'received' || loveTab === 'sent' ? (
                activeLoveList.length === 0 ? (
                  <div className="text-center py-10 px-8 bg-gradient-to-br from-rose-950/30 via-[#18181c] to-[#141416] border border-rose-500/20 rounded-2xl max-w-md mx-auto">
                    <div className="w-12 h-12 bg-rose-500/15 border border-rose-500/30 rounded-full flex items-center justify-center mx-auto mb-3 text-rose-400">
                      <Heart className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-bold text-white mb-1">
                      {loveTab === 'sent'
                        ? 'Nenhuma indicação enviada por este perfil'
                        : 'Nenhuma indicação recebida neste perfil'}
                    </h3>
                    <p className="text-zinc-400 text-xs mb-5 leading-relaxed">
                      {loveTab === 'sent'
                        ? 'Envie um filme ou série com recado especial para aparecer aqui.'
                        : 'Quando alguém recomendar um título para você, ele aparecerá aqui com o recado especial.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setLoveTab('send')}
                      className="px-6 py-2.5 bg-[#E50914] hover:bg-[#c11119] text-white font-bold text-xs rounded-[4px] transition-colors cursor-pointer"
                    >
                      Enviar indicação agora
                    </button>
                  </div>
                ) : (
                  <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4">
                    {pagedLoveRecs.map((rec) => {
                      const recMedia = rec.item || rec;
                      const recType =
                        recMedia.type === 'tv' || recMedia.media_type === 'tv' ? 'tv' : 'movie';
                      const posterPath = recMedia.poster_path || recMedia.backdrop_path;

                      return (
                        <div
                          key={rec.uniqueId || rec.id}
                          className="bg-gradient-to-br from-rose-950/25 via-[#18181c] to-[#141416] border border-rose-500/25 rounded-xl p-3.5 flex gap-4 relative group shadow-xl"
                        >
                          {posterPath && (
                            <img
                              src={`${IMG_POSTER_URL}${posterPath}`}
                              alt={recMedia.title || recMedia.name}
                              onClick={() => openDetails(recMedia.id, recType)}
                              className="w-24 sm:w-28 aspect-[2/3] object-cover rounded-md border border-white/15 shrink-0 shadow-lg cursor-pointer hover:scale-[1.03] transition-transform"
                            />
                          )}

                          <div className="flex-1 flex flex-col justify-between min-w-0">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-rose-200 flex items-center gap-1 bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 rounded-full truncate">
                                  <Heart className="w-3 h-3 fill-rose-400 text-rose-400 shrink-0" />
                                  {loveTab === 'sent'
                                    ? `Para: ${rec.targetProfileName || 'Todos'}`
                                    : `De: ${rec.senderName || 'Meu amor'}`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLoveRec(rec.uniqueId || rec.id)}
                                  className="text-zinc-500 hover:text-white transition-colors p-1 cursor-pointer shrink-0"
                                  title="Remover"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>

                              <h4 className="text-base font-bold text-white mt-2 truncate">
                                {recMedia.title || recMedia.name}
                              </h4>

                              {rec.message && (
                                <div className="mt-1.5 bg-black/35 border border-rose-500/15 rounded-md p-2 text-xs text-rose-100/90 italic flex items-start gap-2">
                                  <MessageCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                                  <p className="line-clamp-2">"{rec.message}"</p>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2 mt-2.5">
                              {openPlayer && (
                                <button
                                  type="button"
                                  onClick={() => openPlayer(recMedia.id, recType, recMedia)}
                                  className="flex-1 py-1.5 bg-white hover:bg-white/85 text-black font-bold text-xs rounded-[4px] transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                                >
                                  <Play className="w-3.5 h-3.5 fill-black" />
                                  <span>Assistir</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openDetails(recMedia.id, recType)}
                                className="flex-1 py-1.5 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs rounded-[4px] border border-white/15 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                              >
                                <Info className="w-3.5 h-3.5" />
                                <span>Detalhes</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                /* 2-Column Horizontal Compose Screen — Zero Scroll */
                <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  {/* Left: Search & Selected 2:3 Poster Preview */}
                  <div className="lg:col-span-5 bg-[#18181c]/95 border border-white/15 rounded-2xl p-4 flex flex-col justify-between shadow-2xl">
                    <div className="relative">
                      <label className="block text-[11px] font-semibold text-zinc-400 mb-1 uppercase tracking-wider">
                        1. Escolher filme ou série
                      </label>
                      <div className="relative">
                        <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={loveSearchQuery}
                          onChange={handleLoveSearch}
                          placeholder="Buscar título..."
                          className="w-full bg-[#24242a] border border-white/15 rounded-[4px] pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-white transition-colors"
                        />
                      </div>

                      {loveSearchResults.length > 0 && (
                        <div className="absolute top-full left-0 right-0 z-50 bg-[#1f1f26] border border-white/15 rounded-[4px] mt-1 shadow-2xl divide-y divide-white/10 max-h-48 overflow-y-auto">
                          {loveSearchResults.map((res) => (
                            <div
                              key={res.id}
                              onClick={() => {
                                setSelectedLoveItem(res);
                                setLoveSearchResults([]);
                                setLoveSearchQuery(res.title || res.name);
                              }}
                              className="flex items-center gap-3 p-2 hover:bg-white/10 cursor-pointer transition-colors"
                            >
                              <img
                                src={`${IMG_POSTER_URL}${res.poster_path}`}
                                alt={res.title || res.name}
                                className="w-7 h-10 object-cover rounded-[2px]"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-white truncate">
                                  {res.title || res.name}
                                </p>
                                <p className="text-[10px] text-zinc-400">
                                  {(res.release_date || res.first_air_date || '').substring(0, 4)}
                                </p>
                              </div>
                              <span className="text-[11px] font-bold text-[#E50914]">Escolher</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 flex flex-col items-center justify-center py-3">
                      {selectedLoveItem ? (
                        <div className="flex flex-col items-center text-center gap-2">
                          <img
                            src={`${IMG_POSTER_URL}${selectedLoveItem.poster_path}`}
                            alt={selectedLoveItem.title || selectedLoveItem.name}
                            className="h-[195px] xl:h-[235px] aspect-[2/3] object-cover rounded-md border border-rose-400/50 shadow-2xl"
                          />
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white truncate max-w-[200px]">
                              {selectedLoveItem.title || selectedLoveItem.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedLoveItem(null)}
                              className="text-[11px] text-rose-300 hover:text-white underline cursor-pointer"
                            >
                              Trocar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="h-[195px] xl:h-[235px] aspect-[2/3] rounded-md border-2 border-dashed border-white/15 bg-black/25 flex flex-col items-center justify-center p-4 text-center text-zinc-500 gap-2">
                          <Film className="w-7 h-7 opacity-50" />
                          <span className="text-[11px] leading-snug">
                            O pôster oficial aparecerá aqui
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Recipient, Nickname, Message, Submit */}
                  <div className="lg:col-span-7 bg-[#18181c]/95 border border-white/15 rounded-2xl p-5 flex flex-col justify-between gap-3 shadow-2xl">
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-rose-400" />
                        <span>2. Para qual perfil?</span>
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {otherProfiles.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setTargetProfileName(p.name)}
                            className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold transition-colors cursor-pointer border ${
                              targetProfileName === p.name
                                ? 'bg-white text-black border-white font-bold'
                                : 'bg-[#24242a] text-zinc-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {p.name}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setTargetProfileName('Todos')}
                          className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold transition-colors cursor-pointer border ${
                            targetProfileName === 'Todos'
                              ? 'bg-white text-black border-white font-bold'
                              : 'bg-[#24242a] text-zinc-300 border-white/10 hover:text-white'
                          }`}
                        >
                          Todos
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-400 mb-1 uppercase tracking-wider">
                        3. Seu apelido
                      </label>
                      <input
                        type="text"
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        placeholder={activeProfile?.name || 'Digite seu apelido...'}
                        className="w-full bg-[#24242a] border border-white/15 rounded-[4px] px-3 py-1.5 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-white transition-colors mb-1.5"
                      />
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {ROMANTIC_SUGGESTIONS.map((opt) => (
                          <button
                            key={`sug_${opt}`}
                            type="button"
                            onClick={() => setSenderName(opt)}
                            className={`shrink-0 px-2 py-0.5 rounded-[3px] text-[11px] font-medium transition-colors cursor-pointer border ${
                              senderName === opt
                                ? 'bg-white text-black border-white font-bold'
                                : 'bg-[#24242a] text-zinc-400 border-white/10 hover:text-white'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-400 mb-1 uppercase tracking-wider">
                        4. Recado especial
                      </label>
                      <textarea
                        value={loveNote}
                        onChange={(e) => setLoveNote(e.target.value)}
                        placeholder="Escreva por que esse título combina com vocês..."
                        rows={2}
                        className="w-full bg-[#24242a] border border-white/15 rounded-[4px] p-2.5 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-white transition-colors resize-none"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleSendLoveRecommendation}
                      className="w-full py-2.5 bg-[#E50914] hover:bg-[#c11119] text-white font-bold text-xs sm:text-sm rounded-[4px] transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-lg"
                    >
                      <Heart className="w-4 h-4 fill-white" />
                      <span>Enviar para "{targetProfileName || 'Todos'}"</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

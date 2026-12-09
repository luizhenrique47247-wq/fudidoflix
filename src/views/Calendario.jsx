import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  CalendarDays,
  CalendarRange,
  Play,
  Info,
  Bell,
  BellRing,
  Star,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Film,
  Tv,
  Sparkles,
  Rows3
} from 'lucide-react';
import { IMG_BASE_URL, IMG_POSTER_URL } from '../services/api';
import * as Storage from '../services/storageService';
import {
  MONTH_NAMES_PT,
  fetchRealCalendarSchedule,
  toLocalDateKey,
  getDateParts,
  formatDayHeading,
  formatShortDate,
  formatCountdown,
  diffDaysFromToday
} from '../services/calendarService';
import { showToast } from '../components/ToastContainer';

const FILTERS = [
  { id: 'all', label: 'Tudo' },
  { id: 'mine', label: 'Minhas séries' },
  { id: 'episode', label: 'Episódios' },
  { id: 'movie', label: 'Filmes HD' },
  { id: 'anime', label: 'Animes' }
];

export default function Calendario({ openDetails, openPlayer }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'mine' | 'episode' | 'movie' | 'anime'
  const [viewMode, setViewMode] = useState('agenda'); // 'agenda' | 'month'
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDateKey, setSelectedDateKey] = useState(() => toLocalDateKey(new Date()));
  const [, setListRevision] = useState(0);

  const dayPanelRef = useRef(null);

  const loadSchedule = useCallback(async (isCancelled = () => false) => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetchRealCalendarSchedule();
      if (isCancelled()) return;
      setItems(res?.items || []);
    } catch (err) {
      if (!isCancelled()) {
        console.error('Erro ao carregar Estreias:', err);
        setLoadError(true);
      }
    } finally {
      if (!isCancelled()) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadSchedule(() => cancelled);

    const handleStorageUpdate = () => setListRevision((r) => r + 1);
    window.addEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
    window.addEventListener('storage', handleStorageUpdate);

    return () => {
      cancelled = true;
      window.removeEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
    };
  }, [loadSchedule]);

  const trackedCount = useMemo(() => items.filter((i) => i.isTracked).length, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (activeFilter === 'mine') return item.isTracked;
      if (activeFilter === 'episode') return item.mediaType === 'tv' && !item.isAnime;
      if (activeFilter === 'movie') return item.mediaType === 'movie';
      if (activeFilter === 'anime') return item.isAnime;
      return true;
    });
  }, [items, activeFilter]);

  // Top 5 upcoming releases shown in the Cinematic Spotlight right at the top
  const spotlightList = useMemo(() => {
    const upcoming = filteredItems.filter((item) => item.diffDays >= 0);
    const pool =
      upcoming.length > 0
        ? upcoming
        : [...filteredItems].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    return pool.slice(0, 5);
  }, [filteredItems]);

  useEffect(() => {
    setSpotlightIndex(0);
  }, [activeFilter, items.length]);

  useEffect(() => {
    if (spotlightList.length <= 1 || viewMode !== 'agenda') return;
    const timer = setInterval(() => {
      setSpotlightIndex((prev) => (prev + 1) % spotlightList.length);
    }, 8500);
    return () => clearInterval(timer);
  }, [spotlightList.length, viewMode]);

  const spotlightItem = spotlightList[spotlightIndex] || spotlightList[0] || null;

  // Upcoming next 21 days (grouped chronologically by local date) — FIRST in Agenda
  const upcomingDayGroups = useMemo(() => {
    const soon = filteredItems.filter((item) => item.diffDays >= 0 && item.diffDays <= 21);
    const groups = new Map();
    soon.forEach((item) => {
      if (!groups.has(item.dateKey)) groups.set(item.dateKey, []);
      groups.get(item.dateKey).push(item);
    });
    return Array.from(groups.entries()).map(([dateKey, entries]) => ({
      dateKey,
      parts: getDateParts(dateKey),
      countdown: formatCountdown(dateKey),
      isToday: entries[0]?.diffDays === 0,
      entries
    }));
  }, [filteredItems]);

  // Already aired in the last 14 days — Ready to watch
  const recentAired = useMemo(
    () =>
      filteredItems
        .filter((item) => item.diffDays < 0)
        .sort((a, b) => {
          if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
          if (a.isTracked !== b.isTracked) return a.isTracked ? -1 : 1;
          return (b.popularity || 0) - (a.popularity || 0);
        }),
    [filteredItems]
  );

  // Further ahead (> 21 days) — Clean 2:3 Poster Grid
  const upcomingLater = useMemo(
    () => filteredItems.filter((item) => item.diffDays > 21),
    [filteredItems]
  );

  const itemsByDateKey = useMemo(() => {
    const map = new Map();
    filteredItems.forEach((item) => {
      if (!map.has(item.dateKey)) map.set(item.dateKey, []);
      map.get(item.dateKey).push(item);
    });
    return map;
  }, [filteredItems]);

  // Keep selectedDateKey meaningful in Month view
  useEffect(() => {
    if (viewMode !== 'month') return;
    const year = currentMonth.getFullYear();
    const monthPrefix = `${year}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}-`;
    if (selectedDateKey?.startsWith(monthPrefix) && itemsByDateKey.has(selectedDateKey)) return;

    const todayKey = toLocalDateKey(new Date());
    if (todayKey.startsWith(monthPrefix)) {
      setSelectedDateKey(todayKey);
      return;
    }

    const firstInMonth = Array.from(itemsByDateKey.keys()).find((k) => k.startsWith(monthPrefix));
    setSelectedDateKey(firstInMonth || `${monthPrefix}01`);
  }, [viewMode, currentMonth, itemsByDateKey, selectedDateKey]);

  const handleToggleNotifyList = (e, item) => {
    e?.stopPropagation?.();
    const alreadyInList = Storage.isItemInMyList(item.id, item.mediaType);
    if (alreadyInList) {
      Storage.removeFromMyList(item.id, item.mediaType);
      showToast('Removido da Minha Lista', 'info');
    } else {
      Storage.saveToMyList({
        id: item.id,
        type: item.mediaType,
        title: item.title,
        poster_path: item.poster_path,
        backdrop_path: item.backdrop_path || '',
        vote_average: item.vote_average ?? null,
        release_date: item.dateKey,
        media_type: item.mediaType
      });
      showToast('Adicionado à Minha Lista! Vamos te avisar quando sair.', 'success');
    }
    setListRevision((r) => r + 1);
  };

  const handleWatchItem = (e, item) => {
    e?.stopPropagation?.();
    if (!openPlayer) return;
    openPlayer(
      item.id,
      item.mediaType,
      item.mediaType === 'tv' ? item.season || 1 : null,
      item.mediaType === 'tv' ? item.episode || 1 : null,
      {
        id: item.id,
        title: item.title,
        name: item.title,
        poster_path: item.poster_path,
        backdrop_path: item.backdrop_path,
        vote_average: item.vote_average,
        release_date: item.dateKey
      }
    );
  };

  const renderLandscapeEditorialRow = (item) => {
    const inList = Storage.isItemInMyList(item.id, item.mediaType);
    const thumbPath = item.still_path || item.backdrop_path || item.poster_path;
    const isEp = item.mediaType === 'tv' && item.season && item.episode;

    return (
      <article
        key={item.entryKey}
        onClick={() => openDetails?.(item.id, item.mediaType)}
        className="group relative flex flex-col sm:flex-row gap-4 sm:gap-5 py-3.5 sm:px-3 -mx-0 sm:-mx-3 rounded-xl hover:bg-white/[0.04] transition-colors cursor-pointer"
      >
        {/* 16:9 Clean Cinema Frame */}
        <div className="relative w-full sm:w-56 md:w-64 aspect-video rounded-lg overflow-hidden bg-zinc-900 shrink-0 shadow-lg">
          {thumbPath ? (
            <img
              src={`${IMG_POSTER_URL}${thumbPath}`}
              alt={item.title}
              className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-zinc-700">
              <Film className="w-7 h-7" />
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25 pointer-events-none" />

          {item.isTracked && (
            <span
              className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/75 backdrop-blur-md text-[10px] font-bold text-amber-300"
              title="Na sua lista ou em andamento"
            >
              <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
              Sua lista
            </span>
          )}

          {isEp && (
            <span className="absolute bottom-2 left-2 text-[11px] font-extrabold tracking-wide text-white bg-black/75 backdrop-blur-md px-2 py-0.5 rounded-[4px] tabular-nums">
              T{item.season} · E{String(item.episode).padStart(2, '0')}
            </span>
          )}

          {item.playable && openPlayer && (
            <button
              type="button"
              onClick={(e) => handleWatchItem(e, item)}
              className="absolute inset-0 m-auto w-11 h-11 rounded-full bg-white/90 hover:bg-white text-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-2xl cursor-pointer scale-90 group-hover:scale-100"
              aria-label={`Assistir ${item.title}`}
            >
              <Play className="w-5 h-5 fill-black ml-0.5" />
            </button>
          )}
        </div>

        {/* Clean Editorial Metadata & Actions */}
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400 mb-1">
              <span className="inline-flex items-center gap-1 font-semibold text-zinc-200">
                {item.isAnime ? (
                  <Sparkles className="w-3 h-3 text-amber-400" />
                ) : item.mediaType === 'movie' ? (
                  <Film className="w-3 h-3 text-sky-400" />
                ) : (
                  <Tv className="w-3 h-3 text-[#E50914]" />
                )}
                {item.releaseTag}
              </span>
              {item.vote_average > 0 && (
                <>
                  <span className="text-zinc-600">•</span>
                  <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                    <Star className="w-3 h-3 fill-amber-400" />
                    {Number(item.vote_average).toFixed(1)}
                  </span>
                </>
              )}
              <span className="text-zinc-600">•</span>
              <span
                className={`font-semibold ${
                  item.diffDays === 0
                    ? 'text-emerald-400'
                    : item.diffDays > 0
                    ? 'text-zinc-300'
                    : 'text-zinc-400'
                }`}
              >
                {formatShortDate(item.dateKey)} ({formatCountdown(item.dateKey)})
              </span>
            </div>

            <h3 className="text-base sm:text-lg font-bold text-white leading-snug truncate">
              {item.title}
            </h3>

            {item.episodeName && (
              <p className="text-xs sm:text-sm font-medium text-zinc-300 truncate mt-0.5">
                {item.episodeName}
              </p>
            )}

            {item.overview && (
              <p className="text-xs sm:text-[13px] text-zinc-400 line-clamp-2 mt-1.5 leading-relaxed max-w-2xl">
                {item.overview}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {item.playable && openPlayer ? (
              <button
                type="button"
                onClick={(e) => handleWatchItem(e, item)}
                className="px-4 py-1.5 bg-white hover:bg-zinc-200 text-black font-bold text-xs rounded-[4px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-black" />
                <span>
                  {isEp
                    ? `Assistir T${item.season}·E${String(item.episode).padStart(2, '0')}`
                    : 'Assistir agora'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => handleToggleNotifyList(e, item)}
                className={`px-4 py-1.5 font-bold text-xs rounded-[4px] inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  inList
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300'
                    : 'bg-white hover:bg-zinc-200 text-black'
                }`}
              >
                {inList ? (
                  <>
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Lembrando você</span>
                  </>
                ) : (
                  <>
                    <Bell className="w-3.5 h-3.5" />
                    <span>Me avise</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openDetails?.(item.id, item.mediaType);
              }}
              className="px-3.5 py-1.5 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs rounded-[4px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" />
              <span>Detalhes</span>
            </button>

            {item.playable && (
              <button
                type="button"
                onClick={(e) => handleToggleNotifyList(e, item)}
                className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  inList
                    ? 'text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25'
                    : 'text-zinc-300 hover:text-white bg-white/5 hover:bg-white/10'
                }`}
              >
                {inList ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                <span>{inList ? 'Na lista' : 'Salvar'}</span>
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  // Monthly grid computation ("Mês" view kept faithful)
  const year = currentMonth.getFullYear();
  const monthIdx = currentMonth.getMonth();
  const firstDayOffset = new Date(year, monthIdx, 1).getDay();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const todayKey = toLocalDateKey(new Date());

  const calendarCells = [];
  for (let i = 0; i < firstDayOffset; i += 1) {
    calendarCells.push({ empty: true, id: `pad-${i}` });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const key = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    calendarCells.push({
      empty: false,
      day: d,
      dateKey: key,
      isToday: key === todayKey,
      entries: itemsByDateKey.get(key) || []
    });
  }

  const selectedDayEntries = itemsByDateKey.get(selectedDateKey) || [];
  const spotlightBackdrop = spotlightItem?.backdrop_path || spotlightItem?.poster_path;
  const spotlightInList = spotlightItem
    ? Storage.isItemInMyList(spotlightItem.id, spotlightItem.mediaType)
    : false;

  return (
    <div className="route-transition select-none min-h-screen bg-[#141414] pb-24">
      {/* =====================================================================
          TOP CINEMATIC SPOTLIGHT — PRÓXIMOS LANÇAMENTOS LOGO DE CARA
         ===================================================================== */}
      {!loading && spotlightItem ? (
        <section className="relative w-full min-h-[430px] md:min-h-[490px] pt-24 pb-8 px-4 md:px-14 flex flex-col justify-end overflow-hidden bg-black">
          {spotlightBackdrop && (
            <img
              key={`spot-bg-${spotlightItem.entryKey}`}
              src={`${IMG_BASE_URL}${spotlightBackdrop}`}
              alt={spotlightItem.title}
              className="absolute inset-0 w-full h-full object-cover object-top opacity-65 transition-opacity duration-700 animate-fade-in"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/75 to-[#141414]/35 pointer-events-none" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/35 to-black/70 pointer-events-none" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            {/* Left: Featured Upcoming Launch */}
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="px-2.5 py-1 rounded-[3px] bg-[#E50914] text-white text-[10px] font-black uppercase tracking-[0.18em]">
                  {spotlightItem.diffDays === 0
                    ? 'Estreia Hoje'
                    : spotlightItem.diffDays > 0
                    ? `Próximo Lançamento • ${formatCountdown(spotlightItem.dateKey)}`
                    : `Saiu ${formatCountdown(spotlightItem.dateKey)}`}
                </span>
                <span className="text-xs font-semibold text-zinc-200 bg-black/55 backdrop-blur-md px-2.5 py-1 rounded-[3px]">
                  {formatDayHeading(spotlightItem.dateKey)}
                </span>
                <span className="text-xs font-semibold text-zinc-300">
                  • {spotlightItem.releaseTag}
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight leading-[1.08] drop-shadow-xl">
                {spotlightItem.title}
              </h1>

              {spotlightItem.mediaType === 'tv' && spotlightItem.season && spotlightItem.episode && (
                <p className="text-sm sm:text-base font-semibold text-zinc-200 mt-2">
                  Temporada {spotlightItem.season} · Episódio{' '}
                  {String(spotlightItem.episode).padStart(2, '0')}
                  {spotlightItem.episodeName ? ` — ${spotlightItem.episodeName}` : ''}
                </p>
              )}

              {spotlightItem.overview && (
                <p className="text-xs sm:text-sm text-zinc-300/95 line-clamp-2 max-w-xl mt-2.5 leading-relaxed">
                  {spotlightItem.overview}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3 mt-5">
                {spotlightItem.playable && openPlayer ? (
                  <button
                    type="button"
                    onClick={(e) => handleWatchItem(e, spotlightItem)}
                    className="px-6 py-2.5 bg-white hover:bg-zinc-200 text-black font-bold text-sm rounded-[4px] inline-flex items-center gap-2 transition-colors cursor-pointer shadow-xl"
                  >
                    <Play className="w-4 h-4 fill-black" />
                    <span>Assistir agora</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => handleToggleNotifyList(e, spotlightItem)}
                    className={`px-6 py-2.5 font-bold text-sm rounded-[4px] inline-flex items-center gap-2 transition-colors cursor-pointer shadow-xl ${
                      spotlightInList
                        ? 'bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-400/40'
                        : 'bg-white hover:bg-zinc-200 text-black'
                    }`}
                  >
                    {spotlightInList ? (
                      <>
                        <BellRing className="w-4 h-4" />
                        <span>Lembrete ativado</span>
                      </>
                    ) : (
                      <>
                        <Bell className="w-4 h-4" />
                        <span>Me avise na estreia</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openDetails?.(spotlightItem.id, spotlightItem.mediaType)}
                  className="px-5 py-2.5 bg-white/15 hover:bg-white/25 text-white font-semibold text-sm rounded-[4px] backdrop-blur-md inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Info className="w-4 h-4" />
                  <span>Mais informações</span>
                </button>
              </div>
            </div>

            {/* Right: Next Upcoming Days Mini Selector Strip */}
            {spotlightList.length > 1 && (
              <div className="lg:max-w-md w-full">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400 mb-2">
                  Vem aí nos próximos dias
                </p>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {spotlightList.map((entry, idx) => {
                    const isSelected = idx === spotlightIndex;
                    const poster = entry.poster_path || entry.backdrop_path;
                    return (
                      <button
                        key={`spot-pill-${entry.entryKey}`}
                        type="button"
                        onClick={() => setSpotlightIndex(idx)}
                        className={`shrink-0 flex items-center gap-2.5 p-1.5 pr-3 rounded-lg transition-all cursor-pointer text-left backdrop-blur-md border ${
                          isSelected
                            ? 'bg-white/20 border-white/60 shadow-lg'
                            : 'bg-black/50 hover:bg-white/10 border-white/10 opacity-80 hover:opacity-100'
                        }`}
                      >
                        {poster && (
                          <img
                            src={`${IMG_POSTER_URL}${poster}`}
                            alt={entry.title}
                            className="w-9 aspect-[2/3] object-cover rounded-[3px] shrink-0"
                          />
                        )}
                        <div className="min-w-0 max-w-[125px]">
                          <span className="block text-[10px] font-extrabold text-[#E50914] uppercase">
                            {formatShortDate(entry.dateKey)}
                          </span>
                          <span className="block text-xs font-bold text-white truncate">
                            {entry.title}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <div className="pt-24 px-4 md:px-14 pb-4">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#E50914] font-bold mb-1">
            Calendário Real TMDB
          </p>
          <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
            Estreias &amp; Próximos Episódios
          </h1>
        </div>
      )}

      {/* =====================================================================
          CONTROL BAR: FILTERS + AGENDA/MÊS TOGGLE
         ===================================================================== */}
      <div className="px-4 md:px-14 pt-4 pb-6 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {FILTERS.map((f) => {
            const isActive = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFilter(f.id)}
                className={`shrink-0 px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer border flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-white text-black border-white font-bold'
                    : 'bg-white/[0.06] hover:bg-white/10 text-zinc-300 hover:text-white border-white/10'
                }`}
              >
                {f.id === 'mine' && (
                  <Star
                    className={`w-3.5 h-3.5 ${
                      isActive ? 'text-[#E50914] fill-[#E50914]' : 'text-amber-400 fill-amber-400'
                    }`}
                  />
                )}
                <span>{f.label}</span>
                {f.id === 'mine' && trackedCount > 0 && (
                  <span
                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full leading-none ${
                      isActive ? 'bg-black/15 text-black' : 'bg-white/15 text-white'
                    }`}
                  >
                    {trackedCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto">
          <div className="flex items-center bg-black/50 p-1 rounded-[4px] border border-white/15">
            <button
              type="button"
              onClick={() => setViewMode('agenda')}
              className={`px-3.5 py-1.5 rounded-[3px] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'agenda'
                  ? 'bg-white text-black font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Rows3 className="w-3.5 h-3.5" />
              <span>Agenda</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-3.5 py-1.5 rounded-[3px] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'month'
                  ? 'bg-white text-black font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5" />
              <span>Mês</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadSchedule()}
            disabled={loading}
            className="p-2 rounded-[4px] bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white border border-white/10 transition-colors cursor-pointer disabled:opacity-50"
            title="Atualizar datas"
            aria-label="Atualizar datas"
          >
            <RotateCcw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* =====================================================================
          MAIN CONTENT
         ===================================================================== */}
      <div className="px-4 md:px-14 pt-8">
        {loading ? (
          <div className="space-y-6">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex flex-col sm:flex-row gap-5">
                <div className="w-24 h-16 rounded bg-zinc-900 skeleton-shimmer shrink-0" />
                <div className="flex-1 h-36 rounded-xl bg-zinc-900 skeleton-shimmer" />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-zinc-300 text-sm mb-4">
              Não foi possível carregar as estreias agora.
            </p>
            <button
              type="button"
              onClick={() => loadSchedule()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-zinc-200 text-black font-bold text-xs rounded-[4px] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Tentar novamente</span>
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center bg-white/[0.03] border border-white/10 rounded-2xl px-6 max-w-lg mx-auto">
            <CalendarDays className="w-10 h-10 text-zinc-500 mb-3" />
            <h3 className="text-lg font-bold text-white mb-1.5">
              {activeFilter === 'mine'
                ? 'Nenhuma estreia próxima nas suas séries'
                : 'Nenhum lançamento encontrado neste filtro'}
            </h3>
            <p className="text-zinc-400 text-xs sm:text-sm mb-5 leading-relaxed">
              {activeFilter === 'mine'
                ? 'Salve séries ou filmes futuros na sua Minha Lista para acompanhar os próximos lançamentos aqui.'
                : 'Tente trocar o filtro acima para ver todas as estreias e episódios da semana.'}
            </p>
            {activeFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className="px-5 py-2 bg-white hover:bg-zinc-200 text-black font-bold text-xs rounded-[4px] cursor-pointer"
              >
                Ver todas as estreias
              </button>
            )}
          </div>
        ) : viewMode === 'agenda' ? (
          <div className="space-y-14">
            {/* 1. PRÓXIMOS DIAS — Editorial Netflix Timeline (Logo abaixo do topo) */}
            {upcomingDayGroups.length > 0 && (
              <section>
                <div className="mb-6">
                  <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                    Próximos dias
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                    Agenda dia a dia do que estreia hoje e nas próximas semanas.
                  </p>
                </div>

                <div className="divide-y divide-white/10">
                  {upcomingDayGroups.map((group) => (
                    <div
                      key={group.dateKey}
                      className="py-6 first:pt-0 flex flex-col md:flex-row gap-4 md:gap-8"
                    >
                      {/* Sticky Editorial Left Date Column */}
                      <div className="md:w-32 shrink-0">
                        <div className="md:sticky md:top-24 flex md:flex-col items-baseline md:items-start gap-2.5 md:gap-0.5">
                          <span
                            className={`text-[11px] font-black uppercase tracking-[0.2em] ${
                              group.isToday ? 'text-emerald-400' : 'text-[#E50914]'
                            }`}
                          >
                            {group.parts.monthAbbr}
                          </span>
                          <span className="text-3xl sm:text-4xl font-black text-white leading-none tabular-nums">
                            {group.parts.dayNum}
                          </span>
                          <span className="text-xs font-semibold text-zinc-300 md:mt-1">
                            {group.parts.weekdayFull}
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              group.isToday ? 'text-emerald-400' : 'text-zinc-500'
                            }`}
                          >
                            {group.countdown}
                          </span>
                        </div>
                      </div>

                      {/* Day's Landscape Editorial Releases */}
                      <div className="flex-1 min-w-0 divide-y divide-white/5">
                        {group.entries.map((item) => renderLandscapeEditorialRow(item))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 2. JÁ DISPONÍVEL — Saiu nos últimos dias */}
            {recentAired.length > 0 && (
              <section>
                <div className="flex items-end justify-between gap-4 mb-5">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      Acabou de sair • Pronto para assistir
                    </h2>
                    <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                      Episódios e filmes lançados nos últimos dias.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-zinc-400 shrink-0">
                    {recentAired.length} {recentAired.length === 1 ? 'título' : 'títulos'}
                  </span>
                </div>

                <div className="divide-y divide-white/10">
                  {recentAired.map((item) => renderLandscapeEditorialRow(item))}
                </div>
              </section>
            )}

            {/* 3. MAIS ADIANTE (> 21 dias) — Clean 2:3 Poster Grid */}
            {upcomingLater.length > 0 && (
              <section>
                <div className="mb-5">
                  <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                    Vem aí nos próximos meses
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                    Lançamentos futuros confirmados para adicionar à sua lista.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
                  {upcomingLater.map((item) => {
                    const inList = Storage.isItemInMyList(item.id, item.mediaType);
                    const poster = item.poster_path || item.backdrop_path;
                    return (
                      <div
                        key={item.entryKey}
                        onClick={() => openDetails?.(item.id, item.mediaType)}
                        className="group cursor-pointer flex flex-col"
                      >
                        <div className="relative w-full aspect-[2/3] rounded-[4px] overflow-hidden bg-zinc-900 border border-white/10 group-hover:border-white/35 transition-all">
                          {poster && (
                            <img
                              src={`${IMG_POSTER_URL}${poster}`}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              loading="lazy"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35 pointer-events-none" />

                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-[3px] bg-black/80 backdrop-blur-md text-[10px] font-extrabold text-white border border-white/15 uppercase">
                            {formatShortDate(item.dateKey)}
                          </span>

                          <button
                            type="button"
                            onClick={(e) => handleToggleNotifyList(e, item)}
                            className={`absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                              inList
                                ? 'bg-emerald-500 text-black border-emerald-400'
                                : 'bg-black/75 hover:bg-white text-white hover:text-black border-white/30'
                            }`}
                            title={inList ? 'Na Minha Lista' : 'Me avise quando sair'}
                            aria-label={inList ? 'Na Minha Lista' : 'Me avise quando sair'}
                          >
                            {inList ? (
                              <BellRing className="w-3.5 h-3.5" />
                            ) : (
                              <Bell className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        <h4 className="text-xs sm:text-sm font-bold text-white truncate mt-2">
                          {item.title}
                        </h4>
                        <span className="text-[11px] text-zinc-400 truncate">
                          {item.releaseTag}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        ) : (
          /* Monthly Grid View ("mensal ok é aquilo mesmo") */
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#18181d] border border-white/10 rounded-xl px-4 py-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
                  }
                  className="p-2 rounded-[4px] bg-white/5 hover:bg-white/15 text-white cursor-pointer"
                  aria-label="Mês anterior"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="text-base sm:text-lg font-bold text-white min-w-[165px] text-center">
                  {MONTH_NAMES_PT[monthIdx]} {year}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setCurrentMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
                  }
                  className="p-2 rounded-[4px] bg-white/5 hover:bg-white/15 text-white cursor-pointer"
                  aria-label="Próximo mês"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDateKey(toLocalDateKey(now));
                }}
                className="px-3 py-1.5 rounded-[4px] bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
              >
                Ir para Hoje
              </button>
            </div>

            <div className="bg-[#18181d] border border-white/10 rounded-xl overflow-hidden">
              <div className="grid grid-cols-7 bg-black/40 border-b border-white/10 text-center py-2 text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 divide-x divide-y divide-white/5">
                {calendarCells.map((cell) => {
                  if (cell.empty) {
                    return <div key={cell.id} className="min-h-[80px] sm:min-h-[104px] bg-black/25" />;
                  }

                  const isSelected = selectedDateKey === cell.dateKey;
                  const hasItems = cell.entries.length > 0;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => {
                        setSelectedDateKey(cell.dateKey);
                        setTimeout(() => {
                          dayPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }, 60);
                      }}
                      className={`min-h-[80px] sm:min-h-[104px] p-1.5 sm:p-2 text-left flex flex-col justify-between transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#E50914]/15 ring-1 ring-inset ring-[#E50914]'
                          : hasItems
                          ? 'hover:bg-white/5'
                          : 'bg-transparent opacity-65 hover:opacity-100 hover:bg-white/[0.02]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span
                          className={`text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center ${
                            cell.isToday
                              ? 'bg-[#E50914] text-white'
                              : isSelected
                              ? 'text-white'
                              : 'text-zinc-300'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {cell.entries.length > 3 && (
                          <span className="text-[10px] font-bold text-zinc-300 bg-white/10 px-1.5 rounded-full">
                            +{cell.entries.length - 3}
                          </span>
                        )}
                      </div>

                      {hasItems && (
                        <div className="flex items-center gap-1 mt-1 overflow-hidden">
                          {cell.entries.slice(0, 3).map((entry) =>
                            entry.poster_path ? (
                              <img
                                key={entry.entryKey}
                                src={`${IMG_POSTER_URL}${entry.poster_path}`}
                                alt={entry.title}
                                className="w-6 sm:w-7 aspect-[2/3] object-cover rounded-[2px] border border-white/15 shrink-0"
                                loading="lazy"
                              />
                            ) : (
                              <span
                                key={entry.entryKey}
                                className="w-2 h-2 rounded-full bg-[#E50914] shrink-0"
                              />
                            )
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              ref={dayPanelRef}
              className="bg-[#18181d] border border-white/10 rounded-xl p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2 mb-4 border-b border-white/10 pb-3">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    {formatDayHeading(selectedDateKey)}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {selectedDayEntries.length === 0
                      ? 'Nenhum lançamento listado neste dia.'
                      : `${selectedDayEntries.length} ${
                          selectedDayEntries.length === 1 ? 'lançamento' : 'lançamentos'
                        } neste dia`}
                  </p>
                </div>
                {diffDaysFromToday(selectedDateKey) !== null && (
                  <span className="text-xs font-semibold text-zinc-300 bg-white/10 px-2.5 py-1 rounded-full">
                    {formatCountdown(selectedDateKey)}
                  </span>
                )}
              </div>

              {selectedDayEntries.length > 0 && (
                <div className="divide-y divide-white/10">
                  {selectedDayEntries.map((item) => renderLandscapeEditorialRow(item))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

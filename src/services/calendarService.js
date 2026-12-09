import { fetchTMDB } from './api';
import * as Storage from './storageService';

const MONTH_ABBR_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez'
];

const WEEKDAY_ABBR_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEKDAY_FULL_PT = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado'
];

export const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];

export function getDateParts(dateKey) {
  const d = parseLocalDate(dateKey);
  if (!d) {
    return { dayNum: '', monthAbbr: '', weekdayFull: '', weekdayShort: '' };
  }
  return {
    dayNum: String(d.getDate()).padStart(2, '0'),
    monthAbbr: (MONTH_ABBR_PT[d.getMonth()] || '').toUpperCase(),
    weekdayFull: WEEKDAY_FULL_PT[d.getDay()] || '',
    weekdayShort: WEEKDAY_ABBR_PT[d.getDay()] || ''
  };
}

export function toLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToLocalKey(baseDate, offsetDays) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offsetDays);
  return toLocalDateKey(d);
}

export function parseLocalDate(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return null;
  const parts = dateKey.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function diffDaysFromToday(dateKey, today = new Date()) {
  const target = parseLocalDate(dateKey);
  if (!target) return null;
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatShortDate(dateKey) {
  const d = parseLocalDate(dateKey);
  if (!d) return '';
  return `${String(d.getDate()).padStart(2, '0')} ${MONTH_ABBR_PT[d.getMonth()]}`;
}

export function formatDayHeading(dateKey, today = new Date()) {
  const d = parseLocalDate(dateKey);
  if (!d) return dateKey;
  const diff = diffDaysFromToday(dateKey, today);
  const weekday = WEEKDAY_ABBR_PT[d.getDay()];
  const short = `${String(d.getDate()).padStart(2, '0')} ${MONTH_ABBR_PT[d.getMonth()]}`;
  if (diff === 0) return `Hoje • ${weekday}, ${short}`;
  if (diff === 1) return `Amanhã • ${weekday}, ${short}`;
  if (diff === -1) return `Ontem • ${weekday}, ${short}`;
  return `${weekday}, ${short}`;
}

export function formatCountdown(dateKey, today = new Date()) {
  const diff = diffDaysFromToday(dateKey, today);
  if (diff === null) return '';
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  if (diff > 1) return `em ${diff} dias`;
  if (diff === -1) return 'Ontem';
  return `há ${Math.abs(diff)} dias`;
}

function isAnimeShow(details) {
  if (!details) return false;
  const hasAnimGenre =
    details.genres?.some((g) => g.id === 16) || details.genre_ids?.includes(16);
  const isJp =
    details.origin_country?.includes('JP') || details.original_language === 'ja';
  return Boolean(hasAnimGenre && isJp);
}

function makeEpisodeEntry(details, ep, { isTracked = false, forceAnime = false } = {}) {
  if (!details?.id || !ep?.air_date) return null;
  const dateKey = ep.air_date.slice(0, 10);
  const diff = diffDaysFromToday(dateKey);
  if (diff === null || diff < -14 || diff > 90) return null;

  const anime = forceAnime || isAnimeShow(details);
  const season = Number(ep.season_number || 1);
  const episode = Number(ep.episode_number || 1);

  return {
    entryKey: `tv-${details.id}-S${season}E${episode}`,
    id: details.id,
    mediaType: 'tv',
    category: anime ? 'anime' : 'episode',
    isAnime: anime,
    isTracked,
    playable: diff <= 0,
    dateKey,
    diffDays: diff,
    title: details.name || details.original_name || 'Série',
    episodeName: ep.name || '',
    season,
    episode,
    overview: ep.overview || details.overview || '',
    poster_path: details.poster_path || '',
    backdrop_path: details.backdrop_path || '',
    still_path: ep.still_path || details.backdrop_path || details.poster_path || '',
    vote_average: details.vote_average ?? null,
    popularity: Number(details.popularity || 0),
    releaseTag: anime ? 'Anime' : 'Episódio'
  };
}

function makeMovieEntry(movie, { isTracked = false, releaseTag = 'Digital HD' } = {}) {
  if (!movie?.id || !movie.release_date) return null;
  const dateKey = movie.release_date.slice(0, 10);
  const diff = diffDaysFromToday(dateKey);
  if (diff === null || diff < -14 || diff > 90) return null;
  if (!movie.poster_path && !movie.backdrop_path) return null;

  return {
    entryKey: `movie-${movie.id}`,
    id: movie.id,
    mediaType: 'movie',
    category: 'movie',
    isAnime: Boolean(movie.genre_ids?.includes(16) && movie.original_language === 'ja'),
    isTracked,
    playable: diff <= 0,
    dateKey,
    diffDays: diff,
    title: movie.title || movie.original_title || 'Filme',
    episodeName: '',
    season: null,
    episode: null,
    overview: movie.overview || '',
    poster_path: movie.poster_path || '',
    backdrop_path: movie.backdrop_path || '',
    still_path: movie.backdrop_path || movie.poster_path || '',
    vote_average: movie.vote_average ?? null,
    popularity: Number(movie.popularity || 0),
    releaseTag
  };
}

/**
 * Fetches 100% real TMDB release dates for:
 * - Tracked series & movies (Minha Lista + Continuar Assistindo)
 * - Popular airing TV & Anime episodes (next/last episodes)
 * - Movies arriving in Digital/HD & BR releases
 */
export async function fetchRealCalendarSchedule() {
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const minus7Key = addDaysToLocalKey(now, -7);
  const plus30Key = addDaysToLocalKey(now, 30);
  const plus60Key = addDaysToLocalKey(now, 60);

  const myList = Storage.getMyList() || [];
  const continueWatching = Storage.getContinueWatchingList() || [];

  const trackedTvMap = new Map();
  const trackedMovieMap = new Map();

  [...continueWatching, ...myList].forEach((item) => {
    if (!item?.id) return;
    const rawType = item.type || item.media_type || (item.title ? 'movie' : 'tv');
    const normType = rawType === 'anime' ? 'tv' : rawType;
    if (normType === 'tv' && !trackedTvMap.has(Number(item.id))) {
      trackedTvMap.set(Number(item.id), item);
    } else if (normType === 'movie' && !trackedMovieMap.has(Number(item.id))) {
      trackedMovieMap.set(Number(item.id), item);
    }
  });

  const trackedTvIds = Array.from(trackedTvMap.keys()).slice(0, 15);
  const trackedMovieIds = Array.from(trackedMovieMap.keys()).slice(0, 10);

  const [trackedTvSettled, trackedMovieSettled, airTvRes, airAnimeRes, digitalMoviesRes, brMoviesRes] =
    await Promise.all([
      Promise.allSettled(trackedTvIds.map((tvId) => fetchTMDB(`/tv/${tvId}`))),
      Promise.allSettled(trackedMovieIds.map((mId) => fetchTMDB(`/movie/${mId}`))),
      fetchTMDB(
        `/discover/tv?air_date.gte=${minus7Key}&air_date.lte=${plus30Key}&sort_by=popularity.desc&vote_count.gte=40&page=1`
      ),
      fetchTMDB(
        `/discover/tv?with_genres=16&with_keywords=210024&air_date.gte=${minus7Key}&air_date.lte=${plus30Key}&sort_by=popularity.desc&vote_count.gte=20&page=1`
      ),
      fetchTMDB(
        `/discover/movie?with_release_type=4&release_date.gte=${minus7Key}&release_date.lte=${plus60Key}&sort_by=popularity.desc&vote_count.gte=20&page=1`
      ),
      fetchTMDB(
        `/discover/movie?region=BR&with_release_type=3|4&primary_release_date.gte=${todayKey}&primary_release_date.lte=${plus60Key}&sort_by=popularity.desc&vote_count.gte=15&page=1`
      )
    ]);

  const entriesMap = new Map();

  const upsertEntry = (entry) => {
    if (!entry) return;
    const prev = entriesMap.get(entry.entryKey);
    if (!prev) {
      entriesMap.set(entry.entryKey, entry);
      return;
    }
    entriesMap.set(entry.entryKey, {
      ...prev,
      ...entry,
      isTracked: Boolean(prev.isTracked || entry.isTracked),
      isAnime: Boolean(prev.isAnime || entry.isAnime),
      category: prev.isAnime || entry.isAnime ? 'anime' : entry.category,
      releaseTag:
        prev.releaseTag === 'Digital HD' || entry.releaseTag === 'Digital HD'
          ? 'Digital HD'
          : entry.releaseTag
    });
  };

  // 1. Tracked TV shows (last aired <= 14d & next episode <= 90d)
  trackedTvSettled.forEach((res) => {
    if (res.status !== 'fulfilled' || !res.value) return;
    const details = res.value;
    if (details.last_episode_to_air) {
      upsertEntry(makeEpisodeEntry(details, details.last_episode_to_air, { isTracked: true }));
    }
    if (details.next_episode_to_air) {
      upsertEntry(makeEpisodeEntry(details, details.next_episode_to_air, { isTracked: true }));
    }
  });

  // 2. Tracked Movies
  trackedMovieSettled.forEach((res) => {
    if (res.status !== 'fulfilled' || !res.value) return;
    const movie = res.value;
    upsertEntry(makeMovieEntry(movie, { isTracked: true, releaseTag: 'Na sua lista' }));
  });

  // 3. Popular airing TV & Anime (enrich top 16 non-tracked shows for real episode air dates)
  const discoverShowQueue = [];
  const seenShowIds = new Set(trackedTvIds);

  (airAnimeRes?.results || []).slice(0, 10).forEach((show) => {
    if (!show?.id || seenShowIds.has(Number(show.id))) return;
    seenShowIds.add(Number(show.id));
    discoverShowQueue.push({ id: Number(show.id), forceAnime: true });
  });

  (airTvRes?.results || []).slice(0, 14).forEach((show) => {
    if (!show?.id || seenShowIds.has(Number(show.id))) return;
    seenShowIds.add(Number(show.id));
    discoverShowQueue.push({ id: Number(show.id), forceAnime: false });
  });

  const enrichedShows = await Promise.allSettled(
    discoverShowQueue.slice(0, 16).map(async ({ id, forceAnime }) => {
      const details = await fetchTMDB(`/tv/${id}`);
      return { details, forceAnime };
    })
  );

  enrichedShows.forEach((res) => {
    if (res.status !== 'fulfilled' || !res.value?.details) return;
    const { details, forceAnime } = res.value;
    if (details.last_episode_to_air) {
      upsertEntry(makeEpisodeEntry(details, details.last_episode_to_air, { forceAnime }));
    }
    if (details.next_episode_to_air) {
      upsertEntry(makeEpisodeEntry(details, details.next_episode_to_air, { forceAnime }));
    }
  });

  // 4. Movies Digital/HD + Estreia BR
  (digitalMoviesRes?.results || []).forEach((movie) => {
    const tracked = trackedMovieMap.has(Number(movie?.id));
    upsertEntry(makeMovieEntry(movie, { isTracked: tracked, releaseTag: 'Digital HD' }));
  });

  (brMoviesRes?.results || []).forEach((movie) => {
    const tracked = trackedMovieMap.has(Number(movie?.id));
    upsertEntry(makeMovieEntry(movie, { isTracked: tracked, releaseTag: 'Estreia BR' }));
  });

  const items = Array.from(entriesMap.values()).sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    if (a.isTracked !== b.isTracked) return a.isTracked ? -1 : 1;
    return (b.popularity || 0) - (a.popularity || 0);
  });

  return {
    items,
    trackedCount: items.filter((i) => i.isTracked).length,
    todayKey
  };
}

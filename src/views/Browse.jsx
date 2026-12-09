import React, { useState, useEffect, useRef } from 'react';
import MediaCard from '../components/MediaCard';
import NetflixDropdown from '../components/NetflixDropdown';
import { fetchTMDB } from '../services/api';
import { movieFilters, tvFilters, sortByOptions } from '../services/config';
import { RotateCcw } from 'lucide-react';

const QUICK_CHIPS = [
  { label: 'Todos', filterType: 'reset', value: '' },
  { label: 'Netflix', filterType: 'provider', value: '8' },
  { label: 'Prime Video', filterType: 'provider', value: '9' },
  { label: 'Max', filterType: 'provider', value: '1899' },
  { label: 'Disney+', filterType: 'provider', value: '337' },
  { label: 'Ação', filterType: 'genre', movieVal: '28', tvVal: '10759' },
  { label: 'Comédia', filterType: 'genre', movieVal: '35', tvVal: '35' },
  { label: 'Suspense', filterType: 'genre', movieVal: '53', tvVal: '9648' },
  { label: 'Terror', tvLabel: 'Sci-Fi & Fantasia', filterType: 'genre', movieVal: '27', tvVal: '10765' },
  { label: 'Brasileiros', filterType: 'country', value: 'BR' }
];

export default function Browse({
  type,
  title,
  onSelectMedia,
  initialGenre,
  externalFilter,
  hideHeaderTitle = false,
  compactTop = false
}) {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const sentinelRef = useRef(null);

  const [sortBy, setSortBy] = useState('popularity.desc');
  const [selectedFilterLabel, setSelectedFilterLabel] = useState('Todos os Gêneros');
  const [genre, setGenre] = useState(initialGenre || '');
  const [provider, setProvider] = useState('');
  const [company, setCompany] = useState('');
  const [keyword, setKeyword] = useState('');
  const [country, setCountry] = useState('');
  const [era, setEra] = useState('');
  const [eraType, setEraType] = useState('');

  const resetAllFilters = () => {
    setGenre('');
    setProvider('');
    setCompany('');
    setKeyword('');
    setCountry('');
    setEra('');
    setEraType('');
    setSelectedFilterLabel('Todos os Gêneros');
  };

  // Sync externalFilter from CategoryPage dropdown or initialGenre from DetailsModal
  useEffect(() => {
    resetAllFilters();
    setSortBy('popularity.desc');
    if (initialGenre) {
      setGenre(initialGenre);
      const raw = type === 'movie' ? movieFilters : tvFilters;
      const found = raw.find((f) => f.type === 'genre' && String(f.value) === String(initialGenre));
      if (found?.name) setSelectedFilterLabel(found.name);
    } else if (externalFilter) {
      applyFilterSpec(externalFilter.type, externalFilter.value, externalFilter.name);
    }
  }, [type, initialGenre, externalFilter]);

  const applyFilterSpec = (filterType, filterValue, label) => {
    setGenre('');
    setProvider('');
    setCompany('');
    setKeyword('');
    setCountry('');
    setEra('');
    setEraType('');
    setSelectedFilterLabel(label || 'Todos os Gêneros');

    if (filterType === 'genre') setGenre(filterValue);
    else if (filterType === 'provider') setProvider(filterValue);
    else if (filterType === 'company') setCompany(filterValue);
    else if (filterType === 'keyword') setKeyword(filterValue);
    else if (filterType === 'country') setCountry(filterValue);
    else if (filterType === 'era_movie') {
      setEra(filterValue);
      setEraType('movie');
    } else if (filterType === 'era_tv') {
      setEra(filterValue);
      setEraType('tv');
    }
  };

  const filterKey = [type, sortBy, genre, provider, company, keyword, country, era, eraType].join(
    '|'
  );
  const lastFilterKeyRef = useRef(filterKey);

  // Fetch data on page or filter change (safely resetting stale page > 1 first)
  useEffect(() => {
    const filterChanged = lastFilterKeyRef.current !== filterKey;
    if (filterChanged) {
      lastFilterKeyRef.current = filterKey;
      setItems([]);
      setHasMore(true);
      if (page !== 1) {
        setPage(1);
        return;
      }
    }

    let cancelled = false;

    const fetchGridData = async () => {
      if (!filterChanged && !hasMore && page > 1) return;
      setLoading(true);
      setFetchError(false);

      const typeForEndpoint = type === 'anime' ? 'tv' : type;
      let actualGenre = genre;
      let extraKeyword = keyword;
      if (type === 'anime') {
        actualGenre = '16';
        extraKeyword = keyword ? `${keyword},210024` : '210024';
      }

      let endpoint = `/discover/${typeForEndpoint}?sort_by=${sortBy}&page=${page}`;
      if (actualGenre) endpoint += `&with_genres=${actualGenre}`;
      if (provider) endpoint += `&with_watch_providers=${provider}&watch_region=BR`;
      if (company) endpoint += `&with_companies=${company}`;
      if (extraKeyword) endpoint += `&with_keywords=${extraKeyword}`;
      if (country) endpoint += `&with_origin_country=${country}`;
      if (era) {
        const eraFilter = eraType === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte';
        endpoint += `&${eraFilter}=${era}`;
      }
      endpoint += '&vote_count.gte=50';

      try {
        const data = await fetchTMDB(endpoint);
        if (cancelled) return;

        if (data?.results) {
          const validResults = data.results.filter((item) => item.poster_path);
          if (validResults.length === 0) {
            setHasMore(false);
          } else {
            setItems((prev) => {
              const map = new Map();
              [...(page === 1 ? [] : prev), ...validResults].forEach((item) =>
                map.set(item.id, item)
              );
              return Array.from(map.values());
            });
            if (data.page >= data.total_pages) {
              setHasMore(false);
            }
          }
        } else if (data === null) {
          setFetchError(true);
          setHasMore(false);
        } else {
          setHasMore(false);
        }
      } catch (error) {
        if (!cancelled) {
          console.error('Erro ao buscar itens do grid:', error);
          setFetchError(true);
          setHasMore(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchGridData();
    return () => {
      cancelled = true;
    };
  }, [filterKey, page, retryToken]);

  // Infinite Scroll via IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !loading && hasMore && !fetchError) {
          setPage((prev) => prev + 1);
        }
      },
      { rootMargin: '500px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loading, hasMore, fetchError]);

  const rawFilters = type === 'movie' ? movieFilters : tvFilters;
  const filterOptions = rawFilters.map((f) =>
    f.type === 'divider'
      ? { divider: true }
      : {
          value: f.name,
          label: f.name,
          filterType: f.type,
          filterValue: f.value,
          highlight: f.style === 'award'
        }
  );

  const sortOptions = (type === 'movie' ? sortByOptions.movie : sortByOptions.tv).map((opt) => ({
    value: opt.value,
    label: opt.name
  }));

  const hasActiveFilter = Boolean(genre || provider || company || keyword || country || era);

  const handleChipClick = (chip) => {
    if (chip.filterType === 'reset') {
      resetAllFilters();
      return;
    }
    const chipLabel = type === 'tv' && chip.tvLabel ? chip.tvLabel : chip.label;
    const val =
      chip.filterType === 'genre'
        ? type === 'movie'
          ? chip.movieVal
          : chip.tvVal
        : chip.value;
    applyFilterSpec(chip.filterType, val, chipLabel);
  };

  return (
    <div
      className={`${
        hideHeaderTitle || compactTop ? 'pt-4' : 'pt-20 md:pt-24'
      } px-4 md:px-14 pb-20 route-transition bg-[#141414]`}
    >
      {/* Controls & Title Bar */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-5 gap-4 select-none">
        {!hideHeaderTitle ? (
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">{title}</h2>
        ) : (
          <div className="text-sm text-zinc-400 font-medium">
            {hasActiveFilter ? (
              <span>
                Filtro ativo: <strong className="text-white">{selectedFilterLabel}</strong>
              </span>
            ) : (
              <span>Explorando todo o catálogo em grade</span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {type !== 'anime' && (
            <NetflixDropdown
              value={selectedFilterLabel}
              options={filterOptions}
              onChange={(val, opt) => applyFilterSpec(opt.filterType, opt.filterValue, opt.label)}
              placeholder="Filtrar gênero"
              columns={2}
            />
          )}

          <NetflixDropdown
            value={sortBy}
            options={sortOptions}
            onChange={(val) => setSortBy(val)}
            align="right"
          />

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white bg-white/10 hover:bg-white/15 px-3 py-2 rounded-[4px] border border-white/15 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpar</span>
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Quick Chips */}
      {type !== 'anime' && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-5 mb-2 select-none">
          {QUICK_CHIPS.map((chip) => {
            const chipLabel = type === 'tv' && chip.tvLabel ? chip.tvLabel : chip.label;
            const chipVal =
              chip.filterType === 'genre'
                ? type === 'movie'
                  ? chip.movieVal
                  : chip.tvVal
                : chip.value;
            const isChipActive =
              (chip.filterType === 'reset' && !hasActiveFilter) ||
              (chip.filterType === 'provider' && provider === chipVal) ||
              (chip.filterType === 'genre' && genre === chipVal) ||
              (chip.filterType === 'country' && country === chipVal);

            return (
              <button
                key={chipLabel}
                type="button"
                onClick={() => handleChipClick(chip)}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer border ${
                  isChipActive
                    ? 'bg-white text-black border-white font-bold'
                    : 'bg-[#202024] hover:bg-[#2c2c32] text-zinc-300 hover:text-white border-white/10'
                }`}
              >
                {chipLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* Grid Results (Official 2:3 Vertical Poster Cards) */}
      {items.length === 0 && !loading ? (
        <div className="text-center py-24 text-zinc-400 font-medium space-y-3">
          <p>
            {fetchError
              ? 'Erro ao carregar o catálogo. Verifique sua conexão.'
              : 'Nenhum resultado encontrado para estes filtros.'}
          </p>
          {fetchError && (
            <button
              type="button"
              onClick={() => {
                setHasMore(true);
                setFetchError(false);
                setRetryToken((t) => t + 1);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-white/85 text-black font-bold text-xs rounded-[4px] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Tentar novamente</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
          {items.map((item) => (
            <MediaCard
              key={`${item.id}-${type}`}
              item={item}
              type={type}
              variant="portrait"
              onClick={onSelectMedia}
            />
          ))}
        </div>
      )}

      {items.length > 0 && fetchError && !loading && (
        <div className="text-center pt-6">
          <button
            type="button"
            onClick={() => {
              setHasMore(true);
              setFetchError(false);
              setRetryToken((t) => t + 1);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs rounded-[4px] border border-white/15 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Carregar mais</span>
          </button>
        </div>
      )}

      <div ref={sentinelRef} className="h-4 w-full" aria-hidden="true" />

      {/* Shimmer Loading Skeletons (2:3) */}
      {loading && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4 mt-4">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="w-full aspect-[2/3] rounded-[4px] bg-zinc-900 skeleton-shimmer border border-white/5"
            />
          ))}
        </div>
      )}
    </div>
  );
}

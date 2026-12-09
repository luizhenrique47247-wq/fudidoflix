import React, { useState, useEffect, useCallback } from 'react';
import Hero from '../components/Hero';
import MediaCarousel from '../components/MediaCarousel';
import NetflixDropdown from '../components/NetflixDropdown';
import SkeletonRow from '../components/SkeletonRow';
import Browse from './Browse';
import { fetchTMDB } from '../services/api';
import { categories, movieFilters, tvFilters } from '../services/config';
import { LayoutGrid, Rows3, RotateCcw } from 'lucide-react';

export default function CategoryPage({ type, title, onSelectMedia, heroPaused = false }) {
  const [heroItems, setHeroItems] = useState([]);
  const [rowsData, setRowsData] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [viewMode, setViewMode] = useState('carousels'); // 'carousels' | 'grid'
  const [selectedFilterName, setSelectedFilterName] = useState('Todos os Gêneros');
  const [externalFilter, setExternalFilter] = useState(null);

  useEffect(() => {
    setViewMode('carousels');
    setSelectedFilterName('Todos os Gêneros');
    setExternalFilter(null);
  }, [type]);

  const loadData = useCallback(
    async (isCancelled = () => false) => {
      setLoading(true);
      setLoadError(false);
      setHeroItems([]);
      setRowsData({});

      const categoryList = categories[type] || categories.default;
      const typeForEndpoint = type === 'anime' ? 'tv' : type;

      try {
        const heroEndpoint =
          type === 'anime'
            ? `/discover/tv?with_genres=16&with_keywords=210024&sort_by=popularity.desc`
            : `/trending/${typeForEndpoint}/day`;

        const heroInCategories = categoryList.some((cat) => cat.endpoint === heroEndpoint);
        const categorySettled = await Promise.allSettled(
          categoryList.map((cat) => fetchTMDB(cat.endpoint))
        );
        if (isCancelled()) return;

        let heroData = null;
        if (heroInCategories) {
          const idx = categoryList.findIndex((cat) => cat.endpoint === heroEndpoint);
          heroData =
            idx !== -1 && categorySettled[idx]?.status === 'fulfilled'
              ? categorySettled[idx].value
              : null;
        } else {
          heroData = await fetchTMDB(heroEndpoint);
        }
        if (isCancelled()) return;

        if (heroData?.results?.length > 0) {
          const playable = heroData.results.filter((item) => item.backdrop_path && item.overview);
          setHeroItems((playable.length > 0 ? playable : heroData.results).slice(0, 5));
        }

        const fetchedRows = {};
        let hasAnyRows = Boolean(heroData?.results?.length);
        categoryList.forEach((cat, idx) => {
          const res = categorySettled[idx];
          const list = res?.status === 'fulfilled' ? res.value?.results || [] : [];
          if (list.length > 0) hasAnyRows = true;
          fetchedRows[cat.title] = list;
        });

        setLoadError(!hasAnyRows);
        setRowsData(fetchedRows);
      } catch (error) {
        if (!isCancelled()) {
          console.error(`Erro ao carregar dados da página ${title}:`, error);
          setLoadError(true);
        }
      } finally {
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [type, title]
  );

  useEffect(() => {
    let cancelled = false;
    loadData(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  const categoryList = categories[type] || categories.default;
  const rawFilters = type === 'movie' ? movieFilters : tvFilters;
  const genreDropdownOptions = rawFilters.map((f) =>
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

  const handleHeaderGenreSelect = (val, opt) => {
    setSelectedFilterName(val);
    if (!opt || !opt.filterValue) {
      setExternalFilter(null);
      return;
    }
    setExternalFilter({
      name: opt.label,
      type: opt.filterType,
      value: opt.filterValue
    });
    setViewMode('grid');
  };

  const handleCarouselItem = (id, mediaType, mode = 'info', data = null) => {
    onSelectMedia(id, mediaType || type, mode, data);
  };

  // Official Netflix Category Sub-Header (scrolls naturally, NEVER fixed, NO mirror/blur!)
  const SubHeader = (
    <div
      className={`flex flex-wrap items-center justify-between gap-4 px-4 md:px-14 z-30 ${
        viewMode === 'carousels'
          ? 'absolute top-16 md:top-[68px] left-0 right-0 pt-3 pb-4 pointer-events-none'
          : 'pt-20 md:pt-24 pb-2 relative'
      }`}
    >
      <div className="flex items-center gap-3 sm:gap-6 pointer-events-auto min-w-0">
        <h1 className="text-xl sm:text-3xl md:text-4xl font-bold text-white tracking-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] shrink-0">
          {title}
        </h1>

        {type !== 'anime' && viewMode === 'carousels' && (
          <NetflixDropdown
            value={selectedFilterName}
            options={genreDropdownOptions}
            onChange={handleHeaderGenreSelect}
            placeholder="Gêneros"
            columns={2}
          />
        )}
      </div>

      {/* Official Netflix Dual View Switcher */}
      <div className="flex items-center border border-white/30 bg-black/75 pointer-events-auto">
        <button
          type="button"
          onClick={() => {
            setViewMode('carousels');
            setSelectedFilterName('Todos os Gêneros');
            setExternalFilter(null);
          }}
          className={`p-2 px-3 transition-colors cursor-pointer ${
            viewMode === 'carousels'
              ? 'bg-white/20 text-white'
              : 'text-zinc-400 hover:text-white'
          }`}
          title="Visualizar em Carrosséis"
          aria-label="Visualizar em Carrosséis"
        >
          <Rows3 className="w-4 h-4" />
        </button>
        <div className="w-px h-5 bg-white/25" />
        <button
          type="button"
          onClick={() => setViewMode('grid')}
          className={`p-2 px-3 transition-colors cursor-pointer ${
            viewMode === 'grid'
              ? 'bg-white/20 text-white'
              : 'text-zinc-400 hover:text-white'
          }`}
          title="Visualizar em Grade e Filtros"
          aria-label="Visualizar em Grade e Filtros"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="route-transition select-none min-h-screen relative bg-[#141414]">
      {SubHeader}

      {viewMode === 'grid' ? (
        <div className="pt-2">
          <Browse
            type={type}
            title={title}
            onSelectMedia={onSelectMedia}
            externalFilter={externalFilter}
            hideHeaderTitle={true}
          />
        </div>
      ) : (
        <>
          <Hero
            items={heroItems}
            paused={heroPaused}
            onPlay={(id, mediaType, data) => onSelectMedia(id, mediaType || type, 'play', data)}
            onInfo={(id, mediaType) => onSelectMedia(id, mediaType || type, 'info')}
          />

          <div className="-mt-16 md:-mt-28 relative z-20 pb-20 space-y-8 md:space-y-10">
            {loading ? (
              <div className="space-y-10 pt-4">
                <SkeletonRow variant="portrait" count={8} />
                <SkeletonRow variant="portrait" count={8} />
                <SkeletonRow variant="portrait" count={8} />
              </div>
            ) : loadError ? (
              <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
                <p className="text-zinc-300 text-sm mb-4">
                  Não foi possível carregar {title.toLowerCase()} no momento.
                </p>
                <button
                  type="button"
                  onClick={() => loadData()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-white/85 text-black font-bold text-xs sm:text-sm rounded-[4px] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Tentar novamente</span>
                </button>
              </div>
            ) : (
              categoryList.map((cat) => {
                const items = rowsData[cat.title] || [];
                if (items.length === 0) return null;
                const rowType = cat.endpoint.includes('/movie')
                  ? 'movie'
                  : type === 'anime'
                  ? 'tv'
                  : type;

                return (
                  <MediaCarousel
                    key={cat.title}
                    title={cat.title}
                    isTop10={cat.isTop10 || false}
                    variant="portrait"
                    items={items}
                    type={rowType}
                    onClickItem={handleCarouselItem}
                  />
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}

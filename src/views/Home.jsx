import React, { useState, useEffect, useCallback } from 'react';
import Hero from '../components/Hero';
import MediaCarousel from '../components/MediaCarousel';
import SkeletonRow from '../components/SkeletonRow';
import { fetchTMDB } from '../services/api';
import { categories } from '../services/config';
import * as Storage from '../services/storageService';
import { RotateCcw } from 'lucide-react';

export default function Home({ onSelectMedia, heroPaused = false }) {
  const [heroItems, setHeroItems] = useState([]);
  const [rowsData, setRowsData] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadHomeData = useCallback(async (isCancelled = () => false) => {
    setLoading(true);
    setLoadError(false);
    try {
      const apiCategories = categories.default.filter((cat) => cat.endpoint !== 'localstorage');
      const nonTrendingCategories = apiCategories.filter(
        (cat) => cat.endpoint !== '/trending/all/day'
      );

      const [trending, ...otherResults] = await Promise.allSettled([
        fetchTMDB('/trending/all/day'),
        ...nonTrendingCategories.map((cat) => fetchTMDB(cat.endpoint))
      ]);
      if (isCancelled()) return;

      const trendingData = trending.status === 'fulfilled' ? trending.value : null;
      if (trendingData?.results?.length > 0) {
        const playable = trendingData.results.filter((item) => item.backdrop_path && item.overview);
        setHeroItems((playable.length > 0 ? playable : trendingData.results).slice(0, 5));
      }

      const fetchedRows = {
        'Continuar Assistindo': Storage.getContinueWatchingList(),
        'Em Alta Hoje': trendingData?.results || []
      };

      nonTrendingCategories.forEach((cat, index) => {
        const res = otherResults[index];
        fetchedRows[cat.title] = res?.status === 'fulfilled' ? res.value?.results || [] : [];
      });

      const hasAnyApiData =
        Boolean(trendingData?.results?.length) ||
        otherResults.some((r) => r?.status === 'fulfilled' && r.value?.results?.length > 0);
      setLoadError(!hasAnyApiData);
      setRowsData(fetchedRows);
    } catch (error) {
      if (!isCancelled()) {
        console.error('Erro ao carregar dados da Home:', error);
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
    loadHomeData(() => cancelled);

    const handleStorageUpdate = (e) => {
      const key = e.detail?.key || '';
      if (!key || key.includes('ContinueWatching') || key.includes('WatchedHistory')) {
        setRowsData((prev) => ({
          ...prev,
          'Continuar Assistindo': Storage.getContinueWatchingList()
        }));
      }
    };

    window.addEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
    window.addEventListener('storage', handleStorageUpdate);

    return () => {
      cancelled = true;
      window.removeEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
    };
  }, [loadHomeData]);

  const handleCarouselItem = (id, type, mode = 'info', data = null) => {
    onSelectMedia(id, type, mode, data);
  };

  return (
    <div className="route-transition select-none bg-[#141414]">
      {/* Rotating Cinematic Hero Billboard */}
      <Hero
        items={heroItems}
        paused={heroPaused}
        onPlay={(id, type, data) => onSelectMedia(id, type, 'play', data)}
        onInfo={(id, type) => onSelectMedia(id, type, 'info')}
      />

      {/* Hybrid Netflix Carousels (Official 2:3 Posters) */}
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
              Não foi possível carregar o catálogo no momento.
            </p>
            <button
              type="button"
              onClick={() => loadHomeData()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-white/85 text-black font-bold text-xs sm:text-sm rounded-[4px] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Tentar novamente</span>
            </button>
          </div>
        ) : (
          <>
            {/* Top 10 Vertical Posters + Giant Outlined Numbers */}
            <MediaCarousel
              title="Top 10 no Brasil hoje"
              isTop10={true}
              items={rowsData['Em Alta Hoje'] || []}
              onClickItem={handleCarouselItem}
            />

            {/* "Continuar assistindo" with real Netflix red progress bars */}
            {rowsData['Continuar Assistindo']?.length > 0 && (
              <MediaCarousel
                title="Continuar assistindo"
                variant="portrait"
                showProgress={true}
                showRemoveButton={true}
                onRemove={(item) =>
                  Storage.removeOnlyFromContinueWatching(item.id, item.type || item.media_type)
                }
                items={rowsData['Continuar Assistindo']}
                onClickItem={handleCarouselItem}
              />
            )}

            {/* All remaining rows as Official Vertical 2:3 Poster Carousels */}
            {categories.default
              .filter(
                (cat) => cat.title !== 'Últimos Assistidos' && cat.title !== 'Em Alta Hoje'
              )
              .map((cat) => (
                <MediaCarousel
                  key={cat.title}
                  title={cat.title}
                  variant="portrait"
                  items={rowsData[cat.title] || []}
                  onClickItem={handleCarouselItem}
                />
              ))}
          </>
        )}
      </div>
    </div>
  );
}

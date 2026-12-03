import React, { useState, useEffect } from 'react';
import Hero from '../components/Hero';
import MediaCarousel from '../components/MediaCarousel';
import SkeletonRow from '../components/SkeletonRow';
import { fetchTMDB } from '../services/api';
import { categories } from '../services/config';
import * as Storage from '../services/storageService';

export default function Home({ onSelectMedia, heroPaused = false }) {
  const [heroItems, setHeroItems] = useState([]);
  const [rowsData, setRowsData] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadHomeData = async () => {
      setLoading(true);
      try {
        const trending = await fetchTMDB('/trending/all/day');
        if (trending?.results?.length > 0) {
          const playable = trending.results.filter((item) => item.backdrop_path && item.overview);
          setHeroItems((playable.length > 0 ? playable : trending.results).slice(0, 5));
        }

        const fetchedRows = {};
        fetchedRows['Últimos Assistidos'] = Storage.getWatchedHistory();

        const apiCategories = categories.default.filter((cat) => cat.endpoint !== 'localstorage');
        const results = await Promise.all(apiCategories.map((cat) => fetchTMDB(cat.endpoint)));

        apiCategories.forEach((cat, index) => {
          fetchedRows[cat.title] = results[index]?.results || [];
        });

        setRowsData(fetchedRows);
      } catch (error) {
        console.error('Erro ao carregar dados da Home:', error);
      } finally {
        setLoading(false);
      }
    };

    loadHomeData();

    const handleStorageUpdate = (e) => {
      if (!e.detail?.key || e.detail.key.includes('WatchedHistory')) {
        setRowsData((prev) => ({
          ...prev,
          'Últimos Assistidos': Storage.getWatchedHistory()
        }));
      }
    };

    window.addEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
    window.addEventListener('storage', handleStorageUpdate);

    return () => {
      window.removeEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
    };
  }, []);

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
        ) : (
          <>
            {/* Top 10 Vertical Posters + Giant Outlined Numbers */}
            <MediaCarousel
              title="Top 10 no Brasil hoje"
              isTop10={true}
              items={rowsData['Em Alta Hoje'] || []}
              onClickItem={handleCarouselItem}
            />

            {/* "Últimos Assistidos" with Netflix red progress bars */}
            {rowsData['Últimos Assistidos']?.length > 0 && (
              <MediaCarousel
                title="Continuar assistindo"
                variant="portrait"
                showProgress={true}
                items={rowsData['Últimos Assistidos']}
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

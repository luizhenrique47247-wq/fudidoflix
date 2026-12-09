import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Play, Plus, Check, X, ChevronDown, Star } from 'lucide-react';
import { fetchTMDB, IMG_BASE_URL, IMG_POSTER_URL } from '../services/api';
import * as Storage from '../services/storageService';
import { showToast } from './ToastContainer';

const GENRE_MAP = {
  28: 'Ação',
  12: 'Aventura',
  16: 'Animação',
  35: 'Comédia',
  80: 'Crime',
  99: 'Documentário',
  18: 'Drama',
  10751: 'Família',
  14: 'Fantasia',
  36: 'História',
  27: 'Terror',
  10402: 'Música',
  9648: 'Mistério',
  10749: 'Romance',
  878: 'Ficção Científica',
  10770: 'Cinema TV',
  53: 'Suspense',
  10752: 'Guerra',
  37: 'Faroeste',
  10759: 'Ação & Aventura',
  10762: 'Kids',
  10763: 'Notícias',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasia',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'Guerra & Política'
};

// Module-level caches so metadata & official TMDB logos are fetched once per title
const enrichedMetaCache = new Map();
const logoCache = new Map();
const logoRequests = new Map();

function fetchLogoForItem(itemType, id) {
  const key = `${itemType}-${id}`;
  if (logoCache.has(key)) {
    return Promise.resolve(logoCache.get(key));
  }
  if (logoRequests.has(key)) {
    return logoRequests.get(key);
  }

  const req = fetchTMDB(`/${itemType}/${id}/images?include_image_language=pt,en,null`)
    .then((data) => {
      let chosenUrl = null;
      if (data?.logos?.length > 0) {
        const pngLogos = data.logos.filter((l) => !l.file_path?.endsWith('.svg'));
        const pool = pngLogos.length > 0 ? pngLogos : data.logos;
        const ptLogo = pool.find((l) => l.iso_639_1 === 'pt');
        const enLogo = pool.find((l) => l.iso_639_1 === 'en');
        const chosen = ptLogo || enLogo || pool[0];
        if (chosen?.file_path) {
          chosenUrl = `${IMG_POSTER_URL}${chosen.file_path}`;
        }
      }
      logoCache.set(key, chosenUrl);
      logoRequests.delete(key);
      return chosenUrl;
    })
    .catch(() => {
      logoRequests.delete(key);
      return null;
    });

  logoRequests.set(key, req);
  return req;
}

export default function NetflixHoverCard({
  item,
  type,
  variant = 'portrait', // 'landscape' (16:9) | 'portrait' (2:3)
  showProgress = false,
  onClickItem,
  onPlayItem,
  showRemoveButton,
  onRemove
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [portalCoords, setPortalCoords] = useState(null);
  const [isInList, setIsInList] = useState(false);

  const itemType =
    type && type !== 'anime' ? type : item.media_type || (item.title ? 'movie' : 'tv');
  const cacheKey = `${itemType}-${item.id}`;

  const [enriched, setEnriched] = useState(() => enrichedMetaCache.get(cacheKey) || null);
  const [logoUrl, setLogoUrl] = useState(() =>
    logoCache.has(cacheKey) ? logoCache.get(cacheKey) : undefined
  );

  const cardRef = useRef(null);
  const portalRef = useRef(null);
  const timerRef = useRef(null);

  const resolvedItem = enriched ? { ...item, ...enriched } : item;
  const posterPath = resolvedItem.poster_path;
  const backdropPath = resolvedItem.backdrop_path || resolvedItem.poster_path;
  const isLandscape = variant === 'landscape';

  const computedPct =
    Number(item.progressPct) > 0
      ? Number(item.progressPct)
      : item.currentTime > 0 && item.duration > 0
      ? Math.round((item.currentTime / item.duration) * 100)
      : 0;
  const progressWidth = showProgress && computedPct > 0 ? Math.min(98, Math.max(3, computedPct)) : 0;
  const remainingMins =
    item.duration > 0 && item.currentTime >= 0
      ? Math.max(1, Math.ceil((item.duration - item.currentTime) / 60))
      : null;

  useEffect(() => {
    setIsInList(Storage.isItemInMyList(item.id, itemType));
    const handleSync = (e) => {
      const k = e?.detail?.key;
      if (k && !String(k).includes('MyList')) return;
      setIsInList(Storage.isItemInMyList(item.id, itemType));
    };
    window.addEventListener('fudidoFlixStorageUpdated', handleSync);
    return () => window.removeEventListener('fudidoFlixStorageUpdated', handleSync);
  }, [item.id, itemType]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  // Lazily enrich legacy saved items missing metadata when expanded or in landscape mode
  useEffect(() => {
    const missingMeta = isLandscape
      ? !item.backdrop_path
      : !item.vote_average && (!item.genre_ids || item.genre_ids.length === 0);
    const shouldEnrich = isLandscape || isExpanded;
    if (!shouldEnrich || !missingMeta || !item.id || enrichedMetaCache.has(cacheKey)) {
      if (enrichedMetaCache.has(cacheKey) && !enriched) {
        setEnriched(enrichedMetaCache.get(cacheKey));
      }
      return;
    }

    let cancelled = false;
    fetchTMDB(`/${itemType}/${item.id}`)
      .then((data) => {
        if (cancelled || !data) return;
        const payload = {
          backdrop_path: data.backdrop_path || '',
          vote_average: data.vote_average ?? null,
          release_date: data.release_date || data.first_air_date || '',
          genres: data.genres || []
        };
        enrichedMetaCache.set(cacheKey, payload);
        setEnriched(payload);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    isLandscape,
    isExpanded,
    item.backdrop_path,
    item.vote_average,
    item.genre_ids,
    item.id,
    itemType,
    cacheKey,
    enriched
  ]);

  // Lazy-fetch official TMDB title logo only when 16:9 landscape card approaches viewport
  useEffect(() => {
    if (!isLandscape || !item.id) return;
    if (logoCache.has(cacheKey)) {
      setLogoUrl(logoCache.get(cacheKey));
      return;
    }

    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      let cancelled = false;
      fetchLogoForItem(itemType, item.id).then((url) => {
        if (!cancelled) setLogoUrl(url);
      });
      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          fetchLogoForItem(itemType, item.id).then((url) => {
            if (!cancelled) setLogoUrl(url);
          });
        }
      },
      { rootMargin: '260px' }
    );

    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [isLandscape, item.id, itemType, cacheKey]);

  // Lazily fetch official TMDB title logo when portrait card expands on hover
  useEffect(() => {
    if (!isExpanded || logoUrl !== undefined || !item.id) return;
    let cancelled = false;
    fetchLogoForItem(itemType, item.id).then((url) => {
      if (!cancelled) setLogoUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [isExpanded, logoUrl, item.id, itemType]);

  useEffect(() => {
    if (!isExpanded) return;
    const closeOnScroll = () => setIsExpanded(false);
    window.addEventListener('scroll', closeOnScroll, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', closeOnScroll, { capture: true });
  }, [isExpanded]);

  if (!posterPath && !backdropPath) return null;

  const openFloatingPreview = () => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();

    let cardWidth;
    let estHeight;
    let minHeight = null;

    if (isLandscape) {
      cardWidth = Math.min(316, window.innerWidth - 32);
      estHeight = 290;
    } else {
      cardWidth = Math.min(
        window.innerWidth - 32,
        Math.min(308, Math.max(244, Math.round(rect.width * 1.22)))
      );
      const mediaHeight = Math.round(cardWidth * 1.25);
      estHeight = Math.max(Math.ceil(rect.height + 28), mediaHeight + 136);
      minHeight = Math.ceil(rect.height + 24);
    }

    let left = rect.left + rect.width / 2 - cardWidth / 2;
    left = Math.max(16, Math.min(left, window.innerWidth - cardWidth - 16));

    let top = rect.top + rect.height / 2 - estHeight / 2;
    top = Math.max(74, Math.min(top, window.innerHeight - estHeight - 16));

    setPortalCoords({ top, left, width: cardWidth, minHeight });
    setIsExpanded(true);
  };

  const handleMouseEnter = () => {
    const canHover =
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!canHover) return;

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      openFloatingPreview();
    }, 420);
  };

  const handleBaseMouseLeave = (e) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (isExpanded) {
      const movingIntoPortal =
        e.relatedTarget &&
        portalRef.current &&
        e.relatedTarget instanceof Node &&
        portalRef.current.contains(e.relatedTarget);
      if (!movingIntoPortal) {
        setIsExpanded(false);
      }
    }
  };

  const handlePortalMouseLeave = (e) => {
    const movingBackToBase =
      e.relatedTarget &&
      cardRef.current &&
      e.relatedTarget instanceof Node &&
      cardRef.current.contains(e.relatedTarget);
    if (!movingBackToBase) {
      setIsExpanded(false);
    }
  };

  const handleToggleMyList = (e) => {
    e.stopPropagation();
    if (isInList) {
      Storage.removeFromMyList(item.id, itemType);
      setIsInList(false);
      showToast('Removido da Minha Lista', 'info');
    } else {
      Storage.saveToMyList({
        id: item.id,
        type: itemType,
        title: resolvedItem.title || resolvedItem.name,
        poster_path: resolvedItem.poster_path,
        backdrop_path: resolvedItem.backdrop_path || '',
        vote_average: resolvedItem.vote_average ?? null,
        release_date: resolvedItem.release_date || resolvedItem.first_air_date || '',
        media_type: itemType
      });
      setIsInList(true);
      showToast('Adicionado à Minha Lista!', 'success');
    }
  };

  const handlePlayClick = (e) => {
    e.stopPropagation();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsExpanded(false);
    if (onPlayItem) {
      onPlayItem(item.id, itemType, resolvedItem);
    } else if (onClickItem) {
      onClickItem(item.id, itemType, 'play', resolvedItem);
    }
  };

  const handleInfoClick = (e) => {
    e.stopPropagation();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsExpanded(false);
    if (onClickItem) {
      onClickItem(item.id, itemType, 'info');
    }
  };

  const handleRemoveClick = (e) => {
    e.stopPropagation();
    if (onRemove) {
      onRemove(resolvedItem);
    }
  };

  const releaseYear = (
    resolvedItem.release_date ||
    resolvedItem.first_air_date ||
    ''
  ).substring(0, 4);
  const relevance =
    resolvedItem.vote_average && Number(resolvedItem.vote_average) > 0
      ? Math.round(Number(resolvedItem.vote_average) * 10)
      : null;
  const titleText = resolvedItem.title || resolvedItem.name;

  let genreNames = [];
  if (resolvedItem.genre_ids?.length > 0) {
    genreNames = resolvedItem.genre_ids.slice(0, 3).map((gid) => GENRE_MAP[gid]).filter(Boolean);
  } else if (resolvedItem.genres?.length > 0) {
    genreNames = resolvedItem.genres.slice(0, 3).map((g) => g.name);
  }

  const baseImageSrc = isLandscape
    ? `${IMG_POSTER_URL}${resolvedItem.backdrop_path || posterPath}`
    : `${IMG_POSTER_URL}${posterPath || backdropPath}`;

  const previewBackdropSrc = `${IMG_BASE_URL}${backdropPath || posterPath}`;

  return (
    <>
      {/* Base Card Tile */}
      <div
        ref={cardRef}
        onClick={handleInfoClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleBaseMouseLeave}
        className={`relative cursor-pointer overflow-hidden rounded-[4px] bg-[#181818] select-none group transition-transform duration-200 hover:brightness-110 ${
          isLandscape ? 'aspect-video w-full' : 'aspect-[2/3] w-full'
        }`}
      >
        <img
          src={baseImageSrc}
          alt={titleText}
          className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
            isLandscape && !resolvedItem.backdrop_path ? 'object-top' : 'object-center'
          }`}
          loading="lazy"
        />

        {/* Official Netflix Logo Overlay on 16:9 Cards */}
        {isLandscape && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent pt-10 pb-3 px-3.5 flex items-end justify-start pointer-events-none">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={titleText}
                className="max-h-9 sm:max-h-11 max-w-[78%] object-contain object-left-bottom drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] animate-fade-in"
                loading="lazy"
              />
            ) : (
              <span className="text-white text-xs sm:text-[13px] font-bold leading-tight line-clamp-1 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                {titleText}
              </span>
            )}
          </div>
        )}

        {/* Portrait Hover Title Fallback */}
        {!isLandscape && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent pt-10 pb-2.5 px-2.5 text-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
            <span className="text-white text-xs font-semibold leading-tight line-clamp-2">
              {titleText}
            </span>
          </div>
        )}

        {/* Optional Netflix Red Progress Bar + Episode / Remaining Time Label */}
        {showProgress && progressWidth > 0 && (
          <>
            {remainingMins !== null && (
              <div className="absolute left-1.5 bottom-2 z-10 pointer-events-none px-1.5 py-0.5 rounded-[3px] bg-black/80 border border-white/15 text-[10px] font-semibold text-zinc-100 leading-tight shadow">
                {itemType === 'tv' && item.season && item.episode
                  ? `T${item.season}·E${String(item.episode).padStart(2, '0')} • ${remainingMins}m`
                  : `${remainingMins}m restantes`}
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-zinc-700/90 pointer-events-none z-10">
              <div className="h-full bg-[#E50914]" style={{ width: `${progressWidth}%` }} />
            </div>
          </>
        )}

        {/* Remove button for History / Minha Lista */}
        {showRemoveButton && (
          <button
            type="button"
            onClick={handleRemoveClick}
            className="absolute top-2 right-2 z-20 w-7 h-7 rounded-full bg-black/80 hover:bg-[#E50914] text-white flex items-center justify-center border border-white/25 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-all duration-150 cursor-pointer"
            title="Remover"
            aria-label="Remover"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Zero-Clipping Floating Netflix Preview Portal */}
      {isExpanded &&
        portalCoords &&
        createPortal(
          <div
            ref={portalRef}
            onClick={handleInfoClick}
            onMouseLeave={handlePortalMouseLeave}
            style={{
              position: 'fixed',
              top: `${portalCoords.top}px`,
              left: `${portalCoords.left}px`,
              width: `${portalCoords.width}px`,
              minHeight: !isLandscape && portalCoords.minHeight ? `${portalCoords.minHeight}px` : undefined
            }}
            className="z-[80] bg-[#181818] rounded-md shadow-[0_20px_55px_rgba(0,0,0,0.95)] border border-white/15 overflow-hidden cursor-pointer animate-hover-card select-none flex flex-col"
          >
            {isLandscape ? (
              <div className="relative w-full aspect-video bg-zinc-900 overflow-hidden shrink-0">
                <img
                  src={previewBackdropSrc}
                  alt={titleText}
                  className={`w-full h-full object-cover ${
                    !resolvedItem.backdrop_path ? 'object-top' : 'object-center'
                  }`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#181818] via-black/20 to-transparent" />

                <div className="absolute bottom-2.5 left-3.5 right-3.5 pointer-events-none">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={titleText}
                      className="max-h-10 max-w-[75%] object-contain object-left-bottom drop-shadow-[0_4px_10px_rgba(0,0,0,0.95)]"
                    />
                  ) : (
                    <h4 className="text-white font-bold text-sm leading-tight line-clamp-1 drop-shadow-md">
                      {titleText}
                    </h4>
                  )}
                </div>

                {showRemoveButton && (
                  <button
                    type="button"
                    onClick={(e) => {
                      setIsExpanded(false);
                      handleRemoveClick(e);
                    }}
                    className="absolute top-2.5 right-2.5 z-20 w-7 h-7 rounded-full bg-black/80 hover:bg-[#E50914] text-white flex items-center justify-center border border-white/25 transition-colors cursor-pointer"
                    title="Remover"
                    aria-label="Remover"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {showProgress && progressWidth > 0 && (
                  <div className="absolute inset-x-0 bottom-0 h-[3px] bg-zinc-700/90 pointer-events-none z-20">
                    <div className="h-full bg-[#E50914]" style={{ width: `${progressWidth}%` }} />
                  </div>
                )}
              </div>
            ) : (
              <div className="relative w-full aspect-[4/5] bg-zinc-900 overflow-hidden shrink-0">
                <img
                  src={`${IMG_POSTER_URL}${posterPath || backdropPath}`}
                  alt={titleText}
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#181818] via-[#181818]/65 to-transparent pointer-events-none" />

                {/* Official TMDB Title Logo (or fallback headline) at bottom of expanded card */}
                <div className="absolute bottom-3 left-3.5 right-3.5 pointer-events-none z-10">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={titleText}
                      className="max-h-12 max-w-[82%] object-contain object-left-bottom drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] animate-fade-in"
                    />
                  ) : (
                    <h4 className="text-white font-bold text-sm leading-tight line-clamp-1 drop-shadow-md">
                      {titleText}
                    </h4>
                  )}
                </div>

                {showRemoveButton && (
                  <button
                    type="button"
                    onClick={(e) => {
                      setIsExpanded(false);
                      handleRemoveClick(e);
                    }}
                    className="absolute top-2.5 right-2.5 z-20 w-7 h-7 rounded-full bg-black/80 hover:bg-[#E50914] text-white flex items-center justify-center border border-white/25 transition-colors cursor-pointer"
                    title="Remover"
                    aria-label="Remover"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {showProgress && progressWidth > 0 && (
                  <div className="absolute inset-x-0 bottom-0 h-[3px] bg-zinc-700/90 pointer-events-none z-20">
                    <div className="h-full bg-[#E50914]" style={{ width: `${progressWidth}%` }} />
                  </div>
                )}
              </div>
            )}

            <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePlayClick}
                    className="w-9 h-9 rounded-full bg-white hover:bg-white/85 text-black flex items-center justify-center transition-all cursor-pointer shadow-md active:scale-95"
                    title="Assistir"
                    aria-label="Assistir"
                  >
                    <Play className="w-4 h-4 fill-black ml-0.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleMyList}
                    className={`w-9 h-9 rounded-full border-2 flex items-center justify-center transition-all cursor-pointer ${
                      isInList
                        ? 'border-white bg-white/15 text-white'
                        : 'border-zinc-400 hover:border-white bg-black/30 text-white'
                    }`}
                    title={isInList ? 'Remover da Minha Lista' : 'Adicionar à Minha Lista'}
                    aria-label={isInList ? 'Remover da Minha Lista' : 'Adicionar à Minha Lista'}
                  >
                    {isInList ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleInfoClick}
                  className="w-9 h-9 rounded-full border-2 border-zinc-400 hover:border-white bg-black/30 text-white flex items-center justify-center transition-all cursor-pointer"
                  title="Mais informações"
                  aria-label="Mais informações"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                {relevance !== null && (
                  <span className="text-[#46d369] font-bold">{relevance}% relevante</span>
                )}
                {resolvedItem.vote_average ? (
                  <span className="inline-flex items-center gap-0.5 text-amber-400 font-bold text-[11px]">
                    <Star className="w-3 h-3 fill-amber-400 stroke-amber-400" />
                    {Number(resolvedItem.vote_average).toFixed(1)}
                  </span>
                ) : null}
                {releaseYear && <span className="text-zinc-300">{releaseYear}</span>}
                <span className="border border-white/35 text-zinc-300 px-1 py-0.5 rounded-[2px] text-[9px] font-bold leading-none uppercase">
                  {itemType === 'movie' ? 'Filme' : 'Série'}
                </span>
                <span className="border border-white/35 text-zinc-300 px-1 py-0.5 rounded-[2px] text-[9px] font-bold leading-none">
                  HD
                </span>
              </div>

              {genreNames.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-300 font-medium line-clamp-1">
                  {genreNames.map((g, idx) => (
                    <React.Fragment key={g}>
                      <span>{g}</span>
                      {idx < genreNames.length - 1 && (
                        <span className="text-zinc-500 text-[9px]">•</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

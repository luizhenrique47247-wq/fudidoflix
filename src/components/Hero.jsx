import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Play,
  Info,
  Plus,
  Check,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  Film,
  Star
} from 'lucide-react';
import { fetchTMDB, IMG_BASE_URL } from '../services/api';
import * as Storage from '../services/storageService';
import AgeRatingBadge from './AgeRatingBadge';
import { showToast } from './ToastContainer';

const heroMetaCache = new Map();

export default function Hero({ item, items, onPlay, onInfo, paused = false }) {
  const heroList = useMemo(() => {
    if (Array.isArray(items) && items.length > 0) return items.slice(0, 5);
    return item ? [item] : [];
  }, [items, item]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [logoUrl, setLogoUrl] = useState(null);
  const [trailerKey, setTrailerKey] = useState(null);
  const [showTrailerVideo, setShowTrailerVideo] = useState(false);
  const [trailerEnabled, setTrailerEnabled] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [ageRating, setAgeRating] = useState('L');
  const [isHovered, setIsHovered] = useState(false);
  const [isInList, setIsInList] = useState(false);
  const [isHeroVisible, setIsHeroVisible] = useState(true);
  const [isDocHidden, setIsDocHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );

  const heroSectionRef = useRef(null);
  const iframeRef = useRef(null);
  const trailerDelayRef = useRef(null);
  const touchStartXRef = useRef(null);

  useEffect(() => {
    setActiveIndex(0);
  }, [heroList]);

  const activeItem = heroList[activeIndex] || heroList[0] || null;
  const itemType = activeItem
    ? activeItem.media_type || (activeItem.title ? 'movie' : 'tv')
    : 'movie';

  // Keep My List status synced for active hero item
  useEffect(() => {
    if (!activeItem) return;
    setIsInList(Storage.isItemInMyList(activeItem.id, itemType));

    const handleStorageUpdate = () => {
      setIsInList(Storage.isItemInMyList(activeItem.id, itemType));
    };
    window.addEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
    return () => window.removeEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
  }, [activeItem, itemType]);

  useEffect(() => {
    const onVisibility = () => setIsDocHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    const el = heroSectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsHeroVisible(entry.isIntersecting);
      },
      { threshold: 0.15 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [activeItem?.id]);

  // Fetch logo, YouTube trailer key, and BR maturity rating for the active item
  useEffect(() => {
    if (!activeItem) return;
    let cancelled = false;

    setShowTrailerVideo(false);
    setIsMuted(true);
    if (trailerDelayRef.current) clearTimeout(trailerDelayRef.current);

    const cacheKey = `${itemType}-${activeItem.id}`;
    const cached = heroMetaCache.get(cacheKey);
    if (cached) {
      setLogoUrl(cached.logoUrl);
      setTrailerKey(cached.trailerKey);
      setAgeRating(cached.ageRating);
      return () => {
        cancelled = true;
      };
    }

    setLogoUrl(null);
    setTrailerKey(null);
    setAgeRating('L');

    const certEndpoint =
      itemType === 'movie'
        ? `/movie/${activeItem.id}/release_dates`
        : `/tv/${activeItem.id}/content_ratings`;

    Promise.all([
      fetchTMDB(`/${itemType}/${activeItem.id}/images?include_image_language=pt,en,null`),
      fetchTMDB(`/${itemType}/${activeItem.id}/videos`),
      fetchTMDB(certEndpoint)
    ])
      .then(([imagesData, videosData, certData]) => {
        if (cancelled) return;

        // 1. Logo
        let nextLogoUrl = null;
        if (imagesData?.logos?.length > 0) {
          const ptLogo = imagesData.logos.find((l) => l.iso_639_1 === 'pt');
          const enLogo = imagesData.logos.find((l) => l.iso_639_1 === 'en');
          const chosenLogo = ptLogo || enLogo || imagesData.logos[0];
          if (chosenLogo) {
            nextLogoUrl = `${IMG_BASE_URL}${chosenLogo.file_path}`;
          }
        }
        setLogoUrl(nextLogoUrl);

        // 2. YouTube trailer key
        let nextTrailerKey = null;
        if (videosData?.results?.length > 0) {
          const yt = videosData.results.filter((v) => v.site === 'YouTube');
          const chosenVideo =
            yt.find((v) => v.type === 'Trailer' && v.official && v.iso_639_1 === 'pt') ||
            yt.find((v) => v.type === 'Trailer' && v.official && v.iso_639_1 === 'en') ||
            yt.find((v) => v.type === 'Trailer') ||
            yt.find((v) => v.type === 'Teaser');
          if (chosenVideo?.key) {
            nextTrailerKey = chosenVideo.key;
          }
        }
        setTrailerKey(nextTrailerKey);

        // 3. Brazilian ClassInd rating
        let rating = 'L';
        if (certData?.results) {
          const br = certData.results.find((r) => r.iso_3166_1 === 'BR');
          if (br) {
            if (itemType === 'movie' && br.release_dates?.length > 0) {
              rating = br.release_dates.find((rd) => rd.certification)?.certification || 'L';
            } else if (itemType === 'tv') {
              rating = br.rating || 'L';
            }
          }
        }
        const finalRating = rating === '' ? 'L' : rating;
        setAgeRating(finalRating);

        heroMetaCache.set(cacheKey, {
          logoUrl: nextLogoUrl,
          trailerKey: nextTrailerKey,
          ageRating: finalRating
        });
      })
      .catch((e) => console.error('Erro ao carregar metadados do Hero:', e));

    return () => {
      cancelled = true;
      if (trailerDelayRef.current) clearTimeout(trailerDelayRef.current);
    };
  }, [activeItem?.id, itemType]);

  // Delayed auto-start of muted trailer on desktop when enabled (paused when modal opens, scrolled out, or tab hidden)
  useEffect(() => {
    if (trailerDelayRef.current) clearTimeout(trailerDelayRef.current);
    if (paused || !isHeroVisible || isDocHidden || !trailerKey || !trailerEnabled) {
      setShowTrailerVideo(false);
      return;
    }

    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    if (!isDesktop) return;

    trailerDelayRef.current = setTimeout(() => {
      if (!document.hidden && !paused && isHeroVisible) {
        setShowTrailerVideo(true);
      }
    }, 2400);

    return () => {
      if (trailerDelayRef.current) clearTimeout(trailerDelayRef.current);
    };
  }, [trailerKey, trailerEnabled, paused, isHeroVisible, isDocHidden]);

  // Auto-rotate hero slides when trailer video isn't actively playing and no modal is open
  useEffect(() => {
    if (paused || !isHeroVisible || isDocHidden || heroList.length <= 1 || isHovered || showTrailerVideo) {
      return;
    }

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % heroList.length);
    }, 12000);

    return () => clearInterval(timer);
  }, [paused, isHeroVisible, isDocHidden, heroList.length, isHovered, showTrailerVideo]);

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({
          event: 'command',
          func: nextMuted ? 'mute' : 'unMute',
          args: []
        }),
        '*'
      );
    } catch {
      // Ignore cross-origin postMessage failures
    }
  };

  const handleToggleTrailer = () => {
    if (!trailerKey) return;
    if (showTrailerVideo) {
      setTrailerEnabled(false);
      setShowTrailerVideo(false);
    } else {
      setTrailerEnabled(true);
      setShowTrailerVideo(true);
    }
  };

  const handleToggleMyList = () => {
    if (!activeItem) return;
    if (isInList) {
      Storage.removeFromMyList(activeItem.id, itemType);
      setIsInList(false);
      showToast('Removido da Minha Lista', 'info');
    } else {
      Storage.saveToMyList({
        id: activeItem.id,
        type: itemType,
        title: activeItem.title || activeItem.name,
        poster_path: activeItem.poster_path,
        backdrop_path: activeItem.backdrop_path || '',
        vote_average: activeItem.vote_average ?? null,
        release_date: activeItem.release_date || activeItem.first_air_date || '',
        media_type: itemType
      });
      setIsInList(true);
      showToast('Adicionado à Minha Lista!', 'success');
    }
  };

  if (!activeItem) {
    return (
      <section className="relative h-[85vh] md:h-[92vh] min-h-[520px] w-full bg-[#141414] flex items-end pb-28 md:pb-36 px-6 md:px-14 overflow-hidden">
        <div className="absolute inset-0 skeleton-shimmer opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/40 to-transparent" />
        <div className="relative z-10 w-full max-w-xl space-y-4">
          <div className="h-4 w-28 rounded bg-zinc-800 skeleton-shimmer" />
          <div className="h-14 w-80 max-w-full rounded bg-zinc-800 skeleton-shimmer" />
          <div className="h-4 w-full rounded bg-zinc-800/80 skeleton-shimmer" />
          <div className="h-4 w-4/5 rounded bg-zinc-800/80 skeleton-shimmer" />
          <div className="flex gap-3 pt-2">
            <div className="h-11 w-32 rounded-[4px] bg-zinc-800 skeleton-shimmer" />
            <div className="h-11 w-44 rounded-[4px] bg-zinc-800 skeleton-shimmer" />
          </div>
        </div>
      </section>
    );
  }

  const backdropUrl = activeItem.backdrop_path
    ? `${IMG_BASE_URL}${activeItem.backdrop_path}`
    : activeItem.poster_path
    ? `${IMG_BASE_URL}${activeItem.poster_path}`
    : '';
  const releaseYear = (activeItem.release_date || activeItem.first_air_date || '').substring(0, 4);
  const voteScore = activeItem.vote_average ? activeItem.vote_average.toFixed(1) : null;
  const matchPercent =
    activeItem.vote_average && Number(activeItem.vote_average) > 0
      ? Math.round(Number(activeItem.vote_average) * 10)
      : null;

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e) => {
    if (touchStartXRef.current === null || heroList.length <= 1) return;
    const endX = e.changedTouches?.[0]?.clientX;
    if (typeof endX !== 'number') return;
    const diff = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(diff) > 48) {
      if (diff < 0) {
        setActiveIndex((prev) => (prev + 1) % heroList.length);
      } else {
        setActiveIndex((prev) => (prev - 1 + heroList.length) % heroList.length);
      }
    }
  };

  return (
    <section
      id="hero"
      ref={heroSectionRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative h-[86vh] md:h-[94vh] min-h-[540px] w-full overflow-hidden flex items-end pb-32 md:pb-40 bg-[#141414] group/hero"
    >
      {/* Background High-Res Image */}
      {backdropUrl && (
        <img
          key={`bg-${activeItem.id}`}
          src={backdropUrl}
          alt={activeItem.title || activeItem.name}
          className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-1000 animate-fade-in ${
            showTrailerVideo ? 'opacity-25' : 'opacity-100'
          }`}
        />
      )}

      {/* Optional Muted Background YouTube Trailer */}
      {showTrailerVideo && trailerKey && (
        <div className="absolute inset-0 overflow-hidden pointer-events-none animate-fade-in">
          <iframe
            ref={iframeRef}
            key={`trailer-${trailerKey}`}
            src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&loop=1&playlist=${trailerKey}&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(
              window.location.origin
            )}`}
            title="Trailer em destaque"
            allow="autoplay; encrypted-media"
            className="w-full h-full scale-[1.35] pointer-events-none"
          />
        </div>
      )}

      {/* Official Netflix Multi-Layer Vignettes */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#141414]/90 via-[#141414]/45 to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/25 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/75 to-transparent pointer-events-none" />

      {/* Left/Right Billboard Slide Arrows */}
      {heroList.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => setActiveIndex((prev) => (prev - 1 + heroList.length) % heroList.length)}
            className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 w-10 h-16 items-center justify-center text-white/60 hover:text-white opacity-0 group-hover/hero:opacity-100 transition-opacity cursor-pointer"
            aria-label="Destaque anterior"
          >
            <ChevronLeft className="w-8 h-8" />
          </button>
          <button
            type="button"
            onClick={() => setActiveIndex((prev) => (prev + 1) % heroList.length)}
            className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 w-10 h-16 items-center justify-center text-white/60 hover:text-white opacity-0 group-hover/hero:opacity-100 transition-opacity cursor-pointer"
            aria-label="Próximo destaque"
          >
            <ChevronRight className="w-8 h-8" />
          </button>
        </>
      )}

      {/* Left Stack: Netflix Badge, Logo, Metadata, Synopsis, CTAs */}
      <div className="relative z-20 w-full px-5 sm:px-8 md:px-14 flex flex-col items-start md:max-w-[44rem]">
        {/* Authentic Netflix Series/Film Identifier */}
        <div className="flex items-center gap-2 mb-2.5 select-none">
          <span className="font-brand text-[#E50914] text-2xl sm:text-[28px] leading-none">
            F
          </span>
          <span className="text-[11px] sm:text-xs font-bold tracking-[0.32em] text-zinc-200 uppercase">
            {itemType === 'movie' ? 'FILME' : 'SÉRIE'}
          </span>
        </div>

        {/* Title Logo or Crisp Fallback Headline */}
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={activeItem.title || activeItem.name}
            className="max-h-24 sm:max-h-32 md:max-h-40 max-w-[260px] sm:max-w-[380px] md:max-w-[440px] object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.9)] select-none mb-3.5 animate-fade-in"
          />
        ) : (
          <h2 className="text-3xl sm:text-5xl md:text-6xl font-black text-white leading-[1.06] drop-shadow-[0_6px_20px_rgba(0,0,0,0.9)] line-clamp-2 select-none tracking-tight mb-3.5">
            {activeItem.title || activeItem.name}
          </h2>
        )}

        {/* Quick Metadata Line */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm font-semibold mb-3 select-none">
          {matchPercent !== null && (
            <span className="text-[#46d369] font-bold">{matchPercent}% relevante</span>
          )}
          {releaseYear && <span className="text-zinc-300">{releaseYear}</span>}
          {voteScore && (
            <span className="inline-flex items-center gap-1 text-amber-400 font-bold">
              <Star className="w-3.5 h-3.5 fill-amber-400 stroke-amber-400" />
              {voteScore}
            </span>
          )}
          <span className="border border-white/40 text-zinc-200 px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold leading-none">
            HD
          </span>
        </div>

        {/* Overview */}
        <p className="text-sm sm:text-base md:text-[17px] text-zinc-100/95 font-normal leading-relaxed drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] line-clamp-3 max-w-xl mb-5 select-none">
          {activeItem.overview || 'Nenhuma descrição disponível no momento.'}
        </p>

        {/* Official Netflix CTA Row */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onPlay(activeItem.id, itemType, activeItem)}
            className="flex items-center justify-center gap-2 px-6 sm:px-7 py-2.5 sm:py-3 bg-white hover:bg-white/80 active:scale-[0.98] text-black font-bold rounded-[4px] transition-all shadow-lg text-sm sm:text-base cursor-pointer"
          >
            <Play className="w-5 h-5 fill-black stroke-black" />
            <span>Assistir</span>
          </button>

          <button
            type="button"
            onClick={() => onInfo(activeItem.id, itemType)}
            className="flex items-center justify-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 bg-[#6d6d6e]/70 hover:bg-[#6d6d6e]/50 active:scale-[0.98] text-white font-bold rounded-[4px] backdrop-blur-sm transition-all shadow-lg text-sm sm:text-base cursor-pointer"
          >
            <Info className="w-5 h-5" />
            <span>Mais informações</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMyList}
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full border-2 flex items-center justify-center transition-all cursor-pointer backdrop-blur-sm ${
              isInList
                ? 'border-white bg-white/15 text-white'
                : 'border-white/55 bg-black/40 hover:border-white text-white'
            }`}
            title={isInList ? 'Remover da Minha Lista' : 'Adicionar à Minha Lista'}
            aria-label={isInList ? 'Remover da Minha Lista' : 'Adicionar à Minha Lista'}
          >
            {isInList ? <Check className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Bottom-Right Netflix Audio / Trailer Toggle / Maturity Strip & Slide Indicators */}
      <div className="absolute right-0 bottom-14 md:bottom-40 z-20 flex flex-col items-end gap-3 md:gap-4">
        <div className="flex items-center gap-3">
          {trailerKey && (
            <>
              {showTrailerVideo && (
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-white/60 bg-black/40 hover:bg-white/15 text-white flex items-center justify-center transition-all cursor-pointer backdrop-blur-sm"
                  title={isMuted ? 'Ativar som do trailer' : 'Silenciar trailer'}
                  aria-label={isMuted ? 'Ativar som do trailer' : 'Silenciar trailer'}
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleTrailer}
                className={`hidden md:flex w-9 h-9 sm:w-10 sm:h-10 rounded-full border transition-all cursor-pointer backdrop-blur-sm items-center justify-center ${
                  showTrailerVideo
                    ? 'border-white bg-white/20 text-white'
                    : 'border-white/60 bg-black/40 hover:bg-white/15 text-zinc-200'
                }`}
                title={showTrailerVideo ? 'Pausar prévia' : 'Ver prévia (trailer)'}
                aria-label="Alternar prévia"
              >
                <Film className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Classic Netflix Maturity Strip */}
          <div className="bg-[#141414]/70 border-l-[3px] border-zinc-300 pl-3 pr-5 sm:pr-8 py-1.5 backdrop-blur-sm flex items-center">
            <AgeRatingBadge rating={ageRating} />
          </div>
        </div>

        {/* Thin Billboard Slide Indicators */}
        {heroList.length > 1 && (
          <div className="flex items-center gap-1 pr-5 sm:pr-14">
            {heroList.map((entry, idx) => (
              <button
                key={entry.id || idx}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className="py-2.5 px-0.5 cursor-pointer flex items-center"
                aria-label={`Destaque ${idx + 1}`}
              >
                <span
                  className={`block h-[3px] transition-all duration-300 rounded-full ${
                    idx === activeIndex ? 'w-6 bg-white' : 'w-3 bg-white/35 hover:bg-white/60'
                  }`}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

import React, { useRef, useState, useEffect, useId, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import NetflixHoverCard from './NetflixHoverCard';

export default function MediaCarousel({
  title,
  items,
  onClickItem,
  isTop10 = false,
  variant,
  showProgress = false,
  showRemoveButton = false,
  onRemove = null,
  type
}) {
  const containerRef = useRef(null);
  const rafRef = useRef(null);
  const svgGradPrefix = useId().replace(/:/g, '');
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(false);
  const [pageInfo, setPageInfo] = useState({ current: 0, total: 1 });

  const resolvedVariant = variant || 'portrait';

  const measureScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const nextLeft = scrollLeft > 12;
    const nextRight = scrollLeft < scrollWidth - clientWidth - 12;
    setShowLeftArrow((prev) => (prev === nextLeft ? prev : nextLeft));
    setShowRightArrow((prev) => (prev === nextRight ? prev : nextRight));

    const totalPages = Math.max(1, Math.min(6, Math.ceil(scrollWidth / Math.max(1, clientWidth))));
    const maxScroll = Math.max(1, scrollWidth - clientWidth);
    const current = Math.min(totalPages - 1, Math.round((scrollLeft / maxScroll) * (totalPages - 1)));
    setPageInfo((prev) =>
      prev.current === current && prev.total === totalPages ? prev : { current, total: totalPages }
    );
  }, []);

  const checkScroll = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      measureScroll();
    });
  }, [measureScroll]);

  useEffect(() => {
    measureScroll();
    window.addEventListener('resize', checkScroll, { passive: true });
    return () => {
      window.removeEventListener('resize', checkScroll);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [items, measureScroll, checkScroll]);

  const scroll = (direction) => {
    const el = containerRef.current;
    if (!el) return;
    // Scroll ~80% of visible row width like official Netflix
    const step = Math.max(240, el.clientWidth * 0.82);
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  let validItems = (items || []).filter((item) => item.poster_path || item.backdrop_path);
  if (isTop10) {
    validItems = validItems.slice(0, 10);
  }

  if (validItems.length === 0) {
    return null;
  }

  return (
    <div className="row-wrapper relative group/row select-none">
      {/* Row Title + Subtle Netflix Page Indicator Bars */}
      <div className="flex items-center justify-between px-4 md:px-14 mb-2.5">
        <h2 className="text-base sm:text-lg md:text-[21px] font-bold text-[#e5e5e5] group-hover/row:text-white transition-colors tracking-tight flex items-center gap-2">
          {title}
        </h2>

        {pageInfo.total > 1 && (
          <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover/row:opacity-100 transition-opacity duration-200">
            {Array.from({ length: pageInfo.total }).map((_, idx) => (
              <span
                key={idx}
                className={`h-[2px] w-3.5 transition-colors ${
                  idx === pageInfo.current ? 'bg-zinc-200' : 'bg-zinc-700'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      <div className="relative">
        {/* Left Arrow Button */}
        {showLeftArrow && (
          <button
            type="button"
            onClick={() => scroll(-1)}
            className="absolute left-0 top-0 bottom-0 w-10 md:w-14 z-30 flex items-center justify-center bg-black/55 hover:bg-black/75 text-white cursor-pointer transition-opacity duration-200 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 rounded-r-[4px]"
            aria-label="Rolar para esquerda"
          >
            <ChevronLeft className="w-7 h-7 md:w-9 md:h-9 transition-transform hover:scale-125" />
          </button>
        )}

        {/* Horizontal Cards Container */}
        <div
          ref={containerRef}
          onScroll={checkScroll}
          className={`carousel-container px-4 md:px-14 flex overflow-x-auto no-scrollbar scroll-smooth ${
            isTop10 ? 'gap-3 sm:gap-4 items-end' : 'gap-2 sm:gap-2.5 items-stretch'
          }`}
        >
          {validItems.map((item, index) => {
            const itemType =
              type && type !== 'anime' ? type : item.media_type || (item.title ? 'movie' : 'tv');

            if (isTop10) {
              const rank = index + 1;
              const isTen = rank === 10;
              const isOne = rank === 1;
              const viewBox = isOne ? '0 0 110 160' : '0 0 135 160';

              return (
                <div
                  key={`${item.id}-${itemType}`}
                  className="flex items-end shrink-0 group/top10"
                >
                  {/* Official Netflix Top 10 Outlined SVG Rank */}
                  <svg
                    className={`${
                      isOne ? 'w-20 sm:w-24 lg:w-28' : 'w-24 sm:w-28 lg:w-32'
                    } h-[185px] sm:h-[215px] lg:h-[245px] shrink-0 select-none z-0`}
                    viewBox={viewBox}
                  >
                    <defs>
                      <linearGradient id={`top10Stroke-${svgGradPrefix}-${rank}`} x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#9ca3af" />
                        <stop offset="55%" stopColor="#52525b" />
                        <stop offset="100%" stopColor="#27272a" />
                      </linearGradient>
                    </defs>
                    <g transform={isTen ? 'translate(-24, 0)' : undefined}>
                      <text
                        y="94%"
                        fontSize="168"
                        fontWeight="900"
                        fontFamily="'Bebas Neue', 'Impact', sans-serif"
                        fill="#141414"
                        stroke={`url(#top10Stroke-${svgGradPrefix}-${rank})`}
                        strokeWidth="4"
                        strokeLinejoin="round"
                      >
                        {isTen ? (
                          <>
                            <tspan x="8">1</tspan>
                            <tspan x="66">0</tspan>
                          </>
                        ) : (
                          <tspan x={isOne ? '36%' : '46%'} textAnchor="middle">
                            {rank}
                          </tspan>
                        )}
                      </text>
                    </g>
                  </svg>

                  <div
                    className={`shrink-0 w-[124px] sm:w-[144px] lg:w-[164px] ${
                      isOne ? '-ml-9 sm:-ml-11 lg:-ml-12' : '-ml-11 sm:-ml-13 lg:-ml-14'
                    } z-10`}
                  >
                    <NetflixHoverCard
                      item={item}
                      type={itemType}
                      variant="portrait"
                      onClickItem={onClickItem}
                    />
                  </div>
                </div>
              );
            }

            return (
              <div
                key={`${item.id}-${itemType}`}
                className={`shrink-0 ${
                  resolvedVariant === 'landscape'
                    ? 'w-[210px] sm:w-[240px] md:w-[260px] lg:w-[280px]'
                    : 'w-[140px] sm:w-[162px] md:w-[175px] lg:w-[190px]'
                }`}
              >
                <NetflixHoverCard
                  item={item}
                  type={itemType}
                  variant={resolvedVariant}
                  showProgress={showProgress}
                  showRemoveButton={showRemoveButton}
                  onRemove={onRemove}
                  onClickItem={onClickItem}
                />
              </div>
            );
          })}
        </div>

        {/* Right Arrow Button */}
        {showRightArrow && (
          <button
            type="button"
            onClick={() => scroll(1)}
            className="absolute right-0 top-0 bottom-0 w-10 md:w-14 z-30 flex items-center justify-center bg-black/55 hover:bg-black/75 text-white cursor-pointer transition-opacity duration-200 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 rounded-l-[4px]"
            aria-label="Rolar para direita"
          >
            <ChevronRight className="w-7 h-7 md:w-9 md:h-9 transition-transform hover:scale-125" />
          </button>
        )}
      </div>
    </div>
  );
}

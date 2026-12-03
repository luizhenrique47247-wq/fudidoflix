import React from 'react';

/**
 * Dark Netflix shimmer skeleton row matching landscape (16:9) or portrait (2:3) carousels.
 */
export default function SkeletonRow({ variant = 'portrait', count = 8 }) {
  const isLandscape = variant === 'landscape';

  return (
    <div className="px-4 md:px-14 space-y-3 select-none">
      <div className="h-5 w-44 rounded bg-zinc-800/80 skeleton-shimmer" />
      <div className="flex gap-2.5 overflow-hidden">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className={`shrink-0 rounded-[4px] bg-zinc-900 skeleton-shimmer border border-white/5 ${
              isLandscape
                ? 'w-[210px] sm:w-[240px] md:w-[260px] lg:w-[280px] aspect-video'
                : 'w-[140px] sm:w-[162px] md:w-[175px] lg:w-[190px] aspect-[2/3]'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

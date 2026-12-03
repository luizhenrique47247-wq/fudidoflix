import React from 'react';

/**
 * Official Brazilian ClassInd maturity rating badge (L, 10, 12, 14, 16, 18).
 */
export default function AgeRatingBadge({ rating, className = '' }) {
  const clean = (rating || 'L').toString().toUpperCase().trim();
  let bgColor = 'bg-[#00a54f] text-white';
  let label = clean;

  if (clean === 'L' || clean === 'LIVRE' || clean === '0') {
    bgColor = 'bg-[#00a54f] text-white';
    label = 'L';
  } else if (clean === '10') {
    bgColor = 'bg-[#0094d4] text-white';
  } else if (clean === '12') {
    bgColor = 'bg-[#ffcc00] text-black';
  } else if (clean === '14') {
    bgColor = 'bg-[#e67e22] text-white';
  } else if (clean === '16') {
    bgColor = 'bg-[#d32f2f] text-white';
  } else if (clean === '18') {
    bgColor = 'bg-black border border-white/30 text-white';
  }

  return (
    <span
      className={`inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-[3px] text-[11px] font-black leading-none shadow-sm select-none ${bgColor} ${className}`}
    >
      {label}
    </span>
  );
}

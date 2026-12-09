import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

/**
 * Custom dark Netflix-style dropdown replacing native <select> controls.
 */
export default function NetflixDropdown({
  value,
  options = [],
  onChange,
  placeholder = 'Selecionar',
  align = 'left',
  className = '',
  menuClassName = '',
  footerHint = '',
  columns = 1,
  onOpenChange
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const setOpenState = (next) => {
    setOpen(next);
    if (onOpenChangeRef.current) onOpenChangeRef.current(next);
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpenState(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpenState(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const selectedOption = options.find((o) => !o.divider && o.value === value);
  const gridColsClass =
    columns === 3
      ? 'grid grid-cols-2 sm:grid-cols-3 gap-x-2 gap-y-0.5 min-w-[340px] sm:min-w-[440px]'
      : columns === 2
      ? 'grid grid-cols-2 gap-x-2 gap-y-0.5 min-w-[280px] sm:min-w-[320px]'
      : 'flex flex-col min-w-[210px]';

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpenState(!open);
        }}
        className="w-full flex items-center justify-between gap-2.5 bg-black/85 hover:bg-black text-white text-xs sm:text-sm font-semibold py-2 px-3.5 rounded-[4px] border border-white/30 hover:border-white/55 transition-all cursor-pointer shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
      >
        <span className="flex items-center gap-2 truncate">
          {selectedOption?.icon && <span className="shrink-0">{selectedOption.icon}</span>}
          <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-zinc-300 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          className={`absolute top-full mt-1.5 z-[160] bg-[#141414]/95 border border-white/15 rounded-md shadow-[0_18px_45px_rgba(0,0,0,0.9)] backdrop-blur-xl py-1.5 animate-scale-up max-h-[65vh] max-w-[calc(100vw-2rem)] overflow-y-auto no-scrollbar ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${menuClassName}`}
        >
          <div className={`${gridColsClass} px-1.5`}>
            {options.map((opt, idx) => {
              if (opt.divider) {
                return (
                  <div
                    key={`div-${idx}`}
                    className={`my-1 border-t border-white/10 ${
                      columns > 1 ? 'col-span-full' : ''
                    }`}
                  />
                );
              }
              const isSelected = opt.value === value;
              return (
                <button
                  key={`${opt.value}-${idx}`}
                  type="button"
                  disabled={opt.disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (opt.disabled) return;
                    onChange(opt.value, opt);
                    setOpenState(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-[4px] text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-white/15 text-white font-bold'
                      : opt.highlight
                      ? 'text-amber-400 hover:bg-white/10 font-semibold'
                      : 'text-zinc-200 hover:bg-white/10 hover:text-white font-medium'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                    <div className="min-w-0">
                      <div className="truncate">{opt.label}</div>
                      {opt.sublabel && (
                        <div className="text-[10px] text-zinc-400 truncate font-normal">
                          {opt.sublabel}
                        </div>
                      )}
                    </div>
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-[#E50914] shrink-0" />}
                </button>
              );
            })}
          </div>

          {footerHint && (
            <div className="mt-1.5 pt-2 px-3 pb-1 border-t border-white/10 text-[11px] text-zinc-400 leading-snug">
              {footerHint}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

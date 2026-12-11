import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, Info } from 'lucide-react';

interface HelpTooltipProps {
  text: string;
  title?: string;
  position?: 'top' | 'bottom' | 'bottom-end' | 'left' | 'right';
  iconSize?: 'sm' | 'md';
  className?: string;
}

export const HelpTooltip: React.FC<HelpTooltipProps> = ({
  text,
  title,
  position = 'top',
  iconSize = 'sm',
  className = ''
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [fixedPos, setFixedPos] = useState<{ left: number; top: number } | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);

  let positionClasses = 'bottom-full mb-2 left-1/2 -translate-x-1/2';
  if (position === 'bottom') positionClasses = 'top-full mt-2 left-1/2 -translate-x-1/2';
  if (position === 'bottom-end') positionClasses = '';
  if (position === 'left') positionClasses = 'right-full mr-2 top-1/2 -translate-y-1/2';
  if (position === 'right') positionClasses = 'left-full ml-2 top-1/2 -translate-y-1/2';

  const iconDim = iconSize === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  const show = () => {
    if (position === 'bottom-end') {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (rect) {
        const width = 256;
        const margin = 8;
        setFixedPos({
          left: Math.max(margin, Math.min(rect.right - width, window.innerWidth - width - margin)),
          top: rect.bottom + margin
        });
      }
    }
    setIsVisible(true);
  };

  const tooltip = isVisible && (
    <div
      style={fixedPos ?? undefined}
      className={`${fixedPos ? 'fixed z-[100]' : 'absolute z-50'} ${positionClasses} w-64 p-2.5 bg-[var(--panel-bar)] border-2 border-yellow-300 text-white text-xs font-mono shadow-[0_0_20px_rgba(0,0,0,0.9)] pointer-events-none transition-all duration-150`}
    >
      {title && (
        <div className="font-bold text-yellow-300 border-b border-cyan-500/50 pb-1 mb-1 uppercase flex items-center gap-1.5">
          <Info className="w-3 h-3 text-cyan-300 shrink-0" />
          <span>{title}</span>
        </div>
      )}
      <p className="text-[11px] text-slate-100 leading-relaxed whitespace-normal break-words">
        {text}
      </p>
    </div>
  );

  return (
    <div
      ref={anchorRef}
      className={`relative inline-flex items-center select-none ${className}`}
      onMouseEnter={show}
      onMouseLeave={() => setIsVisible(false)}
    >
      <button
        type="button"
        className="text-cyan-300 hover:text-yellow-300 transition-colors focus:outline-none p-0.5 cursor-help"
        aria-label={title || "Help"}
      >
        <HelpCircle className={iconDim} />
      </button>

      {isVisible && (fixedPos ? createPortal(tooltip, document.body) : tooltip)}
    </div>
  );
};

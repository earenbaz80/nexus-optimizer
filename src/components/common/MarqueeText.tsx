import React, { useRef, useState, useEffect } from 'react';

interface MarqueeTextProps {
  text: string;
  className?: string;
  speedSec?: number;
  alwaysScroll?: boolean;
}

export const MarqueeText: React.FC<MarqueeTextProps> = ({
  text,
  className = '',
  speedSec,
  alwaysScroll = false
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  useEffect(() => {
    const checkOverflow = () => {
      if (containerRef.current && textRef.current) {
        const containerWidth = containerRef.current.clientWidth;
        const textWidth = textRef.current.scrollWidth;
        setIsOverflowing(textWidth > containerWidth + 1);
      }
    };

    checkOverflow();
    const timer1 = setTimeout(checkOverflow, 40);
    const timer2 = setTimeout(checkOverflow, 200);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      resizeObserver = new ResizeObserver(() => checkOverflow());
      resizeObserver.observe(containerRef.current);
    }

    window.addEventListener('resize', checkOverflow);
    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', checkOverflow);
    };
  }, [text]);

  const shouldAnimate = alwaysScroll || isOverflowing;
  const calculatedSpeed = speedSec || Math.max(6, Math.min(22, (text || '').length * 0.3));

  return (
    <div 
      ref={containerRef}
      className={`relative overflow-hidden whitespace-nowrap min-w-0 max-w-full block ${className}`}
      title={text}
    >
      {shouldAnimate ? (
        <div 
          className="inline-flex gap-6 animate-marquee min-w-max select-none will-change-transform"
          style={{ animationDuration: `${calculatedSpeed}s` }}
        >
          <span ref={textRef} className="shrink-0">{text}</span>
          <span className="shrink-0 text-cyan-400/80 font-bold">──</span>
          <span className="shrink-0">{text}</span>
          <span className="shrink-0 text-cyan-400/80 font-bold">──</span>
        </div>
      ) : (
        <span ref={textRef} className="truncate block">
          {text}
        </span>
      )}
    </div>
  );
};


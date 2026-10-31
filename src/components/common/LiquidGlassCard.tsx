import React from 'react';
import { MarqueeText } from './MarqueeText';

interface LiquidGlassCardProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'elevated' | 'amber' | 'crimson' | 'emerald' | 'cyan';
  hoverEffect?: boolean;
  title?: string;
  onClick?: () => void;
}

export const LiquidGlassCard: React.FC<LiquidGlassCardProps> = ({
  children,
  className = '',
  variant = 'default',
  hoverEffect = false,
  title,
  onClick
}) => {
  let variantClass = 'commander-panel';
  if (variant === 'elevated') variantClass = 'commander-panel-elevated';
  if (variant === 'amber') variantClass = 'commander-panel-amber';
  if (variant === 'crimson') variantClass = 'commander-panel-crimson';
  if (variant === 'emerald') variantClass = 'commander-panel-emerald';
  if (variant === 'cyan') variantClass = 'commander-panel border-cyan-300';

  const hoverClasses = hoverEffect
    ? 'transition-all duration-200 hover:border-yellow-300 hover:shadow-[0_0_20px_rgba(255,255,85,0.4)] hover:-translate-y-0.5'
    : '';

  const cursorClass = onClick ? 'cursor-pointer' : '';

  return (
    <div
      onClick={onClick}
      className={`relative w-full h-auto rounded-none p-1.5 sm:p-2 ${variantClass} ${hoverClasses} ${cursorClass} ${className}`}
    >
      {/* Optional Top Panel Ribbon Title */}
      {title && (
        <div className="commander-header-ribbon flex items-center justify-between text-xs mb-1.5 font-orbitron gap-1 overflow-hidden w-full">
          <span className="shrink-0 font-bold">╔═</span>
          <div className="flex-1 min-w-0 overflow-hidden px-1">
            <MarqueeText text={title} className="font-bold text-black uppercase tracking-wider font-orbitron" />
          </div>
          <span className="shrink-0 font-bold">═╗</span>
        </div>
      )}
      <div className="w-full h-auto min-w-0">
        {children}
      </div>
    </div>
  );
};




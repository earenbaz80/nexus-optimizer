import React from 'react';

interface DosProgressBarProps {
  value: number; // 0 to 100
  totalBlocks?: number;
  color?: 'cyan' | 'yellow' | 'emerald' | 'rose' | 'amber';
  showPercentage?: boolean;
  blockChar?: string;
  emptyChar?: string;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const DosProgressBar: React.FC<DosProgressBarProps> = ({
  value,
  totalBlocks = 40, // Expanded to 40 blocks for long MS-DOS progress bars
  color = 'cyan',
  showPercentage = true,
  blockChar = '█',
  emptyChar = '░',
  label,
  size = 'md',
  className = ''
}) => {
  const clampedValue = Math.min(100, Math.max(0, value));
  const filledCount = Math.round((clampedValue / 100) * totalBlocks);
  const emptyCount = totalBlocks - filledCount;

  const filledStr = blockChar.repeat(filledCount);
  const emptyStr = emptyChar.repeat(emptyCount);

  let textColor = 'text-cyan-300 crt-glow-cyan';
  let filledColor = 'text-cyan-400 crt-glow-cyan';
  let barBorder = 'border-cyan-400';
  let fillBg = 'bg-cyan-500/30';

  if (color === 'yellow' || color === 'amber') {
    textColor = 'text-yellow-300 crt-glow-yellow';
    filledColor = 'text-yellow-300 crt-glow-yellow';
    barBorder = 'border-yellow-400';
    fillBg = 'bg-yellow-400/30';
  } else if (color === 'emerald') {
    textColor = 'text-emerald-300 crt-glow-emerald';
    filledColor = 'text-emerald-300 crt-glow-emerald';
    barBorder = 'border-emerald-400';
    fillBg = 'bg-emerald-500/30';
  } else if (color === 'rose') {
    textColor = 'text-rose-400';
    filledColor = 'text-rose-400';
    barBorder = 'border-rose-400';
    fillBg = 'bg-rose-500/30';
  }

  let fontSize = 'text-xs';
  let barPadding = 'py-1 px-1.5';
  if (size === 'sm') {
    fontSize = 'text-[10px]';
    barPadding = 'py-0.5 px-1';
  }
  if (size === 'lg') {
    fontSize = 'text-sm font-bold';
    barPadding = 'py-1.5 px-2';
  }

  return (
    <div className={`font-mono leading-none w-full flex flex-col sm:flex-row sm:items-center gap-1.5 select-none ${fontSize} ${className}`}>
      {label && <span className="text-slate-200 shrink-0 font-bold">{label}</span>}

      {/* Main Stretched Long Progress Bar */}
      <div className={`w-full flex-1 relative flex items-center justify-between bg-[var(--panel-deep)] ${barPadding} border-2 ${barBorder} overflow-hidden shadow-[inset_0_0_10px_rgba(0,0,0,0.8)]`}>
        {/* Underlay Smooth Fluid Fill */}
        <div
          className={`absolute top-0 left-0 bottom-0 ${fillBg} transition-all duration-200 ease-out`}
          style={{ width: `${clampedValue}%` }}
        />

        {/* Overlay ASCII Block Characters */}
        <div className="relative z-10 w-full flex justify-between font-mono tracking-tighter overflow-hidden text-ellipsis whitespace-nowrap">
          <span className="text-cyan-600 font-extrabold shrink-0">[</span>
          <span className={`${filledColor} break-all flex-1 text-center font-bold tracking-widest`}>
            {filledStr}
            <span className="text-slate-600/60 font-normal">{emptyStr}</span>
          </span>
          <span className="text-cyan-600 font-extrabold shrink-0">]</span>
        </div>
      </div>

      {showPercentage && (
        <span className={`tabular-nums shrink-0 font-extrabold min-w-[48px] text-right font-orbitron tracking-wider ${textColor}`}>
          {clampedValue.toFixed(0)}%
        </span>
      )}
    </div>
  );
};

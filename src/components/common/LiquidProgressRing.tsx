import React from 'react';
import { motion } from 'motion/react';

interface LiquidProgressRingProps {
  value: number; // 0 to 100
  size?: number;
  strokeWidth?: number;
  color?: 'cyan' | 'emerald' | 'amber' | 'crimson';
  label?: string;
  sublabel?: string;
  showWave?: boolean;
}

export const LiquidProgressRing: React.FC<LiquidProgressRingProps> = ({
  value,
  size = 180,
  strokeWidth = 10,
  color = 'cyan',
  label,
  sublabel,
  showWave = true
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (value / 100) * circumference;

  let strokeColor = '#00f2fe';
  let glowColor = 'rgba(0, 242, 254, 0.4)';
  let fillColor = 'rgba(0, 242, 254, 0.15)';

  if (color === 'emerald') {
    strokeColor = '#10b981';
    glowColor = 'rgba(16, 185, 129, 0.4)';
    fillColor = 'rgba(16, 185, 129, 0.15)';
  } else if (color === 'amber') {
    strokeColor = '#facc15';
    glowColor = 'rgba(250, 204, 21, 0.4)';
    fillColor = 'rgba(250, 204, 21, 0.15)';
  } else if (color === 'crimson') {
    strokeColor = '#f43f5e';
    glowColor = 'rgba(244, 63, 94, 0.4)';
    fillColor = 'rgba(244, 63, 94, 0.15)';
  }

  return (
    <div
      className="relative flex items-center justify-center select-none"
      style={{ width: size, height: size }}
    >
      {/* Liquid Wave Tank Inside Circle */}
      {showWave && (
        <div
          className="absolute rounded-full overflow-hidden flex items-end justify-center pointer-events-none"
          style={{
            width: size - strokeWidth * 2 - 4,
            height: size - strokeWidth * 2 - 4,
            background: 'rgba(3, 12, 35, 0.85)'
          }}
        >
          {/* Animated Liquid Surface */}
          <div
            className="w-full relative transition-all duration-700 ease-out"
            style={{
              height: `${Math.min(100, Math.max(5, value))}%`,
              backgroundColor: fillColor
            }}
          >
            {/* Liquid Wave SVG Mask */}
            <div className="absolute -top-3 left-0 right-0 w-[200%] h-4 overflow-hidden opacity-60">
              <svg
                viewBox="0 0 1200 120"
                preserveAspectRatio="none"
                className="w-full h-full animate-liquid-wave fill-current"
                style={{ color: strokeColor }}
              >
                <path d="M0,0 C150,90 350,-40 500,50 C650,140 900,-30 1200,40 L1200,120 L0,120 Z" />
              </svg>
            </div>
            {/* Ambient Refraction Highlight */}
            <div className="absolute inset-0 bg-gradient-to-t from-transparent via-cyan-400/5 to-white/10" />
          </div>
        </div>
      )}

      {/* SVG Outer Rings */}
      <svg
        width={size}
        height={size}
        className="transform -rotate-90 relative z-10"
      >
        {/* Background Track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="rgba(15, 35, 75, 0.6)"
          strokeWidth={strokeWidth}
          fill="transparent"
        />

        {/* Dynamic Glowing Value Arc */}
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          fill="transparent"
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
          style={{
            strokeDasharray: circumference,
            filter: `drop-shadow(0 0 8px ${glowColor})`
          }}
        />
      </svg>

      {/* Center Metrics Content */}
      <div className="absolute z-20 flex flex-col items-center justify-center text-center pointer-events-none">
        <span className="text-3xl font-extrabold tracking-tight text-white tabular-nums drop-shadow-md">
          {label ?? `${Math.round(value)}%`}
        </span>
        {sublabel && (
          <span className="text-[11px] font-medium tracking-wider uppercase text-cyan-200/70 mt-0.5">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
};

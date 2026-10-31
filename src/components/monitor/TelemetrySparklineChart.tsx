import React from 'react';
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip, 
  CartesianGrid 
} from 'recharts';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { Activity, Clock } from 'lucide-react';

interface TooltipPayloadItem {
  value: number;
  name: string;
  color: string;
  dataKey: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
}

const CustomTooltip: React.FC<CustomTooltipProps> = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#030d28]/95 backdrop-blur-xl border border-cyan-400/40 p-2.5 rounded-lg shadow-[0_8px_24px_rgba(0,0,0,0.7)] text-xs font-mono">
        <div className="text-[10px] text-slate-400 border-b border-cyan-500/20 pb-1 mb-1.5 flex items-center justify-between gap-3">
          <span>Tiempo:</span>
          <span className="text-cyan-300 font-bold">{label}</span>
        </div>
        <div className="space-y-1">
          {payload.map((entry, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[11px] font-sans" style={{ color: entry.color }}>
                <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: entry.color }} />
                {entry.name}:
              </span>
              <span className="font-bold text-white tabular-nums">
                {entry.value}%
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return null;
};

export const TelemetrySparklineChart: React.FC = () => {
  const { telemetry } = useSystem();
  const timeSeries = telemetry.historyTimeSeries;

  // Compute 60s summary stats
  const cpuValues = timeSeries.map((p) => p.cpu);
  const ramValues = timeSeries.map((p) => p.ram);

  const cpuPeak = Math.max(...cpuValues, telemetry.cpuTotal);
  const cpuAvg = Math.round(cpuValues.reduce((a, b) => a + b, 0) / (cpuValues.length || 1));

  const ramPeak = Math.max(...ramValues, telemetry.ramPercentage);
  const ramAvg = Math.round(ramValues.reduce((a, b) => a + b, 0) / (ramValues.length || 1));

  return (
    <LiquidGlassCard variant="elevated" className="space-y-3">
      {/* Pane Title Bar in classic commander framed style */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-cyan-500/20">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-cyan-950/80 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] font-mono text-cyan-400/70 uppercase tracking-wider">
              [ C:\TELEMETRY\TIMELINE_60S ]
            </div>
            <h4 className="text-xs font-bold text-white tracking-wide">
              Historial de Rendimiento en Tiempo Real (Últimos 60 Segundos)
            </h4>
          </div>
        </div>

        {/* Legend & 60s Stats Pills */}
        <div className="flex items-center gap-4 text-xs font-mono">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#00f2fe] shadow-[0_0_8px_#00f2fe]" />
            <span className="text-slate-300 font-sans">CPU:</span>
            <span className="text-cyan-300 font-bold tabular-nums">{telemetry.cpuTotal}%</span>
            <span className="text-[10px] text-slate-400 hidden sm:inline">(Pico: {cpuPeak}% · Prom: {cpuAvg}%)</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#facc15] shadow-[0_0_8px_#facc15]" />
            <span className="text-slate-300 font-sans">RAM:</span>
            <span className="text-amber-300 font-bold tabular-nums">{telemetry.ramPercentage}%</span>
            <span className="text-[10px] text-slate-400 hidden sm:inline">(Pico: {ramPeak}% · Prom: {ramAvg}%)</span>
          </div>

          <div className="text-[11px] text-slate-400 hidden md:flex items-center gap-1">
            <Clock className="w-3 h-3 text-cyan-400" />
            <span>Ventana: 60s</span>
          </div>
        </div>
      </div>

      {/* Sparkline AreaChart Canvas */}
      <div className="w-full h-44 sm:h-52 pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={timeSeries}
            margin={{ top: 8, right: 10, left: -22, bottom: 0 }}
          >
            <defs>
              <linearGradient id="cpuGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00f2fe" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#00f2fe" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="ramGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#facc15" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#facc15" stopOpacity={0.0} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="3 3"
              stroke="rgba(0, 242, 254, 0.08)"
              vertical={false}
            />

            <XAxis
              dataKey="label"
              stroke="#475569"
              tickLine={false}
              tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'monospace' }}
              interval={4}
            />

            <YAxis
              domain={[0, 100]}
              stroke="#475569"
              tickLine={false}
              tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'monospace' }}
              tickFormatter={(v) => `${v}%`}
            />

            <Tooltip content={<CustomTooltip />} />

            <Area
              type="monotone"
              dataKey="cpu"
              name="Uso de CPU"
              stroke="#00f2fe"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#cpuGradient)"
              dot={false}
              activeDot={{ r: 4, fill: '#00f2fe', stroke: '#ffffff', strokeWidth: 1.5 }}
              isAnimationActive={false}
            />

            <Area
              type="monotone"
              dataKey="ram"
              name="Uso de RAM"
              stroke="#facc15"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#ramGradient)"
              dot={false}
              activeDot={{ r: 4, fill: '#facc15', stroke: '#ffffff', strokeWidth: 1.5 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Pane Footer Status line */}
      <div className="flex items-center justify-between pt-1 text-[11px] font-mono text-slate-400 border-t border-cyan-500/10">
        <div className="flex items-center gap-3">
          <span>FRECUENCIA DE MUESTREO: <span className="text-cyan-300">2000ms</span></span>
          <span className="text-slate-600">|</span>
          <span>ESTABILIDAD: <span className="text-emerald-400 font-bold">NOMINAL</span></span>
        </div>
        <span className="text-cyan-400/80">RECHARTS ENGINE V3.10 // LIQUID GLASS</span>
      </div>
    </LiquidGlassCard>
  );
};

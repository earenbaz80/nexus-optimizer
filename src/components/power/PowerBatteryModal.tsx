import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { useModalA11y } from '../../hooks/useModalA11y';

interface BatteryManager {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { 
  Battery, 
  BatteryCharging, 
  Zap, 
  Sparkles, 
  ShieldCheck, 
  Clock, 
  Leaf, 
  X, 
  Activity,
  Flame,
  CheckCircle2
} from 'lucide-react';
import { soundEffects } from '../../utils/audioBeep';
import { voiceSynthesizer } from '../../utils/voiceSynthesizer';

interface PowerBatteryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PowerBatteryModal: React.FC<PowerBatteryModalProps> = ({ isOpen, onClose }) => {
  const { realReport, boostProfile, setBoostProfile, showToast, soundBeepEnabled, t } = useSystem();
  const modalRef = useModalA11y(isOpen, onClose);

  // null means "not read": a desktop without a battery must not look full or charging.
  const [batterySupported, setBatterySupported] = useState<boolean | null>(null);
  const [levelPct, setLevelPct] = useState<number | null>(null);
  const [isCharging, setIsCharging] = useState<boolean | null>(null);
  const [dischargingTime, setDischargingTime] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let batteryObj: { level: number; charging: boolean; chargingTime: number; dischargingTime: number; addEventListener: (e: string, cb: () => void) => void; removeEventListener: (e: string, cb: () => void) => void } | null = null;
    let updateAll: (() => void) | null = null;

    const setupBattery = async () => {
      try {
        if ('getBattery' in navigator) {
          const getBattery = (navigator as { getBattery?: () => Promise<BatteryManager> }).getBattery;
          if (!getBattery) return;
          const battery = await getBattery();
          if (cancelled) return;
          batteryObj = battery;
          setBatterySupported(true);

          updateAll = () => {
            setLevelPct(Number.isFinite(battery.level) ? Math.round(battery.level * 100) : null);
            setIsCharging(typeof battery.charging === 'boolean' ? battery.charging : null);
            setDischargingTime(
              typeof battery.dischargingTime === 'number' &&
                Number.isFinite(battery.dischargingTime) &&
                battery.dischargingTime > 0
                ? battery.dischargingTime
                : null
            );
          };
          updateAll();

          battery.addEventListener('chargingchange', updateAll);
          battery.addEventListener('levelchange', updateAll);
          battery.addEventListener('dischargingtimechange', updateAll);
        } else {
          if (!cancelled) setBatterySupported(false);
        }
      } catch {
        if (!cancelled) setBatterySupported(false);
      }
      if (!cancelled && !batteryObj) {
        setLevelPct(null);
        setIsCharging(null);
        setDischargingTime(null);
      }
    };

    if (isOpen) {
      setupBattery();
    }

    return () => {
      cancelled = true;
      if (batteryObj && updateAll) {
        batteryObj.removeEventListener('chargingchange', updateAll);
        batteryObj.removeEventListener('levelchange', updateAll);
        batteryObj.removeEventListener('dischargingtimechange', updateAll);
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Only a finite reading from the battery API counts; never estimate from the profile.
  const formatTime = (seconds: number | null) => {
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
      return t('measurementUnavailable');
    }
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return `${h}h ${m}m`;
  };

  const handleApplyEco = () => {
    // The plan is applied by the host; the toast reports success or failure.
    void setBoostProfile('eco');
    if (soundBeepEnabled) soundEffects.scanTick();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div ref={modalRef} className="w-full max-w-2xl bg-[var(--panel-deep)] border-2 border-cyan-400 text-cyan-300 font-mono shadow-[0_0_25px_rgba(0,255,255,0.4)]">
        {/* Header */}
        <div className="bg-[var(--table-head)] text-black px-3 py-1.5 flex items-center justify-between font-bold text-xs border-b border-cyan-300">
          <div className="flex items-center gap-2">
            <Battery className="w-4 h-4 text-black" />
            <span>{t('batteryModalTitle')}</span>
          </div>
          <button
            onClick={onClose}
            className="hover:bg-[var(--chrome)] hover:text-cyan-300 p-0.5 border border-black cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-3.5 space-y-3 max-h-[85vh] overflow-y-auto">
          {/* Main Battery Gauge Card */}
          <LiquidGlassCard className="p-3">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {/* Vintage Multi-segment Battery Graphic */}
                <div className="relative w-24 h-12 border-2 border-cyan-400 bg-[var(--chrome)] p-1 flex items-center gap-0.5 shadow-[0_0_10px_rgba(0,255,255,0.3)]">
                  {/* Battery tip */}
                  <div className="absolute -right-2 top-3 w-1.5 h-6 bg-cyan-400 border border-cyan-300" />
                  
                  {Array.from({ length: 6 }).map((_, idx) => {
                    const stepThreshold = (idx + 1) * 16.6;
                    const isFilled = levelPct !== null && levelPct >= stepThreshold;
                    return (
                      <div
                        key={idx}
                        className={`flex-1 h-full transition-all ${
                          isFilled
                            ? isCharging === true
                              ? 'bg-yellow-300 animate-pulse'
                              : (levelPct ?? 0) > 20
                              ? 'bg-emerald-400'
                              : 'bg-rose-500'
                            : 'bg-slate-900 border border-slate-800'
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl font-black text-white">
                      {levelPct !== null ? `${levelPct}%` : t('measurementUnavailable')}
                    </span>
                    {isCharging === null ? (
                      <span className="text-[10px] text-slate-300 bg-[var(--panel-bar)] border border-slate-500 px-1.5 py-0.2 font-bold">
                        {t('measurementUnavailable')}
                      </span>
                    ) : isCharging ? (
                      <span className="text-[10px] text-yellow-300 bg-yellow-950 border border-yellow-500 px-1.5 py-0.2 font-bold flex items-center gap-1">
                        <Zap className="w-3 h-3 text-yellow-400 fill-current" /> CARGANDO
                      </span>
                    ) : (
                      <span className="text-[10px] text-cyan-300 bg-[var(--panel-bar)] border border-cyan-500 px-1.5 py-0.2 font-bold">
                        DESCARGANDO
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300">
                    {batterySupported === true && isCharging !== null
                      ? isCharging
                        ? t('pluggedInMains')
                        : t('onBattery')
                      : t('measurementUnavailable')}
                  </p>
                </div>
              </div>

              {/* Action Button */}
              {boostProfile !== 'eco' && (
                <button
                  onClick={handleApplyEco}
                  className="px-3.5 py-2 bg-emerald-400 text-black font-extrabold text-xs flex items-center gap-1.5 border border-white hover:bg-emerald-300 cursor-pointer active:scale-95 transition-all"
                >
                  <Leaf className="w-3.5 h-3.5" />
                  <span>{t('applyEcoProfileBtn')}</span>
                </button>
              )}
            </div>
          </LiquidGlassCard>

          {/* Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 text-center">
              <span className="text-[10px] text-slate-300 block">{t('batteryStatus')}</span>
              <span className="text-sm font-bold text-yellow-300 block">
                {isCharging === null ? t('measurementUnavailable') : isCharging ? 'Conectado AC' : 'En Batería'}
              </span>
              <span className="text-[9px] text-cyan-300">
                {batterySupported === true ? 'Sensor API del navegador' : t('measurementUnavailable')}
              </span>
            </div>

            <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 text-center">
              <span className="text-[10px] text-slate-300 block">{t('batteryHealth')}</span>
              <span className="text-sm font-bold text-emerald-300 block">
                {t('measurementUnavailable')}
              </span>
              <span className="text-[9px] text-white">
                La API del navegador no expone salud
              </span>
            </div>

            <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 text-center">
              <span className="text-[10px] text-slate-300 block">{t('dischargingTime')}</span>
              <span className="text-sm font-bold text-cyan-300 block">
                {isCharging === true ? 'Carga Completa' : formatTime(dischargingTime)}
              </span>
              <span className="text-[9px] text-slate-300">
                Lectura del sistema, sin estimaciones
              </span>
            </div>

            <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 text-center">
              <span className="text-[10px] text-slate-300 block">{t('powerRate')}</span>
              <span className="text-sm font-bold text-yellow-300 block">
                {t('measurementUnavailable')}
              </span>
              <span className="text-[9px] text-emerald-300">
                Perfil: {boostProfile.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Conservation Advice */}
          <div className="bg-[var(--panel-softest)] border border-cyan-500/40 p-2.5 text-[11px] text-slate-300 space-y-1">
            <span className="text-xs font-bold text-yellow-300 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>{t('ecoRecommendation')}:</span>
            </span>
            <p>
              Para alargar la vida útil de las baterías de Litio, mantén los ciclos de carga entre el 20% y el 80% y utiliza el <strong>Modo Eco</strong> cuando utilices el equipo para tareas ofimáticas, navegación o reproducción multimedia sin conexión a la pared.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-[var(--panel-softest)] border-t border-cyan-500/50 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-[var(--chrome)] text-cyan-300 border border-cyan-300 hover:bg-cyan-950 text-xs font-bold cursor-pointer"
          >
            [ CERRAR ]
          </button>
        </div>
      </div>
    </div>
  );
};

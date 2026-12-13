import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { DosProgressBar } from '../common/DosProgressBar';
import { 
  Scan, 
  RotateCcw, 
  StopCircle, 
  CheckCircle2, 
  Search, 
} from 'lucide-react';

export const ManualDriverScanner: React.FC = () => {
  const {
    driverPlatform,
    isScanningDrivers,
    driverScanProgress,
    driverScanCurrentDevice,
    driverScanResults,
    startManualDriverScan,
    cancelDriverScan,
    drivers,
    software,
    realReport,
    t
  } = useSystem();


  const [hwIdSearch, setHwIdSearch] = useState('');

  const handleStartScan = async () => {

    await startManualDriverScan();
  };


  return (
    <LiquidGlassCard variant="elevated" className="border-cyan-400">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pb-2 border-b border-cyan-800">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-cyan-950 border border-cyan-400 text-cyan-300">
            <Scan className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex flex-wrap items-center gap-2">
              <span>{t('manualScanTitle')}</span>
              <span className="text-[10px] px-1.5 py-0.2 bg-cyan-900/80 text-cyan-200 border border-cyan-500 font-normal">
                {driverPlatform === 'windows'
                  ? 'Windows'
                  : driverPlatform === 'linux'
                    ? 'GNU/Linux'
                    : t('measurementUnavailable')}
              </span>
            </h3>
            <p className="text-[11px] text-slate-300">
              {t('manualScanDesc')}
            </p>
          </div>
        </div>

        {/* Scan Actions */}
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          {isScanningDrivers ? (
            <button
              onClick={cancelDriverScan}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 border border-rose-300 shadow-[0_0_10px_rgba(244,63,94,0.4)] cursor-pointer"
              aria-label={t('manualScanStop')}
            >
              <StopCircle className="w-3.5 h-3.5" />
              <span>{t('manualScanStop')}</span>
            </button>
          ) : (
            <button
              onClick={handleStartScan}
              className="px-4 py-1.5 bg-gradient-to-r from-yellow-300 via-amber-300 to-yellow-400 hover:from-yellow-200 hover:to-yellow-300 text-black text-xs font-extrabold flex items-center gap-1.5 border border-yellow-100 shadow-[0_0_12px_rgba(250,204,21,0.5)] cursor-pointer active:scale-95 transition-all"
              aria-label={t('manualScanStart')}
            >
              <Scan className="w-3.5 h-3.5 text-black" />
              <span>{t('manualScanStart')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Hardware ID search over the drivers already read. */}
        <div className="mt-2.5 p-2.5 bg-[var(--panel-sunken)] border border-cyan-800 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-cyan-300 font-bold">{t('manualScanHwidTitle')}</span>
            <span className="text-[10px] text-slate-400">{t('manualScanHwidExample')}</span>
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-cyan-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder={t('manualScanHwidPlaceholder')}
                value={hwIdSearch}
                onChange={(e) => setHwIdSearch(e.target.value)}
                className="w-full bg-[var(--panel-btn)] border border-cyan-400 pl-8 pr-2 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
              />
            </div>
            {hwIdSearch && (
              <button
                onClick={() => setHwIdSearch('')}
                className="px-2 py-1 bg-slate-800 text-slate-300 text-xs border border-slate-600 hover:text-white"
              >
                {t('manualScanClear')}
              </button>
            )}
          </div>
          {hwIdSearch && (
            <div className="text-[11px] text-slate-300 bg-[var(--panel-softest)] p-2 border border-cyan-900 max-h-32 overflow-y-auto">
              <div className="font-bold text-yellow-300 mb-1">{t('manualScanMatchesTitle')}</div>
              {drivers
                .filter(d => 
                  d.hardwareId.toLowerCase().includes(hwIdSearch.toLowerCase()) ||
                  d.name.toLowerCase().includes(hwIdSearch.toLowerCase())
                )
                .map(d => (
                  <div key={d.id} className="py-0.5 border-b border-cyan-950 flex justify-between items-center">
                    <div>
                      <span className="text-white font-bold">{d.name}</span>
                      <div className="text-[10px] text-cyan-400 font-mono">{d.hardwareId || t('measurementUnavailable')}</div>
                    </div>
                    <span className={`text-[10px] px-1 border ${d.signature === 'whql' ? 'bg-emerald-950 text-emerald-300 border-emerald-500' : d.signature === 'unsigned' ? 'bg-rose-950 text-rose-300 border-rose-500' : 'bg-cyan-950 text-cyan-300 border-cyan-700'}`}>
                      {d.signature === 'whql'
                        ? 'WHQL'
                        : d.signature === 'vendor'
                        ? t('drvSigVendor')
                        : d.signature === 'unsigned'
                        ? t('drvSigInvalid')
                        : t('drvSigUnverified')}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>

      {/* In-Progress Live Visualizer */}
      {isScanningDrivers && (
        <div className="mt-3 p-2.5 bg-[var(--panel-btn)] border-2 border-yellow-300 space-y-2 animate-pulse">
          <div className="flex items-center justify-between text-xs">
            <span className="text-yellow-300 font-bold flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 animate-spin" />
              {t('manualScanScanning')}
            </span>
            <span className="text-white font-mono font-bold">{driverScanProgress}%</span>
          </div>

          <DosProgressBar value={driverScanProgress} showPercentage={false} color="cyan" />

          <div className="text-[11px] text-cyan-200 font-mono bg-[var(--panel-soft)] px-2 py-1 border border-cyan-800 truncate">
            &gt; {driverScanCurrentDevice || t('manualScanInspecting')}
          </div>
        </div>
      )}

      {/* Completed Results Summary */}
      {!isScanningDrivers && driverScanResults && (
        <div className="mt-3 p-2.5 bg-[var(--ok-surface)] border border-emerald-400 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-emerald-800 pb-1.5">
            <div className="flex items-center gap-1.5 text-xs text-emerald-300 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>{t('manualScanCompleted')}</span>
              <span className="text-[10px] text-slate-300 font-normal">({driverScanResults.lastScanTime})</span>
            </div>
            <div className="text-[11px] text-slate-300">
              {t('manualScanPlatformAudited')}{" "}
              <span className="text-cyan-300 font-bold">
                {driverPlatform ? driverPlatform.toUpperCase() : t('measurementUnavailable')}
              </span>
            </div>
          </div>

          {/* Lo leído, sin estados que el host no informa: dispositivos, su firma
              real y el único estado de actualización disponible (software). */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center text-xs">
            <div className="p-1.5 bg-[var(--panel-btn)] border border-cyan-800">
              <div className="text-lg font-bold text-white">{driverScanResults.scannedCount}</div>
              <div className="text-[10px] text-slate-300 uppercase">{t('manualScanDevicesRead')}</div>
            </div>
            <div className="p-1.5 bg-[var(--panel-btn)] border border-cyan-800">
              <div className="text-lg font-bold text-emerald-300">{driverScanResults.whqlCount}</div>
              <div className="text-[10px] text-slate-300 uppercase">{t('manualScanWhqlCount')}</div>
            </div>
            <div className="p-1.5 bg-[var(--panel-btn)] border border-amber-600">
              <div className="text-lg font-bold text-yellow-300">{driverScanResults.softwareCount}</div>
              <div className="text-[10px] text-yellow-300 uppercase">{t('manualScanSoftwareCount')}</div>
            </div>
          </div>
          <div className="text-[10px] text-slate-400 leading-snug">
            {t('manualScanFootnote')
              .replace('{drivers}', String(driverScanResults.driverCount))
              .replace('{software}', String(driverScanResults.softwareCount))}
            {t('hostNoUpdateNote')}
          </div>
        </div>
      )}
    </LiquidGlassCard>
  );
};
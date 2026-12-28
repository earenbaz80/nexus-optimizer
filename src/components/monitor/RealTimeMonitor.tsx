import React, { useEffect, useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection, readStoredSectionOpen } from '../common/CollapsibleSection';
import { MemoryPanel } from './MemoryPanel';
import { DosProgressBar } from '../common/DosProgressBar';
import { MarqueeText } from '../common/MarqueeText';
import { ramSourceKeys } from '../../shared/ramSource';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer 
} from 'recharts';
import { 
  Activity, 
  Cpu, 
  HardDrive, 
  Wifi, 
  Sparkles, 
  Zap, 
  Search, 
  Flame,
  XCircle,
  Clock,
  Monitor,
  RefreshCw,
  Battery,
  Layers,
  ShieldCheck,
  Server,
  Database,
  Gauge
} from 'lucide-react';
import { BoostProfile } from '../../types/system';
import { MeasuredValue } from '../common/MeasuredValue';
import { readAudioFromReport } from '../../shared/audioReading';
import { readCpuIdentity } from '../../shared/cpuReading';

export const RealTimeMonitor: React.FC = () => {
  const {
    telemetry,
    processes,
    killProcess,
    purgeRamNow,
    isPurgingRam,
    boostProfile,
    setBoostProfile,
    realReport,
    hostInfo,
    refreshRealHardwareReport,
    isInspectingHardware,
    refreshProcesses,
    isRefreshingProcesses,
    probeAudio,
    isProbingAudio,
    t
  } = useSystem();

  // Power state comes from the browser battery API. Chromium answers on a
  // desktop too, with charging true, so the card reads the state instead of
  // assuming a desktop. Without the API the card says "no disponible".
  const [powerReading, setPowerReading] = useState<{ onAc: boolean; levelPct: number } | null>(null);

  useEffect(() => {
    const batteryApi = (navigator as Navigator & {
      getBattery?: () => Promise<{ charging: boolean; level: number }>;
    }).getBattery;
    if (typeof batteryApi !== 'function') {
      setPowerReading(null);
      return;
    }
    let cancelled = false;
    batteryApi.call(navigator).then(
      (battery) => {
        if (cancelled) return;
        const levelPct = Math.round(Math.max(0, Math.min(1, battery.level)) * 100);
        setPowerReading({ onAc: battery.charging, levelPct });
      },
      () => {
        if (!cancelled) setPowerReading(null);
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // Audio is read on demand: nothing opens the output device until the user
  // asks for it, and until then the card says "no disponible". The reading is
  // stored in the report, so this card and the exported report show the same
  // frequency and latency.
  const audioReading = readAudioFromReport(realReport);
  const readAudioOutput = () => {
    void probeAudio();
  };

  const formatGb = (value: number | null | undefined, digits = 0): string =>
    typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(digits)} GB` : t('measurementUnavailable');

  // The raw devicePixelRatio can have 17 decimals; two are enough and keep the
  // resolution line inside its card.
  const formatPixelRatio = (value: number | null | undefined): string =>
    typeof value === 'number' && Number.isFinite(value) && value > 0
      ? String(Number(value.toFixed(2)))
      : t('measurementUnavailable');

  const cpuDetails = hostInfo?.cpuDetails || telemetry.cpuDetails;
  const ramDetails = hostInfo?.ramDetails || telemetry.ramDetails;

  // Defaults (4 cores, x86_64) are not readings: honour the detected flags.
  const cpuIdentity = readCpuIdentity(realReport?.hardware);
  // The browser reports hardwareConcurrency, which counts threads. Printing it
  // as cores showed "16 CORES · 16 THREADS" until the host answered. Cores come
  // only from the host snapshot.
  const detectedCores = hostInfo?.cpuCoresCount ?? null;
  const detectedSpeed = hostInfo?.cpuSpeedMhz || (cpuDetails?.mhz) || null;
  const detectedVendor = cpuDetails?.vendor || t('measurementUnavailable');
  const detectedModel = cpuDetails?.modelName || hostInfo?.cpuModel || t('measurementUnavailable');
  const detectedArch = cpuDetails?.architecture || hostInfo?.arch || cpuIdentity.architecture;

  const resolvedCpu = {
    vendor: detectedVendor,
    modelName: detectedModel,
    family: cpuDetails?.family ?? null,
    model: cpuDetails?.model ?? null,
    stepping: cpuDetails?.stepping ?? null,
    cores: cpuDetails?.cores ?? detectedCores ?? null,
    threads: cpuDetails?.threads ?? null,
    mhz: cpuDetails?.mhz ?? detectedSpeed ?? null,
    ghz: cpuDetails?.ghz ?? (detectedSpeed ? `${(detectedSpeed / 1000).toFixed(2)} GHz` : null),
    cacheKb: cpuDetails?.cacheKb ?? null,
    cacheMb: cpuDetails?.cacheMb ?? null,
    bogomips: cpuDetails?.bogomips ?? null,
    clflushBytes: cpuDetails?.clflushBytes ?? null,
    addressSizes: cpuDetails?.addressSizes ?? null,
    virtualization: cpuDetails?.virtualization ?? null,
    virtualizationEnabled: cpuDetails?.virtualizationEnabled ?? null,
    keyInstructions: cpuDetails?.keyInstructions ?? null,
    allFlagsCount: cpuDetails?.allFlagsCount ?? null,
    architecture: detectedArch ?? null
  };

  const detectedDeviceMemoryGb = realReport?.hardware.deviceMemoryGb;
  const totalRamMb = hostInfo?.totalMemMb || ramDetails?.totalMb || (typeof detectedDeviceMemoryGb === 'number' ? detectedDeviceMemoryGb * 1024 : 0);
  const usedRamMb = hostInfo?.usedMemMb || Math.round(telemetry.ramUsedGb * 1024);
  const freeRamMb = hostInfo?.freeMemMb || Math.max(0, totalRamMb - usedRamMb);
  const usedRamPct = hostInfo?.memPercentage ?? telemetry.ramPercentage;

  const resolvedRam = {
    ramType: ramDetails?.ramType ?? null,
    channels: ramDetails?.channels ?? null,
    totalBytes: ramDetails?.totalBytes ?? (totalRamMb * 1024 * 1024),
    totalKb: ramDetails?.totalKb ?? (totalRamMb * 1024),
    totalMb: totalRamMb,
    totalGb: ramDetails?.totalGb ?? (totalRamMb > 0 ? Number((totalRamMb / 1024).toFixed(2)) : null),
    freeMb: freeRamMb,
    availableMb: ramDetails?.availableMb ?? freeRamMb,
    usedMb: usedRamMb,
    usedPercentage: usedRamPct,
    cachedMb: ramDetails?.cachedMb ?? null,
    buffersMb: ramDetails?.buffersMb ?? null,
    activeMb: ramDetails?.activeMb ?? null,
    inactiveMb: ramDetails?.inactiveMb ?? null,
    sharedMb: ramDetails?.sharedMb ?? null,
    swapTotalMb: ramDetails?.swapTotalMb ?? null,
    swapFreeMb: ramDetails?.swapFreeMb ?? null,
    pageSizeBytes: ramDetails?.pageSizeBytes ?? null,
    pageSizeKb: ramDetails?.pageSizeKb ?? null,
    busWidth: ramDetails?.busWidth ?? null,
    architecture: ramDetails?.architecture ?? null,
    allocator: ramDetails?.allocator ?? null
  };

  const [searchProcess, setSearchProcess] = useState('');
  const [selectedProcessCategory, setSelectedProcessCategory] = useState<'all' | 'App' | 'Background Service' | 'System'>('all');
  const PROCESSES_SECTION_ID = 'monitor-processes';
  const [processesOpen, setProcessesOpen] = useState(() => readStoredSectionOpen(PROCESSES_SECTION_ID, false));

  // Re-reads the process table only, and leaves the section open so the fresh
  // rows are visible: the full hardware re-scan takes 34 s warm / 118 s cold.
  const refreshProcessList = () => {
    setProcessesOpen(true);
    void refreshProcesses();
  };

  // The table stays live only while its section is open: the 5 s telemetry
  // poll no longer reads the process list, so no other screen pays for it.
  useEffect(() => {
    if (!processesOpen) return;
    void refreshProcesses(false);
    const timer = setInterval(() => void refreshProcesses(false), 5000);
    return () => clearInterval(timer);
  }, [processesOpen, refreshProcesses]);

  const filteredProcesses = processes.filter((proc) => {
    const matchesCategory = selectedProcessCategory === 'all' || proc.category === selectedProcessCategory;
    const matchesSearch = proc.name.toLowerCase().includes(searchProcess.toLowerCase()) || proc.pid.toString().includes(searchProcess);
    return matchesCategory && matchesSearch;
  });

  // A process value the host did not report is shown as missing, not as zero.
  const formatProcessValue = (value: number | null, suffix: string) =>
    value === null ? t('measurementUnavailable') : `${value}${suffix}`;

  const profiles: { id: BoostProfile; title: string; desc: string; icon: React.ReactNode; color: string }[] = [
    {
      id: 'gaming',
      title: t('prof_gaming_title'),
      desc: t('prof_gaming_desc'),
      icon: <Flame className="w-4 h-4 text-yellow-300" />,
      color: 'border-yellow-400 bg-[var(--warn-surface)]'
    },
    {
      id: 'performance',
      title: t('prof_perf_title'),
      desc: t('prof_perf_desc'),
      icon: <Zap className="w-4 h-4 text-cyan-300" />,
      color: 'border-cyan-400 bg-[var(--panel-bar)]'
    },
    {
      id: 'eco',
      title: t('prof_eco_title'),
      desc: t('prof_eco_desc'),
      icon: <Activity className="w-4 h-4 text-emerald-300" />,
      color: 'border-emerald-400 bg-[var(--ok-surface)]'
    },
    {
      id: 'balanced',
      title: t('prof_balanced_title'),
      desc: t('prof_balanced_desc'),
      icon: <Sparkles className="w-4 h-4 text-cyan-300" />,
      color: 'border-cyan-400 bg-[var(--panel-btn)]'
    }
  ];

  // GPU temperature series: only host readings; gaps stay empty.
  const gpuTempSeries = telemetry.history.gpuTemp ?? [];
  const gpuTempData = gpuTempSeries.map((value, idx) => {
    const total = gpuTempSeries.length;
    const secondsAgo = total - 1 - idx;
    return {
      time: secondsAgo === 0 ? t('rtmNow') : `-${secondsAgo}s`,
      gpuTemp: value
    };
  });
  const gpuTempReading = telemetry.gpuTemp != null && telemetry.gpuTemp > 0 ? telemetry.gpuTemp : null;
  const gpuTempAvailable = gpuTempReading !== null || gpuTempData.some((point) => point.gpuTemp != null);

  // Map history points for Recharts sparklines
  const sparklineData = telemetry.history.cpu.map((cpuVal, idx) => {
    const total = telemetry.history.cpu.length;
    const secondsAgo = total - 1 - idx;
    const timeLabel = secondsAgo === 0 ? t('rtmNow') : `-${secondsAgo}s`;
    return {
      time: timeLabel,
      cpu: cpuVal,
      ram: telemetry.history.ram[idx] ?? telemetry.ramPercentage,
      // Missing points stay empty instead of drawing a measured zero.
      disk: telemetry.history.disk[idx] ?? null,
      net: telemetry.history.net[idx] ?? null
    };
  });

  return (
    <div className="space-y-2.5 font-mono">
      {/* 100% REAL HARDWARE & SOFTWARE INSPECTION SHEET */}
      <LiquidGlassCard variant="elevated" title={t('hw_inspect_title')}>
        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cyan-500/40 pb-1.5">
            <div className="flex items-center gap-2">
              <Monitor className="w-4 h-4 text-cyan-300" />
              <div>
                <span className="text-xs font-bold text-white uppercase block">
                  {t('hw_specs_title')}
                </span>
                <span className="text-[10px] text-slate-300">
                  {realReport
                    ? t('rtmLastInspection').replace('{time}', realReport.inspectionTimestamp)
                    : '...'}
                </span>
              </div>
            </div>

            <button
              onClick={() => refreshRealHardwareReport()}
              disabled={isInspectingHardware}
              className="px-3 py-1 min-h-[34px] bg-yellow-300 text-black font-extrabold text-xs flex items-center justify-center gap-1.5 border border-white hover:bg-yellow-200 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isInspectingHardware ? 'animate-spin' : ''}`} />
              <span>{t('rescan_hw_btn')}</span>
            </button>
          </div>

          {realReport && (
            <div className="space-y-3 pt-1 text-xs">
              {/* === ROW 1: DEEP HARDWARE INSPECTION - EXACT CPU & EXACT RAM === */}
              <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-3">
                {/* 1. EXACT CPU DETAILED SPECIFICATIONS */}
                <div className="border border-cyan-400 bg-[var(--panel-bar)] p-3 space-y-2 shadow-lg min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-cyan-400/60 pb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Cpu className="w-4 h-4 text-cyan-300 shrink-0" />
                      <span className="text-white font-extrabold text-xs uppercase tracking-wider">
                        {t('rtmCpuTitle')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10px] bg-[var(--chrome)] text-yellow-300 px-1.5 py-0.5 border border-yellow-400 font-bold">
                        {/* A missing count is "not available", never "null". */}
                        {t('rtmCoresThreads')
                          .replace('{cores}', resolvedCpu.cores != null ? String(resolvedCpu.cores) : t('measurementUnavailable'))
                          .replace('{threads}', resolvedCpu.threads != null ? String(resolvedCpu.threads) : t('measurementUnavailable'))}
                      </span>
                      <span className="text-[10px] bg-[var(--chrome)] text-cyan-300 px-1.5 py-0.5 border border-cyan-400 font-bold">
                        {resolvedCpu.ghz ?? t('measurementUnavailable')}
                      </span>
                    </div>
                  </div>

                  {/* CPU Model Name & Architecture Banner */}
                  <div className="bg-[var(--panel-deep)] p-2 border border-cyan-500/40 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300 text-[10px]">{t('rtmExactModel')}</span>
                      <span className="text-yellow-300 font-bold">{resolvedCpu.vendor}</span>
                    </div>
                    <MarqueeText text={resolvedCpu.modelName} className="text-white font-bold text-xs" />
                    <div className="text-[10px] text-slate-300 flex justify-between border-t border-cyan-500/20 pt-1">
                      <span>{t('rtmArchitecture')} <strong className="text-cyan-300">{resolvedCpu.architecture ?? t('measurementUnavailable')}</strong></span>
                      <span>{t('rtmBaseClock')} <strong className="text-yellow-300">{resolvedCpu.mhz != null ? `${resolvedCpu.mhz} MHz` : t('measurementUnavailable')}</strong></span>
                    </div>
                  </div>

                  {/* CPU Characteristic Parameter Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px]">
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmMicroarch')}</span>
                      <span className="text-cyan-200 font-bold">
                        {resolvedCpu.family == null || resolvedCpu.model == null
                          ? t('measurementUnavailable')
                          : t('rtmFamilyModel')
                              .replace('{family}', String(resolvedCpu.family))
                              .replace('{model}', String(resolvedCpu.model))}
                      </span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmCache')}</span>
                      <span className="text-yellow-300 font-bold">
                        {resolvedCpu.cacheKb != null
                          ? `${resolvedCpu.cacheKb} KB (${Math.round(resolvedCpu.cacheKb / 1024)} MB)`
                          : t('measurementUnavailable')}
                      </span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">BOGOMIPS</span>
                      <span className="text-emerald-300 font-bold">
                        {resolvedCpu.bogomips != null
                          ? `${resolvedCpu.bogomips} BogoMIPS`
                          : t('measurementUnavailable')}
                      </span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmCacheLine')}</span>
                      <span className="text-cyan-200 font-bold">
                        {resolvedCpu.clflushBytes != null
                          ? `${resolvedCpu.clflushBytes} Bytes (CLFlush)`
                          : t('measurementUnavailable')}
                      </span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmAddressing')}</span>
                      <span className="text-yellow-300 font-bold">{resolvedCpu.addressSizes ?? t('measurementUnavailable')}</span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmVirtualization')}</span>
                      <span className="text-emerald-300 font-bold">
                        {resolvedCpu.virtualization
                          ? resolvedCpu.virtualizationEnabled === false
                            ? t('rtmVirtInactive').replace('{name}', resolvedCpu.virtualization)
                            : resolvedCpu.virtualizationEnabled === true
                              ? t('rtmVirtActive').replace('{name}', resolvedCpu.virtualization)
                              : resolvedCpu.virtualization
                          : t('measurementUnavailable')}
                      </span>
                    </div>
                  </div>

                  {/* Real SIMD & CPU Instruction Flags */}
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-300 font-bold flex items-center gap-1">
                        <Zap className="w-3 h-3 text-yellow-300" /> {t('rtmSimdFlags')}
                      </span>
                      <span className="text-cyan-300 text-[9px]">
                        {resolvedCpu.allFlagsCount != null
                          ? t('rtmMicrocodeFlags').replace('{count}', String(resolvedCpu.allFlagsCount))
                          : t('measurementUnavailable')}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 text-[9px]">
                      {Array.isArray(resolvedCpu.keyInstructions) ? resolvedCpu.keyInstructions.map((inst, i) => (
                        <span key={i} className="px-1.5 py-0.5 bg-[var(--panel-deep)] text-cyan-300 border border-cyan-500/40 font-mono">
                          {inst}
                        </span>
                      )) : <span className="text-[var(--muted-ink)] text-[9px]">{t('measurementUnavailable')}</span>}
                    </div>
                  </div>

                  <div className="text-[10px] text-slate-300 flex justify-between items-center bg-[var(--panel-deep)] p-1.5 border border-cyan-500/30">
                    <span>{t('rtmIpcBenchmark')} <strong className="text-emerald-300 font-bold">{realReport.hardware.cpuBenchmarkIpcScore} pts</strong></span>
                    <span className="text-slate-400">{t('rtmStepping')} {resolvedCpu.stepping ?? t('measurementUnavailable')}</span>
                  </div>
                </div>

                {/* 2. EXACT RAM DETAILED SPECIFICATIONS */}
                <div className="border border-cyan-400 bg-[var(--panel-bar)] p-3 space-y-2 shadow-lg min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-cyan-400/60 pb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Activity className="w-4 h-4 text-yellow-300 shrink-0" />
                      <span className="text-white font-extrabold text-xs uppercase tracking-wider">
                        {t('rtmRamTitle')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10px] bg-[var(--chrome)] text-emerald-300 px-1.5 py-0.5 border border-emerald-400 font-bold">
                        {resolvedRam.totalMb > 0 ? `${resolvedRam.totalMb} MB (${resolvedRam.totalGb} GB)` : t('measurementUnavailable')}
                      </span>
                      <span className="text-[10px] bg-[var(--chrome)] text-yellow-300 px-1.5 py-0.5 border border-yellow-400 font-bold">
                        {resolvedRam.usedPercentage === null
                          ? t('measurementUnavailable')
                          : t('rtmRamUsedPct').replace('{pct}', String(resolvedRam.usedPercentage))}
                      </span>
                    </div>
                  </div>

                  {/* RAM Type Banner & Memory Usage Breakdown */}
                  <div className="bg-[var(--panel-deep)] p-2 border border-cyan-500/40 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300 text-[10px]">{t('rtmMemoryType')}</span>
                      <span className="text-yellow-300 font-bold">{resolvedRam.ramType ?? t('measurementUnavailable')}</span>
                    </div>
                    {resolvedRam.usedPercentage !== null && (
                      <DosProgressBar
                        value={resolvedRam.usedPercentage}
                        totalBlocks={18}
                        color={resolvedRam.usedPercentage > 85 ? 'yellow' : 'cyan'}
                        size="sm"
                      />
                    )}
                    <div className="text-[10px] text-slate-300 flex justify-between border-t border-cyan-500/20 pt-1">
                      <span>{t('rtmUsedLabel')} <strong className="text-yellow-300">{resolvedRam.totalMb > 0 ? `${resolvedRam.usedMb} MB` : t('measurementUnavailable')}</strong></span>
                      <span>{t('rtmFreeLabel')} <strong className="text-emerald-300">{resolvedRam.totalMb > 0 ? `${resolvedRam.freeMb} MB` : t('measurementUnavailable')}</strong></span>
                      <span>{t('rtmOsCache')} <strong className="text-cyan-300">{resolvedRam.cachedMb != null ? `${resolvedRam.cachedMb} MB` : t('measurementUnavailable')}</strong></span>
                    </div>
                  </div>

                  {/* RAM Technical Characteristics Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px]">
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmPhysicalCapacity')}</span>
                      <span className="text-yellow-300 font-bold">{resolvedRam.totalMb > 0 ? `${resolvedRam.totalKb.toLocaleString()} KB` : t('measurementUnavailable')}</span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmPageSize')}</span>
                      <span className="text-cyan-200 font-bold">
                        {resolvedRam.pageSizeBytes != null
                          ? `${resolvedRam.pageSizeBytes.toLocaleString()} Bytes`
                          : t('measurementUnavailable')}
                      </span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmBusWidth')}</span>
                      <span className="text-emerald-300 font-bold">{resolvedRam.busWidth || t('measurementUnavailable')}</span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmChannels')}</span>
                      <span className="text-cyan-200 font-bold">{resolvedRam.channels != null ? String(resolvedRam.channels) : t('measurementUnavailable')}</span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmSharedMemory')}</span>
                      <span className="text-cyan-200 font-bold">
                        {resolvedRam.sharedMb != null
                          ? `${resolvedRam.sharedMb} MB (Shmem)`
                          : t('measurementUnavailable')}
                      </span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmPageActivity')}</span>
                      <span className="text-yellow-300 font-bold">
                        {resolvedRam.activeMb == null || resolvedRam.inactiveMb == null
                          ? t('measurementUnavailable')
                          : t('rtmPageActivityValue')
                              .replace('{active}', String(resolvedRam.activeMb))
                              .replace('{inactive}', String(resolvedRam.inactiveMb))}
                      </span>
                    </div>
                    <div className="bg-[var(--panel-btn)] p-1.5 border border-cyan-500/30">
                      <span className="text-slate-400 block">{t('rtmSwap')}</span>
                      <span className="text-emerald-300 font-bold">
                        {resolvedRam.swapTotalMb != null && resolvedRam.swapTotalMb > 0
                          ? `${resolvedRam.swapTotalMb} MB`
                          : t('rtmSwapNone')}
                      </span>
                    </div>
                  </div>

                  {/* Memory Controller & Virtual Memory Allocator */}
                  <div className="space-y-1 pt-1 text-[10px]">
                    <div className="bg-[var(--panel-deep)] p-1.5 border border-cyan-500/30 space-y-0.5">
                      <p className="text-slate-300">
                        {t('rtmArchitecture')} <span className="text-cyan-300 font-bold">{resolvedRam.architecture ?? t('measurementUnavailable')}</span>
                      </p>
                      <p className="text-slate-300">
                        {t('rtmKernelAllocator')} <span className="text-yellow-300 font-mono">{resolvedRam.allocator ?? t('measurementUnavailable')}</span>
                      </p>
                      {realReport.hardware.heapMemoryLimitMb && (
                        <p className="text-slate-300">
                          Heap JS V8: <span className="text-emerald-300 font-bold">{realReport.hardware.heapMemoryUsedMb} MB</span> / {t('rtmHeapLimit').replace('{limit}', String(realReport.hardware.heapMemoryLimitMb))}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10px] text-slate-300">
                      {t('rtmAvailableForProcesses')} <strong className="text-emerald-300">{resolvedRam.totalMb > 0 ? `${resolvedRam.availableMb} MB` : t('measurementUnavailable')}</strong>
                    </span>
                    <button
                      onClick={purgeRamNow}
                      disabled={isPurgingRam}
                      className="px-2.5 py-1 bg-cyan-400 text-black font-extrabold text-[10px] hover:bg-cyan-300 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {isPurgingRam ? t('purging') : t('purgeRam')}
                    </button>
                  </div>
                </div>
              </div>

              {/* === ROW 2: OTHER PHYSICAL HARDWARE COMPONENTS (GPU, DISPLAY, NETWORK, AUDIO, OS, STORAGE) === */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 items-start gap-2">
                {/* GPU Card */}
                <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-yellow-300 font-bold border-b border-cyan-500/30 pb-0.5">
                    <span className="flex items-center gap-1 min-w-0 leading-tight"><Zap className="w-3.5 h-3.5 text-cyan-300 shrink-0" /> <span className="break-words">{t('rtmGpuCard')}</span></span>
                    <span className="text-[10px] bg-[var(--chrome)] text-cyan-300 px-1 leading-tight max-w-full break-words">{realReport.hardware.gpuDetected ? realReport.hardware.webglVersion : t('measurementUnavailable')}</span>
                  </div>
                  <div className="space-y-0.5 text-[11px] min-w-0">
                    <p className="text-white font-bold leading-snug break-words [overflow-wrap:anywhere]">
                      {hostInfo?.gpuDetails?.name || (realReport.hardware.gpuDetected ? realReport.hardware.gpuRenderer : t('measurementUnavailable'))}
                    </p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmVendor')} <span className="text-cyan-300">{hostInfo?.gpuDetails?.vendor || (realReport.hardware.gpuDetected ? realReport.hardware.gpuVendor : t('measurementUnavailable'))}</span></p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmMaxTexture')} <span className="text-yellow-300">{realReport.hardware.gpuDetected && realReport.hardware.maxTextureSize > 0 ? `${realReport.hardware.maxTextureSize}px` : t('measurementUnavailable')}</span></p>
                  </div>
                </div>

                {/* Display & Monitor Card */}
                <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-yellow-300 font-bold border-b border-cyan-500/30 pb-0.5">
                    <span className="flex items-center gap-1 min-w-0 leading-tight"><Monitor className="w-3.5 h-3.5 text-cyan-300 shrink-0" /> <span className="break-words">{t('rtmDisplayCard')}</span></span>
                    <span className="text-[10px] bg-[var(--chrome)] text-yellow-300 px-1 leading-tight max-w-full break-words">{realReport.hardware.refreshRateDetected ? `${realReport.hardware.refreshRateHz} Hz` : t('measurementUnavailable')}</span>
                  </div>
                  <div className="space-y-0.5 text-[11px] min-w-0">
                    <p className="text-white font-bold leading-snug break-words">
                      {realReport.hardware.screenDetected
                        ? t('rtmScreenResolution')
                            .replace('{width}', String(realReport.hardware.screenWidth))
                            .replace('{height}', String(realReport.hardware.screenHeight))
                            .replace('{ratio}', formatPixelRatio(realReport.hardware.pixelRatio))
                        : t('rtmResolution').replace('{value}', t('measurementUnavailable'))}
                    </p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmColorGamut')} <span className="text-cyan-300">{realReport.hardware.colorGamutDetected ? (realReport.hardware.colorGamutP3 ? t('rtmGamutP3') : 'sRGB') : t('measurementUnavailable')}</span> {realReport.hardware.screenDetected ? `(${realReport.hardware.colorDepth}-Bit)` : ''}</p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmMonitorType')} <span className="text-yellow-300">{t('rtmDesktopDisplay')}</span></p>
                  </div>
                </div>

                {/* Audio Subsystem Card */}
                <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-yellow-300 font-bold border-b border-cyan-500/30 pb-0.5">
                    <span className="flex items-center gap-1 min-w-0 leading-tight"><Monitor className="w-3.5 h-3.5 text-cyan-300 shrink-0" /> <span className="break-words">{t('rtmAudioCard')}</span></span>
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={readAudioOutput}
                        disabled={isProbingAudio}
                        className="text-[10px] font-bold bg-[var(--chrome)] text-cyan-300 border border-cyan-400 px-1 py-0.5 hover:text-white cursor-pointer disabled:opacity-50"
                        title={t('rtmAudioProbeTitle')}
                      >
                        {isProbingAudio ? t('rtmReading') : t('rtmReadAudio')}
                      </button>
                      <span className="text-[10px] bg-[var(--chrome)] text-emerald-400 px-1 leading-tight max-w-full break-words">
                        <MeasuredValue
                          reading={audioReading}
                          format={(audio) => `${audio.sampleRate} Hz`}
                          fallback={t('measurementUnavailable')}
                        />
                      </span>
                    </div>
                  </div>
                  <div className="space-y-0.5 text-[11px] min-w-0">
                    <p className="text-white font-bold leading-snug break-words">
                      {t('rtmDspAudio')} <MeasuredValue
                        reading={audioReading}
                        format={(audio) =>
                          `${audio.sampleRate} Hz · ${t('rtmLatency').replace(
                            '{value}',
                            audio.latencyMs !== null ? `${audio.latencyMs} ms` : t('measurementUnavailable')
                          )}`
                        }
                        fallback={t('rtmAudioUnavailable')
                          .replace('{freq}', t('measurementUnavailable'))
                          .replace('{latency}', t('measurementUnavailable'))}
                      />
                    </p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmDevices')} <span className="text-emerald-300">
                      {t('rtmSpeakersMics')
                        .replace('{speakers}', String(realReport.hardware.speakersCount ?? t('measurementUnavailable')))
                        .replace('{mics}', String(realReport.hardware.microphonesCount ?? t('measurementUnavailable')))}
                    </span></p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmCamerasGamepads')} <span className="text-yellow-300">
                      {t('rtmCamerasGamepadsValue')
                        .replace('{cameras}', String(realReport.hardware.camerasCount ?? t('measurementUnavailable')))
                        .replace('{gamepads}', String(realReport.hardware.gamepadsCount))}
                    </span></p>
                  </div>
                </div>

                {/* Network & Power Card */}
                <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-yellow-300 font-bold border-b border-cyan-500/30 pb-0.5">
                    <span className="flex items-center gap-1 min-w-0 leading-tight"><Wifi className="w-3.5 h-3.5 text-cyan-300 shrink-0" /> <span className="break-words">{t('rtmNetworkPowerCard')}</span></span>
                    <span className="text-[10px] bg-[var(--chrome)] text-emerald-300 px-1 leading-tight max-w-full break-words">{realReport.hardware.connectionTypeDetected ? realReport.hardware.connectionType : t('measurementUnavailable')}</span>
                  </div>
                  <div className="space-y-0.5 text-[11px] min-w-0">
                    <p className="text-white font-bold leading-snug break-words">
                      {t('rtmNetLatency')
                        .replace('{down}', realReport.hardware.downlinkSpeedDetected ? `${realReport.hardware.downlinkSpeedMbps} Mbps` : t('measurementUnavailable'))
                        .replace('{latency}', realReport.hardware.rttDetected ? `${realReport.hardware.rttLatencyMs} ms` : t('measurementUnavailable'))}
                    </p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">
                      {t('rtmPower')}{' '}
                      <span className="text-yellow-300">
                        {powerReading === null
                          ? t('measurementUnavailable')
                          : powerReading.onAc
                            ? t('rtmPowerAc')
                            : `${t('rtmPowerBattery')} ${powerReading.levelPct}%`}
                      </span>
                    </p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmHardwareApis')} <span className="text-emerald-300">{[
                      realReport.hardware.hasWebAssembly && 'WASM',
                      realReport.hardware.hasWebGPU && 'WebGPU',
                      realReport.hardware.hasBluetooth && 'Bluetooth',
                      realReport.hardware.hasUsb && 'USB'
                    ].filter(Boolean).join(' · ')}</span></p>
                  </div>
                </div>

                {/* Operating System & Host Card */}
                <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-yellow-300 font-bold border-b border-cyan-500/30 pb-0.5">
                    <span className="flex items-center gap-1 min-w-0 leading-tight"><ShieldCheck className="w-3.5 h-3.5 text-cyan-300 shrink-0" /> <span className="break-words">{t('rtmOsCard')}</span></span>
                    <span className="text-[10px] bg-[var(--chrome)] text-cyan-300 px-1 leading-tight max-w-full break-words">{realReport.software.is64Bit ? '64-BIT' : '32-BIT'}</span>
                  </div>
                  <div className="space-y-0.5 text-[11px] min-w-0">
                    <MarqueeText text={hostInfo?.distro || `${realReport.software.osName} ${realReport.software.osVersion}`} className="text-white font-bold" />
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmKernel')} <span className="text-cyan-300">{hostInfo?.release || t('measurementUnavailable')}</span> ({hostInfo?.arch || t('measurementUnavailable')})</p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmBrowser')} <span className="text-yellow-300">{realReport.software.browserName} ({realReport.software.engineName})</span></p>
                  </div>
                </div>

                {/* Storage & File System Card */}
                <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-yellow-300 font-bold border-b border-cyan-500/30 pb-0.5">
                    <span className="flex items-center gap-1 min-w-0 leading-tight"><HardDrive className="w-3.5 h-3.5 text-cyan-300 shrink-0" /> <span className="break-words">{t('rtmStorageCard')}</span></span>
                    <span className="text-[10px] bg-[var(--chrome)] text-emerald-300 px-1 leading-tight max-w-full break-words">{formatGb(realReport.hardware.storageQuotaGb)}</span>
                  </div>
                  <div className="space-y-0.5 text-[11px] min-w-0">
                    <p className="text-white font-bold leading-snug break-words">{t('rtmStorageQuota')} {formatGb(realReport.hardware.storageQuotaGb)}</p>
                    <p className="text-slate-300 text-[10px] leading-snug break-words">{t('rtmDiskUsed')} <span className="text-yellow-300">{formatGb(realReport.hardware.storageUsedGb, 2)}</span></p>
                    {/* No "main partition" row: this card reads the app origin's
                        storage estimate, and the browser reports no partition. */}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </LiquidGlassCard>

      {/* Turbo Boost Profiles Selector */}
      <CollapsibleSection
        id="monitor-power-profiles"
        title={t('rtmProfilesTitle')}
        icon={<Zap className="w-3.5 h-3.5" />}
        badge={boostProfile.toUpperCase()}
        contentClassName="pt-2"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-start gap-2">
          {profiles.map((p) => {
            const isActive = boostProfile === p.id;
            return (
              <LiquidGlassCard
                key={p.id}
                onClick={() => setBoostProfile(p.id)}
                className={`p-3 transition-all cursor-pointer ${
                  isActive ? `${p.color} border-2 shadow-[0_0_15px_rgba(0,255,255,0.4)]` : 'hover:border-yellow-300'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1.5">
                    {p.icon}
                    <h4 className="text-xs font-bold text-white">{p.title}</h4>
                  </div>
                  {isActive && <span className="text-yellow-300 font-bold text-xs">▲</span>}
                </div>
                <p className="text-[10px] text-slate-300 leading-normal break-words">
                  {p.desc}
                </p>
              </LiquidGlassCard>
            );
          })}
        </div>
      </CollapsibleSection>

      {/* Recharts 60-Second CPU & RAM Telemetry Sparkline Chart */}
      <LiquidGlassCard variant="elevated" title={t('rtmWaveTitle')} aria-live="polite">
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-cyan-300" />
              <span className="text-white font-bold">{t('rtmFreqResponse')}</span>
            </div>

            <div className="flex items-center gap-3 text-[11px]">
              <span className="text-cyan-300 font-bold crt-glow-cyan">
                ■ CPU ({telemetry.cpuTotal === null ? t('measurementUnavailable') : `${telemetry.cpuTotal}%`})
              </span>
              <span className="text-yellow-300 font-bold crt-glow-yellow">
                ■ RAM ({telemetry.ramPercentage === null ? t('measurementUnavailable') : `${telemetry.ramPercentage}%`})
              </span>
            </div>
          </div>

          <div className="w-full h-44 pt-1 bg-[var(--panel-deep)] border border-cyan-500/40 p-1">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sparklineData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorCpu" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-cpu)" stopOpacity={0.6} />
                    <stop offset="95%" stopColor="var(--chart-cpu)" stopOpacity={0.05} />
                  </linearGradient>
                  <linearGradient id="colorRam" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-ram)" stopOpacity={0.6} />
                    <stop offset="95%" stopColor="var(--chart-ram)" stopOpacity={0.05} />
                  </linearGradient>
                </defs>

                <XAxis 
                  dataKey="time" 
                  stroke="var(--chart-ink)" 
                  tick={{ fill: 'var(--chart-ink)', fontSize: 10, fontFamily: 'monospace' }} 
                  axisLine={{ stroke: 'var(--chart-ink)' }}
                  tickLine={false}
                />
                <YAxis 
                  domain={[0, 100]} 
                  stroke="var(--chart-ink)" 
                  tick={{ fill: 'var(--chart-ink)', fontSize: 10, fontFamily: 'monospace' }}
                  axisLine={{ stroke: 'var(--chart-ink)' }}
                  tickLine={false}
                  unit="%"
                />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'var(--chart-tooltip-bg)', 
                    borderColor: 'var(--chart-ink)', 
                    borderRadius: '0px',
                    color: 'var(--chart-tooltip-ink)',
                    fontSize: '11px',
                    fontFamily: 'monospace'
                  }}
                  formatter={(val: any, name: any) => [
                    `${val}%`, 
                    name === 'cpu' ? t('rtmCpuLoad') : t('rtmRamMemory')
                  ]}
                  labelFormatter={(label) => `T: ${label}`}
                />

                <Area 
                  type="monotone" 
                  dataKey="cpu" 
                  stroke="var(--chart-ink)" 
                  strokeWidth={2}
                  fillOpacity={1} 
                  fill="url(#colorCpu)" 
                />
                <Area 
                  type="monotone" 
                  dataKey="ram" 
                  stroke="var(--chart-ram)" 
                  strokeWidth={2}
                  fillOpacity={1} 
                  fill="url(#colorRam)" 
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </LiquidGlassCard>

      {/* Disk & Network Throughput Chart */}
      <LiquidGlassCard variant="elevated" className="p-3">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold text-white uppercase">{t('rtmDiskNet')}</h3>
          <span className="text-[10px] text-slate-400">{t('rtmLast30s')}</span>
        </div>
        <div className="w-full h-32 pt-1 bg-[var(--panel-deep)] border border-cyan-500/40 p-1">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={sparklineData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
              <defs>
                <linearGradient id="colorDisk" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--chart-disk)" stopOpacity={0.6} />
                  <stop offset="95%" stopColor="var(--chart-disk)" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="colorNet" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--chart-net)" stopOpacity={0.6} />
                  <stop offset="95%" stopColor="var(--chart-net)" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <XAxis dataKey="time" stroke="var(--chart-ink)" tick={{ fill: 'var(--chart-ink)', fontSize: 10, fontFamily: 'monospace' }} axisLine={{ stroke: 'var(--chart-ink)' }} tickLine={false} />
              <YAxis domain={[0, 'auto']} stroke="var(--chart-ink)" tick={{ fill: 'var(--chart-ink)', fontSize: 10, fontFamily: 'monospace' }} axisLine={{ stroke: 'var(--chart-ink)' }} tickLine={false} />
              <Tooltip contentStyle={{ backgroundColor: 'var(--chart-tooltip-bg)', borderColor: 'var(--chart-ink)', borderRadius: '0px', color: 'var(--chart-tooltip-ink)', fontSize: '11px', fontFamily: 'monospace' }} formatter={(val: any, name: any) => [`${val}`, name === 'disk' ? t('rtmDisk') : t('rtmNet')]} labelFormatter={(label) => `T: ${label}`} />
              <Area type="monotone" dataKey="disk" stroke="var(--chart-disk)" strokeWidth={2} fillOpacity={1} fill="url(#colorDisk)" />
              <Area type="monotone" dataKey="net" stroke="var(--chart-net)" strokeWidth={2} fillOpacity={1} fill="url(#colorNet)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </LiquidGlassCard>

      {/* GPU Temperature Chart */}
      <LiquidGlassCard variant="elevated" className="p-3">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-300" />
            <h3 className="text-xs font-bold text-white uppercase">{t('rtmGpuTempChart')}</h3>
          </div>
          <span className="text-[11px] text-yellow-300 font-bold">
            {gpuTempReading !== null ? `${gpuTempReading}°C` : t('measurementUnavailable')}
          </span>
        </div>
        {gpuTempAvailable ? (
          <div className="w-full h-32 pt-1 bg-[var(--panel-deep)] border border-cyan-500/40 p-1">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={gpuTempData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorGpuTemp" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-temp)" stopOpacity={0.6} />
                    <stop offset="95%" stopColor="var(--chart-temp)" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="var(--chart-ink)" tick={{ fill: 'var(--chart-ink)', fontSize: 10, fontFamily: 'monospace' }} axisLine={{ stroke: 'var(--chart-ink)' }} tickLine={false} />
                <YAxis domain={['auto', 'auto']} stroke="var(--chart-ink)" tick={{ fill: 'var(--chart-ink)', fontSize: 10, fontFamily: 'monospace' }} axisLine={{ stroke: 'var(--chart-ink)' }} tickLine={false} unit="°C" />
                <Tooltip
                  contentStyle={{ backgroundColor: 'var(--chart-tooltip-bg)', borderColor: 'var(--chart-ink)', borderRadius: '0px', color: 'var(--chart-tooltip-ink)', fontSize: '11px', fontFamily: 'monospace' }}
                  formatter={(val: any) => [val != null ? `${val}°C` : t('measurementUnavailable'), t('rtmGpuTempChart')]}
                  labelFormatter={(label) => `T: ${label}`}
                />
                <Area type="monotone" dataKey="gpuTemp" stroke="var(--chart-temp)" strokeWidth={2} fillOpacity={1} fill="url(#colorGpuTemp)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="w-full h-20 flex items-center justify-center bg-[var(--panel-deep)] border border-cyan-500/40 text-xs text-slate-300">
            {t('measurementUnavailable')}
          </div>
        )}
      </LiquidGlassCard>

      {/* Main Hardware Telemetry Grid with MS-DOS Block Progress Bars */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 items-start gap-3">
        {/* CPU Telemetry Card */}
        <LiquidGlassCard className="p-3 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 text-xs font-bold border-b border-cyan-500/40 pb-1">
            <span className="min-w-0 text-cyan-300 flex items-center gap-1 leading-tight break-words">
              <Cpu className="w-3.5 h-3.5 shrink-0" /> CPU: {resolvedCpu.vendor ?? t('measurementUnavailable')}
            </span>
            <span className="ml-auto shrink-0 text-right leading-tight text-yellow-300">{resolvedCpu.mhz != null ? `${resolvedCpu.mhz} MHz` : t('measurementUnavailable')}{telemetry.cpuTemp != null ? ` · ${telemetry.cpuTemp}°C` : ` · ${t('measurementUnavailable')}`}</span>
          </div>

          <div className="space-y-0.5">
            <p className="text-[11px] text-white font-bold leading-snug break-words">{resolvedCpu.modelName ?? t('measurementUnavailable')}</p>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[10px] text-slate-300">
              <span className="min-w-0 leading-snug break-words">
                {resolvedCpu.cores != null ? t('rtmCores').replace('{count}', String(resolvedCpu.cores)) : t('measurementUnavailable')} / {resolvedCpu.threads != null ? t('rtmThreads').replace('{count}', String(resolvedCpu.threads)) : t('measurementUnavailable')}
              </span>
              <span className="ml-auto shrink-0 text-cyan-300 font-bold">{resolvedCpu.ghz ?? t('measurementUnavailable')}</span>
            </div>
          </div>

          {telemetry.cpuTotal !== null && (
            <DosProgressBar
              value={telemetry.cpuTotal ?? 0}
              totalBlocks={14}
              color={(telemetry.cpuTotal ?? 0) > 75 ? 'yellow' : 'cyan'}
              size="md"
            />
          )}

          <div className="pt-2 grid grid-cols-4 gap-1 text-[9px] text-center border-t border-cyan-500/30">
            {/* The host reports per-core usage or it does not: a blank panel is
                not a set of 0% cores. */}
            {telemetry.cpuCores.length === 0 && (
              <span className="col-span-4 text-slate-400">{t('measurementUnavailable')}</span>
            )}
            {telemetry.cpuCores.map((coreVal, idx) => (
              <div key={idx} className="bg-[var(--panel-deep)] p-1 border border-cyan-600/40">
                <span className="text-slate-400 block">C{idx + 1}</span>
                <span className="text-cyan-300 font-bold">{coreVal}%</span>
              </div>
            ))}
          </div>
        </LiquidGlassCard>

        {/* RAM Liquid Tank Card */}
        <LiquidGlassCard className="p-3 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 text-xs font-bold border-b border-cyan-500/40 pb-1">
            <span className="min-w-0 text-cyan-300 flex items-center gap-1 leading-tight break-words">
              <Activity className="w-3.5 h-3.5 shrink-0 text-yellow-300" /> {t('rtmRamCard')}
            </span>
            <span className="ml-auto min-w-0 text-right leading-tight break-words text-yellow-300 font-bold">{resolvedRam.totalMb > 0 ? `${resolvedRam.usedMb} / ${resolvedRam.totalMb} MB` : t('measurementUnavailable')}</span>
          </div>

          <div className="space-y-1">
            <span className="text-[9px] text-slate-400 block leading-snug break-words">
              {t(ramSourceKeys(hostInfo?.platform).note)}
            </span>
            <p className="text-xs text-white font-bold leading-snug break-words">{resolvedRam.ramType ?? t('measurementUnavailable')}</p>
            <div className="space-y-0.5 text-xs text-slate-300">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <span className="shrink-0 whitespace-nowrap">{t('rtmFreeLabel')}</span>
                <strong className="ml-auto text-right text-emerald-300 font-orbitron">{resolvedRam.freeMb} MB</strong>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <span className="min-w-0 leading-snug break-words">{t('rtmOsCache')}</span>
                <strong className="ml-auto min-w-0 text-right leading-snug break-words text-cyan-300 font-orbitron">{resolvedRam.cachedMb != null ? `${resolvedRam.cachedMb} MB` : t('measurementUnavailable')}</strong>
              </div>
            </div>
          </div>

          {resolvedRam.usedPercentage !== null && (
            <DosProgressBar
              value={resolvedRam.usedPercentage}
              totalBlocks={14}
              color={resolvedRam.usedPercentage > 80 ? 'yellow' : 'cyan'}
              size="md"
            />
          )}

          <button
            onClick={purgeRamNow}
            disabled={isPurgingRam}
            className="w-full py-1 bg-cyan-400 text-black font-extrabold text-[11px] hover:bg-cyan-300 cursor-pointer disabled:opacity-50"
          >
            {isPurgingRam ? t('purging') : t('purgeRam')}
          </button>
        </LiquidGlassCard>

        {/* GPU Telemetry Card */}
        <LiquidGlassCard className="p-3 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 text-xs font-bold border-b border-cyan-500/40 pb-1">
            <span className="min-w-0 text-yellow-300 flex items-center gap-1 leading-tight break-words">
              <Flame className="w-3.5 h-3.5 shrink-0" /> {t('rtmGpuShort')}
            </span>
            <span className="ml-auto shrink-0 text-right leading-tight text-yellow-300">
              {telemetry.gpuTemp != null && telemetry.gpuTemp > 0
                ? `${telemetry.gpuTemp}°C`
                : t('measurementUnavailable')}
            </span>
          </div>

          <div className="space-y-0.5">
            <p className="text-[11px] text-white font-bold leading-snug break-words">
              {
                hostInfo?.gpuDetails?.name ||
                (realReport?.hardware.gpuDetected ? realReport.hardware.gpuRenderer : null) ||
                t('measurementUnavailable')
              }
            </p>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[10px] text-slate-300">
              <span className="min-w-0 leading-snug break-words">
                {hostInfo?.gpuDetails?.vendor || (realReport?.hardware.gpuDetected ? realReport.hardware.gpuVendor : null) || t('measurementUnavailable')}
              </span>
              <span className="ml-auto shrink-0 text-cyan-300 font-bold">
                {hostInfo?.gpuDetails?.refreshRateHz != null
                  ? `${hostInfo.gpuDetails.refreshRateHz} Hz`
                  : t('measurementUnavailable')}
              </span>
            </div>
          </div>

          {/* No GPU usage counter is read on the host: say so instead of a bar. */}
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[10px] text-slate-300">
            <span className="min-w-0 leading-snug break-words">{t('rtmGpuUsage')}</span>
            <span className="ml-auto shrink-0 text-slate-400">{t('measurementUnavailable')}</span>
          </div>

          <div className="text-[10px] text-slate-300 space-y-0.5 pt-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <span className="shrink-0">{t('rtmVram')}</span>
              <span className="ml-auto min-w-0 text-right leading-snug break-words text-cyan-300 font-bold">
                {hostInfo?.gpuDetails?.vramMb != null
                  ? `${hostInfo.gpuDetails.vramMb} MB`
                  : t('measurementUnavailable')}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <span className="shrink-0">{t('rtmDriverLabel')}</span>
              <span className="ml-auto min-w-0 text-right leading-snug break-words text-yellow-300 font-bold font-mono">
                {hostInfo?.gpuDetails?.driverVersion || t('measurementUnavailable')}
              </span>
            </div>
          </div>
        </LiquidGlassCard>

        {/* Disk & Network Card */}
        <LiquidGlassCard className="p-3 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 text-xs font-bold border-b border-cyan-500/40 pb-1">
            <span className="min-w-0 text-emerald-300 flex items-center gap-1 leading-tight break-words">
              <HardDrive className="w-3.5 h-3.5 shrink-0" /> {t('rtmDriveC')}
            </span>
          </div>

          <div className="space-y-0.5">
            <div className="text-[11px] text-white font-bold leading-snug break-words">{t('rtmSystemDrive')}</div>
            <div className="space-y-0.5 text-[10px] text-slate-300">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <span className="shrink-0 whitespace-nowrap">{t('rtmReadLabel')}</span>
                <strong className="ml-auto text-right text-emerald-300">{
                  telemetry.diskReadMbps === null ? t('measurementUnavailable') : `${telemetry.diskReadMbps} MB/s`
                }</strong>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <span className="shrink-0 whitespace-nowrap">{t('rtmWriteLabel')}</span>
                <strong className="ml-auto text-right text-yellow-300">{
                  telemetry.diskWriteMbps === null ? t('measurementUnavailable') : `${telemetry.diskWriteMbps} MB/s`
                }</strong>
              </div>
            </div>
          </div>

          {/* Throughput has no known maximum, so no bar: the MB/s above are the reading. */}

          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-bold pt-1 border-t border-cyan-500/30">
            <span className="min-w-0 text-cyan-300 flex items-center gap-1 leading-tight break-words">
              <Wifi className="w-3.5 h-3.5 shrink-0" /> {t('rtmNetLink')}
            </span>
            <span className="ml-auto shrink-0 text-right leading-tight text-cyan-300">
              {telemetry.netDownMbps === null ? t('measurementUnavailable') : `${telemetry.netDownMbps} Mbps`}
            </span>
          </div>
        </LiquidGlassCard>
      </div>

      {/* Real memory: top host processes with a confirmed kill */}
      <MemoryPanel />

      {/* Live Process Killer & Task Manager */}
      <CollapsibleSection
        id={PROCESSES_SECTION_ID}
        title={t('rtmProcessesTitle')}
        icon={<Activity className="w-3.5 h-3.5" />}
        badge={processes.length}
        open={processesOpen}
        onOpenChange={setProcessesOpen}
        contentClassName="pt-2"
        actions={
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={refreshProcessList}
              disabled={isRefreshingProcesses}
              title={t('rtmRefreshProcessesTitle')}
              className="flex items-center gap-1 shrink-0 px-2 py-0.5 min-h-[28px] text-[11px] font-bold bg-[var(--panel-btn)] text-cyan-200 border border-cyan-400 hover:text-white hover:bg-[var(--panel-btn-hover)] disabled:opacity-60 disabled:cursor-wait cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isRefreshingProcesses ? 'animate-spin' : ''}`} />
              {isRefreshingProcesses ? t('rtmReading') : t('rtmReloadProcesses')}
            </button>
            <div className="relative w-full sm:w-60">
              <Search className="w-3.5 h-3.5 text-cyan-300 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder={t('rtmSearchProcess')}
                value={searchProcess}
                onChange={(e) => setSearchProcess(e.target.value)}
                className="w-full bg-[var(--panel-btn)] border border-cyan-400 pl-7 pr-2 py-0.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
              />
            </div>
          </div>
        }
      >
        {/* Table & Mobile Cards */}
        <LiquidGlassCard className="p-0 overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-[var(--table-head)] text-black font-bold text-[11px]">
                <tr>
                  <th className="py-2 px-3">{t('rtmColProcess')}</th>
                  <th className="py-2 px-2">PID</th>
                  <th className="py-2 px-2 text-right">CPU %</th>
                  <th className="py-2 px-2 text-right">RAM MB</th>
                  <th className="py-2 px-2 text-right">{t('rtmColDisk')}</th>
                  <th className="py-2 px-3 text-center">{t('rtmColAction')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cyan-500/20 bg-[var(--panel-btn)]">
                {filteredProcesses.map((proc) => {
                  return (
                    <tr key={proc.pid} className="hover:bg-cyan-900/40">
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5 max-w-[280px] min-w-0">
                          <MarqueeText text={proc.name} className="font-bold text-white text-xs sm:text-[13px]" />
                          {proc.isSystem && <span className="ml-1 text-[9px] bg-slate-800 px-1 text-slate-300 border border-slate-600 shrink-0">SYS</span>}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-yellow-300 tabular-nums">{proc.pid}</td>
                      <td className="py-2 px-2 text-right text-cyan-300 font-bold tabular-nums">{formatProcessValue(proc.cpuPercentage, '%')}</td>
                      <td className="py-2 px-2 text-right text-slate-100 tabular-nums">{formatProcessValue(proc.memoryMb, ' MB')}</td>
                      <td className="py-2 px-2 text-right text-slate-300 tabular-nums">{formatProcessValue(proc.diskMbps, ' MB/s')}</td>
                      <td className="py-2 px-3 text-center">
                        <button
                          onClick={() => killProcess(proc.pid)}
                          aria-label="Terminate selected process"
                          className="px-3 py-1.5 min-h-[36px] bg-[var(--danger-fill)] text-white font-bold hover:bg-[var(--danger-fill-hover)] active:scale-95 cursor-pointer text-[11px]"
                        >
                          [ KILL ]
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card-Based Process List */}
          <div className="sm:hidden divide-y divide-cyan-500/30 bg-[var(--panel-btn)]">
            {filteredProcesses.map((proc) => (
              <div key={proc.pid} className="p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="flex-1 min-w-0">
                        <MarqueeText text={proc.name} className="font-bold text-xs text-white" />
                      </div>
                      {proc.isSystem && <span className="text-[9px] bg-slate-800 px-1 text-slate-300 border border-slate-600 shrink-0">SYS</span>}
                    </div>
                    <span className="text-[10px] text-yellow-300 font-mono block">PID: {proc.pid}</span>
                  </div>

                  <button
                    aria-label="Terminate selected process"
                    onClick={() => killProcess(proc.pid)}
                    className="px-3 py-1.5 bg-[var(--danger-fill)] text-white font-bold hover:bg-[var(--danger-fill-hover)] active:scale-95 cursor-pointer text-xs shrink-0 border border-white"
                  >
                    [ KILL ]
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1 text-[10px] bg-[var(--panel-deep)] p-1.5 border border-cyan-600/40 text-center">
                  <div>
                    <span className="text-slate-400 block">CPU</span>
                    <span className="text-cyan-300 font-bold tabular-nums">{formatProcessValue(proc.cpuPercentage, '%')}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">RAM</span>
                    <span className="text-slate-100 font-bold tabular-nums">{formatProcessValue(proc.memoryMb, ' MB')}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{t('rtmColDisk')}</span>
                    <span className="text-slate-300 font-bold tabular-nums">{formatProcessValue(proc.diskMbps, ' MB/s')}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </LiquidGlassCard>
      </CollapsibleSection>
    </div>
  );
};

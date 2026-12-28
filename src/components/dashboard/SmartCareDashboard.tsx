import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { DosProgressBar } from '../common/DosProgressBar';
import { HelpTooltip } from '../common/HelpTooltip';
import { DiskSpaceAnalyzer } from '../storage/DiskSpaceAnalyzer';
import { 
  Play, 
  Sparkles, 
  HardDrive, 
  Database, 
  Cpu, 
  Rocket, 
  Lock, 
  Wifi, 
  RefreshCw,
  Terminal,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Laptop,
  Zap,
  Gamepad2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { MeasuredValue } from '../common/MeasuredValue';
import { formatHealthCoverage, readHealthScore } from '../../shared/healthReading';
import { formatFreedAmount, formatMeasurement, isAvailable } from '../../shared/measurement';
import { readTotalRam } from '../../shared/ramReading';
import { readCpuIdentity } from '../../shared/cpuReading';
import { describeActions, incompleteRunMessage } from '../../shared/actions';
import { ramSourceKeys } from '../../shared/ramSource';

export const SmartCareDashboard: React.FC = () => {
  const {
    healthScore,
    lastOptimizationDate,
    totalPurgeFreedMb,
    totalCleanFreedMb,
    totalIssuesRepaired,
    scanState,
    scanProgress,
    currentScanningCategory,
    scanCategories,
    scanFailedProbes,
    optimizationOutcome,
    toggleScanCategory,
    startSystemScan,
    executeOptimization,
    resetScan,
    setActiveTab,
    telemetry,
    realReport,
    hostInfo,
    registryItems,
    startupItems,
    t
  } = useSystem();

  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(null);

  // Health is only a measurement when the host answered and there were items to
  // score; the coverage says how many readings it came from.
  const healthReading = readHealthScore({
    hostInfo,
    healthScore,
    healthSampleCount: registryItems.length + startupItems.length
  });
  const healthValue = isAvailable(healthReading) ? healthReading.value.score : 0;

  // The run reports what it freed; with no measurement it says so, never 0.
  // Memory freed and disk bytes deleted are different readings; each says its own.
  const formatFreed = (mb: number | null | undefined) =>
    mb === null || mb === undefined ? t('measurementUnavailable') : formatFreedAmount(mb);
  const ramReading = readTotalRam({ hostInfo, deviceMemoryGb: realReport?.hardware.deviceMemoryGb });
  // A core count or architecture without its detected flag is a default, not a reading.
  const cpuIdentity = readCpuIdentity(realReport?.hardware);
  const cpuSummary =
    [
      cpuIdentity.cores !== null ? `${cpuIdentity.cores} Cores` : null,
      cpuIdentity.architecture !== null ? `(${cpuIdentity.architecture})` : null
    ]
      .filter(Boolean)
      .join(' ') || t('measurementUnavailable');

  const getCategoryIcon = (id: string) => {
    switch (id) {
      case 'junk_files': return <HardDrive className="w-4 h-4 text-cyan-300" />;
      case 'registry_issues': return <Database className="w-4 h-4 text-cyan-300" />;
      case 'drivers_outdated': return <Cpu className="w-4 h-4 text-yellow-300" />;
      case 'startup_clutter': return <Rocket className="w-4 h-4 text-rose-300" />;
      case 'privacy_traces': return <Lock className="w-4 h-4 text-emerald-300" />;
      case 'network_optim': return <Wifi className="w-4 h-4 text-sky-300" />;
      default: return <Sparkles className="w-4 h-4 text-cyan-300" />;
    }
  };

  const totalSelectedFoundCount = scanCategories
    .filter((c) => c.selected)
    .reduce((acc, curr) => acc + curr.count, 0);

  const totalSelectedFoundSize = scanCategories
    .filter((c) => c.selected)
    .reduce((acc, curr) => acc + curr.sizeMb, 0);

  // A selected category whose probe did not run has no count; the total is partial.
  const measuredSelectedCount = scanCategories.filter((c) => c.selected && c.measured).length;
  const unmeasuredSelectedCount = scanCategories.filter((c) => c.selected && !c.measured).length;

  return (
    <div className="space-y-2.5 font-mono">
      {/* Top Banner / Hero Commander Panel */}
      <LiquidGlassCard variant="elevated" title={t('dashTitle')}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          {/* Left Core DOS Meter */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center p-1">
            <div className="relative w-full flex flex-col items-center">
            {/* The score keeps its own card; the state block reports the run. */}
            <div className="w-full border border-cyan-500/50 bg-[var(--panel-deep)] p-2 space-y-1 text-center">
              <div className="flex items-center justify-center gap-1">
                <span className="text-xs text-yellow-300 font-bold font-chakra">{t('healthLevel')}</span>
                <HelpTooltip title={t('tooltip_health_title')} text={t('tooltip_health_text')} />
              </div>
              <span className="text-2xl font-black text-cyan-300 font-orbitron tracking-wider crt-glow-cyan">
                <MeasuredValue reading={healthReading} format={(health) => `${health.score}%`} fallback={t('measurementUnavailable')} />
              </span>
              <span className="block text-[10px] text-slate-300 font-mono">
                {formatMeasurement(
                  healthReading,
                  (health) => formatHealthCoverage(health.sampleCount, {
                    one: t('healthCoverageOne'),
                    many: t('healthCoverageMany')
                  }),
                  t('healthNoCoverage')
                )}
              </span>
              <DosProgressBar value={healthValue} totalBlocks={18} color={healthValue > 80 ? 'emerald' : 'yellow'} size="md" showPercentage={false} />
            </div>

              {scanState === 'idle' && (
                <div className="flex flex-col items-center w-full space-y-2">

                  <button
                    onClick={startSystemScan}
                    className="mt-1 px-4 py-2 min-h-[38px] bg-yellow-300 text-black font-extrabold text-xs flex items-center justify-center gap-1.5 border-2 border-white hover:bg-yellow-200 active:scale-95 transition-all cursor-pointer shadow-[0_0_10px_rgba(255,255,85,0.4)] w-full sm:w-auto font-orbitron tracking-wider"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{t('runScan')}</span>
                  </button>
                </div>
              )}

              {scanState === 'scanning' && (
                <div className="flex flex-col items-center w-full space-y-2">
                  <div className="text-center space-y-0.5">
                    <span className="text-xs text-cyan-300 font-bold block crt-glow-cyan font-chakra">{t('scanning')}</span>
                    <span className="text-3xl sm:text-4xl font-black text-yellow-300 font-orbitron tracking-wider crt-glow-yellow">{scanProgress}%</span>
                  </div>

                  <DosProgressBar
                    value={scanProgress}
                    totalBlocks={35}
                    color="yellow"
                    size="lg"
                    showPercentage={false}
                  />

                  <div className="text-center">
                    <span className="text-xs text-yellow-300 font-bold flex items-center justify-center gap-1.5 font-chakra">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                      {currentScanningCategory || '...'}
                    </span>
                  </div>
                </div>
              )}

              {scanState === 'scanned' && (
                <div className="flex flex-col items-center w-full space-y-2">
                  <div className="text-center space-y-0.5">
                    <span className="text-xs text-yellow-300 font-bold block crt-glow-yellow font-chakra">{t('scanFound')}</span>
                    {measuredSelectedCount === 0 ? (
                      <span className="text-sm font-bold text-yellow-300 block crt-glow-yellow">{t('scan_category_not_measured')}</span>
                    ) : (
                      <span className="text-3xl sm:text-4xl font-black text-rose-400 font-orbitron tracking-wider">{totalSelectedFoundCount}</span>
                    )}
                  </div>

                  {unmeasuredSelectedCount > 0 && (
                    <span className="text-[10px] text-yellow-300 font-mono text-center">
                      {t('scanFoundPartial').replace('{count}', String(unmeasuredSelectedCount))}
                    </span>
                  )}

                  {/* The count above is the result; a bar here had a fixed 65. */}

                  <div className="flex items-center gap-1.5 flex-wrap justify-center">
                    <button
                      onClick={executeOptimization}
                      className="px-4 py-2 min-h-[38px] bg-emerald-400 text-black font-extrabold text-xs flex items-center justify-center gap-1.5 border-2 border-white hover:bg-emerald-300 active:scale-95 cursor-pointer shadow-[0_0_10px_rgba(16,185,129,0.4)] font-orbitron tracking-wider"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{t('fixAll')}</span>
                    </button>
                    <button
                      onClick={resetScan}
                      className="p-2 min-h-[38px] min-w-[38px] bg-[var(--panel-bar)] border border-cyan-400 text-white hover:bg-cyan-900 cursor-pointer flex items-center justify-center"
                      title={t('newScan')}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {scanState === 'fixing' && (
                <div className="flex flex-col items-center w-full space-y-3">
                  <div className="text-center space-y-1">
                    <span className="text-xs text-emerald-300 font-bold block crt-glow-emerald font-chakra">{t('fixingAndRepairing')}</span>
                    <span className="text-3xl sm:text-4xl font-black text-emerald-300 font-orbitron tracking-wider crt-glow-emerald">{scanProgress}%</span>
                  </div>

                  <DosProgressBar
                    value={scanProgress}
                    totalBlocks={35}
                    color="emerald"
                    size="lg"
                    showPercentage={false}
                  />

                  <span className="text-xs text-emerald-300 font-bold text-center font-chakra">
                    {t('scan_applying_patches')}
                  </span>
                </div>
              )}

              {scanState === 'completed' && (
                <div className="flex flex-col items-center w-full space-y-3">
                  <div className="text-center space-y-1">
                    <span className="text-xs text-emerald-300 font-bold block crt-glow-emerald font-chakra">{t('scanClean')}</span>
                    <div className="grid grid-cols-2 gap-2 w-full text-center">
                      <div>
                        <span className="block text-[10px] text-slate-300 font-mono">{t('purgeFreedLabel')}</span>
                        <span className="text-xl font-black text-emerald-300 font-orbitron tracking-wider">
                          {formatFreed(optimizationOutcome?.purgeFreedMb)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-300 font-mono">{t('cleanFreedLabel')}</span>
                        <span className="text-xl font-black text-cyan-300 font-orbitron tracking-wider">
                          {formatFreed(optimizationOutcome?.cleanFreedMb)}
                        </span>
                      </div>
                    </div>
                    <span className="block text-xs text-emerald-300 font-bold">
                      {!optimizationOutcome
                        ? t('measurementUnavailable')
                        : describeActions(optimizationOutcome.applied, { one: t('actionsOne'), many: t('actionsMany') })}
                    </span>
                  </div>

                  {optimizationOutcome && optimizationOutcome.failed.length > 0 && (
                    <span className="text-xs text-yellow-300 text-center">
                      {incompleteRunMessage(
                        t('runOptSubject'),
                        optimizationOutcome.applied,
                        optimizationOutcome.failed,
                        {
                          template: t('runIncompleteTemplate'),
                          one: t('actionsOne'),
                          many: t('actionsMany')
                        }
                      )}
                    </span>
                  )}


                  <button
                    onClick={resetScan}
                    className="px-5 py-2 bg-cyan-400 text-black font-bold text-xs hover:bg-cyan-300 cursor-pointer flex items-center gap-2 font-orbitron tracking-wider"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t('newScan')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Side Status Panel */}
          <div className="lg:col-span-7 space-y-2">
            <div>
              <div className="text-xs text-yellow-300 font-bold uppercase tracking-wider flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-cyan-300" />
                  <span>{t('maintenanceEngineStatus')}</span>
                </div>
                {realReport && (
                  <span className="text-[10px] bg-[var(--chrome)] text-cyan-300 px-1 border border-cyan-400">
                    {t('hw_detected_badge')}
                  </span>
                )}
              </div>
              <h2 className="text-base font-bold text-white mt-0.5">
                {scanState === 'idle' && t('scan_state_idle_heading')}
                {scanState === 'scanning' && t('scan_state_scanning_heading')}
                {scanState === 'scanned' && t('scan_state_scanned_heading')}
                {scanState === 'fixing' && t('scan_state_fixing_heading')}
                {scanState === 'completed' && t('scan_state_completed_heading')}
              </h2>
              {scanState !== 'idle' && scanState !== 'scanning' && scanFailedProbes.length > 0 && (
                <p className="text-xs text-yellow-300 mt-0.5">
                  {t('toastDiagIncomplete').replace('{message}', scanFailedProbes.join(' '))}
                </p>
              )}
            </div>

            {/* Real Hardware Detected Strip */}
            {realReport && (
              <div className="bg-[var(--panel-deep)] border border-cyan-400/60 p-2 text-xs text-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-chakra">
                <span className="inline-flex items-center gap-1.5"><Laptop className="w-4 h-4 text-cyan-300 shrink-0" /><strong className="text-white text-xs sm:text-[13px]">{realReport.software.osName} {realReport.software.osVersion}</strong></span>
                <span className="inline-flex items-center gap-1.5"><Zap className="w-4 h-4 text-yellow-300 shrink-0" /><strong className="text-cyan-300 text-xs sm:text-[13px]">{telemetry.cpuDetails?.modelName || cpuSummary}</strong></span>
                <span className="inline-flex items-center gap-1.5"><Gamepad2 className="w-4 h-4 text-rose-300 shrink-0" /><strong className="text-yellow-300 text-xs sm:text-[13px]">{telemetry.gpuDetails?.name || (realReport.hardware.gpuDetected ? realReport.hardware.gpuRenderer : t('measurementUnavailable'))}</strong></span>
                <span className="inline-flex items-center gap-1.5"><Cpu className="w-4 h-4 text-emerald-300 shrink-0" /><strong className="text-emerald-300 text-xs sm:text-[13px]"><MeasuredValue reading={ramReading} format={(ram) => `${ram.gb} GB RAM`} fallback={`RAM ${t('measurementUnavailable')}`} /></strong></span>
              </div>
            )}

            {/* Metrics grid with tooltips */}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2 border-2 border-cyan-400 bg-[var(--panel-btn)] p-2.5 text-xs sm:text-[13px]">
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-200 text-xs font-bold">{t('purgeFreedLabel')}</span>
                  <HelpTooltip title={t('purgeFreedLabel')} text={t('tooltip_space_text')} />
                </div>
                <span className="text-yellow-300 font-extrabold text-sm sm:text-base font-orbitron crt-glow-yellow block mt-0.5">
                  {formatFreed(totalPurgeFreedMb)}
                </span>
              </div>
              <div>
                <span className="text-slate-200 text-xs font-bold block">{t('cleanFreedLabel')}</span>
                <span className="text-cyan-300 font-extrabold text-sm sm:text-base font-orbitron crt-glow-cyan block mt-0.5">
                  {formatFreed(totalCleanFreedMb)}
                </span>
              </div>
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-200 text-xs font-bold">{t('btn_optimized_label')}</span>
                  <HelpTooltip title={t('tooltip_perf_title')} text={t('tooltip_perf_text')} />
                </div>
                <span className="text-emerald-300 font-extrabold text-sm sm:text-base font-orbitron crt-glow-emerald block mt-0.5">
                  {totalIssuesRepaired} {totalIssuesRepaired === 1 ? t('btn_tweaks_singular') : t('btn_tweaks_plural')}
                </span>
              </div>
              <div>
                <span className="text-slate-200 text-xs font-bold block">{t('lastCheck')}</span>
                <span className="text-white text-xs sm:text-[13px] font-semibold block break-words mt-0.5">
                  {lastOptimizationDate ?? t('lastOptInitial')}
                </span>
              </div>
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-200 text-xs font-bold">{t('scCpuLabel')}</span>
                  <HelpTooltip title={t('scCpuTooltipTitle')} text={t('scCpuTooltipText')} />
                </div>
                <span className="text-yellow-300 font-extrabold text-sm sm:text-base font-orbitron crt-glow-yellow block mt-0.5">
                  {telemetry.cpuTotal === null ? t('measurementUnavailable') : `${telemetry.cpuTotal}%`}
                </span>
              </div>
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-200 text-xs font-bold">{t('ramUsage')}</span>
                  <HelpTooltip
                    title={t('tooltip_ram_title')}
                    text={t(ramSourceKeys(hostInfo?.platform).tooltip)}
                    position="left"
                  />
                </div>
                <span className="text-cyan-300 font-extrabold text-sm sm:text-base font-orbitron crt-glow-cyan block mt-0.5">
                  {telemetry.ramPercentage === null ? t('measurementUnavailable') : `${telemetry.ramPercentage}%`}
                </span>
              </div>
            </div>

            {/* Found Items Alert Box */}
            {scanState === 'scanned' && (
              <div className="border-2 border-yellow-400 bg-[var(--warn-surface)] p-3 text-xs sm:text-[13px] text-yellow-200 flex items-center justify-between">
                <div>
                  <span className="font-bold block text-yellow-300 flex items-center gap-1.5 text-xs sm:text-sm">
                    <AlertTriangle className="w-4 h-4 text-yellow-300 shrink-0" />
                    {measuredSelectedCount === 0
                      ? t('scan_category_not_measured')
                      : <>{totalSelectedFoundCount} {t('items_to_optimize')} (~{(totalSelectedFoundSize / 1024).toFixed(2)} GB {t('recoverable_space')})</>}
                  </span>
                  {unmeasuredSelectedCount > 0 && (
                    <span className="text-[10px] text-yellow-300 block">
                      {t('scanFoundPartial').replace('{count}', String(unmeasuredSelectedCount))}
                    </span>
                  )}
                  <span className="text-xs text-slate-300 mt-0.5 block">
                    {t('repair_recommendation')}
                  </span>
                </div>
                <button
                  onClick={executeOptimization}
                  className="px-3.5 py-1.5 bg-yellow-300 text-black font-extrabold text-xs sm:text-[13px] hover:bg-yellow-200 cursor-pointer shrink-0 ml-2 font-orbitron"
                >
                  {t('repair_btn_short')}
                </button>
              </div>
            )}
          </div>
        </div>
      </LiquidGlassCard>

      {/* Visual Disk Space Analyzer */}
      <DiskSpaceAnalyzer />

      {/* Diagnostics Categories Grid */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1 bg-[var(--panel-bar)] border border-cyan-400 p-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-cyan-300">{t('modulesTitle')}</span>
            <HelpTooltip
              title={t('tooltip_modules_title')}
              text={t('tooltip_modules_text')}
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => {
                scanCategories.forEach((c) => {
                  if (!c.selected) toggleScanCategory(c.id);
                });
              }}
              className="text-yellow-300 hover:text-white cursor-pointer font-bold"
            >
              {t('selectAll')}
            </button>
            <button
              onClick={() => {
                scanCategories.forEach((c) => {
                  if (c.selected) toggleScanCategory(c.id);
                });
              }}
              className="text-slate-300 hover:text-white cursor-pointer"
            >
              {t('deselectAll')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 items-start gap-2.5">
          {scanCategories.map((cat) => {
            const isExpanded = expandedCategoryId === cat.id;

            return (
              <LiquidGlassCard
                key={cat.id}
                variant={cat.status === 'clean' ? 'emerald' : cat.status === 'found' ? 'amber' : 'default'}
                className="p-2.5 sm:p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <button
                      onClick={() => toggleScanCategory(cat.id)}
                      className={`w-4 h-4 mt-0.5 flex items-center justify-center font-bold text-xs cursor-pointer border ${
                        cat.selected
                          ? 'bg-cyan-400 border-white text-black font-extrabold'
                          : 'bg-[var(--panel-deep)] border-cyan-600 text-transparent'
                      }`}
                    >
                      ✓
                    </button>

                    <div>
                      <div className="flex items-center gap-1.5">
                        {getCategoryIcon(cat.id)}
                        <h4 className="text-xs sm:text-[13px] font-bold text-white tracking-wide">
                          {t('cat_' + cat.id + '_name') || cat.name}
                        </h4>
                      </div>
                      <p className="text-xs text-slate-200 mt-1 break-words leading-relaxed">
                        {t('cat_' + cat.id + '_desc') || cat.description}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Status bar */}
                <div className="mt-2.5 pt-2 border-t border-cyan-500/40 flex items-center justify-between text-xs">
                  <div>
                    {cat.status === 'clean' ? (
                      <span className="text-emerald-300 font-bold text-xs crt-glow-emerald flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {t('clean_and_optimized')}
                      </span>
                    ) : cat.status === 'found' ? (
                      <span className="text-yellow-300 font-bold text-xs crt-glow-yellow">
                        {cat.count} {t('issues_found_label')} {cat.sizeMb > 0 ? `(${(cat.sizeMb / 1024).toFixed(1)} GB)` : ''}
                      </span>
                    ) : (
                      <span className="text-cyan-300 text-xs font-semibold">
                        {cat.measured ? `${cat.count} ${t('items_ready_label')}` : t('scan_category_not_measured')}
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => setExpandedCategoryId(isExpanded ? null : cat.id)}
                    className="text-cyan-300 hover:text-white text-xs font-bold cursor-pointer"
                  >
                    {isExpanded ? t('btn_hide') : t('btn_details')}
                  </button>
                </div>

                {/* Expanded items */}
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="mt-2 pt-2 border-t border-cyan-500/30 space-y-1"
                    >
                      {cat.details.map((detail, idx) => (
                        <div key={idx} className="text-xs text-slate-100 bg-[var(--panel-deep)] p-1.5 border border-cyan-600/40">
                          &gt; {detail}
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </LiquidGlassCard>
            );
          })}
        </div>
      </div>

      {/* Quick Launchpad to dedicated modules */}
      <div className="grid grid-cols-1 md:grid-cols-3 items-start gap-2.5 pt-1">
        <LiquidGlassCard
          hoverEffect={true}
          onClick={() => setActiveTab('drivers')}
          className="cursor-pointer group p-2.5 sm:p-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-yellow-300 shrink-0" />
              <div>
                <h4 className="text-xs sm:text-[13px] font-bold text-white group-hover:text-yellow-300">
                  {t('quick_launch_drivers')}
                </h4>
                <p className="text-xs text-slate-300 mt-0.5">{t('quick_launch_drivers_desc')}</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-cyan-300 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </LiquidGlassCard>

        <LiquidGlassCard
          hoverEffect={true}
          onClick={() => setActiveTab('startup')}
          className="cursor-pointer group p-2.5 sm:p-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Rocket className="w-4 h-4 text-rose-300 shrink-0" />
              <div>
                <h4 className="text-xs sm:text-[13px] font-bold text-white group-hover:text-yellow-300">
                  {t('quick_launch_startup')}
                </h4>
                <p className="text-xs text-slate-300 mt-0.5">{t('quick_launch_startup_desc')}</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-cyan-300 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </LiquidGlassCard>

        <LiquidGlassCard
          hoverEffect={true}
          onClick={() => setActiveTab('monitor')}
          className="cursor-pointer group p-2.5 sm:p-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-cyan-300 shrink-0" />
              <div>
                <h4 className="text-xs sm:text-[13px] font-bold text-white group-hover:text-yellow-300">
                  {t('quick_launch_monitor')}
                </h4>
                <p className="text-xs text-slate-300 mt-0.5">{t('quick_launch_monitor_desc')}</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-cyan-300 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </LiquidGlassCard>
      </div>
    </div>
  );
};

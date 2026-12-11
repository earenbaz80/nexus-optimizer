import React, { useState, useEffect, useRef } from 'react';
import { useSystem } from '../../context/SystemContext';
import { 
  Volume2, 
  VolumeX, 
  Globe, 
  HelpCircle, 
  Maximize2, 
  Minimize2, 
  X,
  Minus,
  Square,
  Terminal,
  Flame,
  Download,
  Wifi,
  ShieldCheck,
  Battery,
  MemoryStick,
  Cpu,
  Activity,
  ChevronLeft
} from 'lucide-react';
import { BoostProfile } from '../../types/system';
import { formatHealthCoverage, readHealthScore } from '../../shared/healthReading';
import { formatMeasurement, isAvailable } from '../../shared/measurement';
import { readTotalRam } from '../../shared/ramReading';
import { LANGUAGE_LABELS, Language } from '../../i18n/translations';
import { HelpTooltip } from '../common/HelpTooltip';
import { HelpSystemModal } from '../common/HelpSystemModal';
import { CliTerminalModal } from '../terminal/CliTerminalModal';
import { HardwareBenchmarkModal } from '../benchmark/HardwareBenchmarkModal';
import { NetworkSpeedModal } from '../network/NetworkSpeedModal';
import { PrivacySecurityModal } from '../security/PrivacySecurityModal';
import { PowerBatteryModal } from '../power/PowerBatteryModal';
import { downloadAsciiReport, reportTexts } from '../../utils/reportExporter';

/** Replaces `{name}` markers in a translated text. */
const fillText = (text: string, vars: Record<string, string>) =>
  Object.entries(vars).reduce((acc, [key, value]) => acc.replace(`{${key}}`, value), text);

interface HeaderProps {}

export const Header: React.FC<HeaderProps> = () => {
  const { 
    setActiveTab, 
    boostProfile, 
    setBoostProfile, 
    powerProfiles,
    activePowerPlan,
    purgeRamNow, 
    isPurgingRam,
    telemetry,
    soundBeepEnabled,
    setSoundBeepEnabled,
    language,
    setLanguage,
    t,
    realReport,
    hostInfo,
    healthScore,
    registryItems,
    startupItems,
    totalPurgeFreedMb,
    totalCleanFreedMb,
    totalIssuesRepaired,
    lastOptimizationDate
  } = useSystem();

  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isCliOpen, setIsCliOpen] = useState(false);
  const [isBenchmarkOpen, setIsBenchmarkOpen] = useState(false);
  const [isNetOpen, setIsNetOpen] = useState(false);
  const [isSecurityOpen, setIsSecurityOpen] = useState(false);
  const [isBatteryOpen, setIsBatteryOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [actionsScrolled, setActionsScrolled] = useState(false);
  const headerActionsRef = useRef<HTMLDivElement>(null);

  // Marca si la fila quedó desplazada para mostrar la flecha de "hay más a la
  // izquierda".
  const updateActionsScrolled = () => {
    const el = headerActionsRef.current;
    setActionsScrolled(!!el && el.scrollLeft > 2);
  };

  // Un contenedor con scroll solo horizontal no se mueve con la rueda: el delta
  // vertical (rueda) y el horizontal (trackpad) se aplican a scrollLeft. En los
  // bordes no se intercepta el evento, así el scroll sigue su curso normal.
  useEffect(() => {
    const el = headerActionsRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || el.scrollWidth <= el.clientWidth + 1) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientWidth : 1;
      const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (delta === 0) return;
      const before = el.scrollLeft;
      el.scrollLeft = before + delta * unit;
      if (el.scrollLeft !== before) event.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Si la fila no entra, arranca pegada al extremo derecho: así el idioma, el
  // sonido, la pantalla completa y la ayuda quedan a la vista completos, y los
  // controles de la izquierda se alcanzan desplazando la fila. Deja de
  // recolocarse cuando la persona mueve la fila por su cuenta.
  useEffect(() => {
    const el = headerActionsRef.current;
    if (!el) return;
    let auto = true;
    const stopAuto = () => { auto = false; };
    const alignToEnd = () => {
      if (auto && el.scrollWidth > el.clientWidth + 1) el.scrollLeft = el.scrollWidth;
      updateActionsScrolled();
    };
    alignToEnd();
    const observer = new ResizeObserver(alignToEnd);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    window.addEventListener('resize', alignToEnd);
    el.addEventListener('wheel', stopAuto, { passive: true });
    el.addEventListener('pointerdown', stopAuto);
    el.addEventListener('keydown', stopAuto);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', alignToEnd);
      el.removeEventListener('wheel', stopAuto);
      el.removeEventListener('pointerdown', stopAuto);
      el.removeEventListener('keydown', stopAuto);
    };
  }, [language]);

  // Monitor Fullscreen API changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.error(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch((err) => {
          console.error(`Error attempting to exit fullscreen: ${err.message}`);
        });
      }
    }
  };

  const boostModes: { id: BoostProfile; label: string }[] = [
    { id: 'balanced', label: 'STD' },
    { id: 'gaming', label: 'GAME' },
    { id: 'performance', label: 'MAX' },
    { id: 'eco', label: 'ECO' }
  ];

  // Real Hardware Display Metrics (Ground truth from host info)
  const displayCpuUsage = typeof hostInfo?.cpuUsagePercent === 'number'
    ? hostInfo.cpuUsagePercent
    : telemetry.cpuTotal;

  // No reading means no model and no frequency: the header says so instead of
  // showing a processor that may not be the one in the machine.
  const displayCpuFreq = hostInfo?.cpuSpeedMhz
    ? `${(hostInfo.cpuSpeedMhz / 1000).toFixed(2)} GHz`
    : (telemetry.cpuDetails?.ghz ?? t('measurementUnavailable'));

  const displayCpuModel = hostInfo?.cpuModel || telemetry.cpuDetails?.modelName || t('measurementUnavailable');

  // Nothing is measured yet -> show a dash instead of an invented reading.
  const hasRamReading = telemetry.history.ram.length > 0;

  const displayRamPct: number | null = typeof hostInfo?.memPercentage === 'number'
    ? hostInfo.memPercentage
    : hasRamReading ? telemetry.ramPercentage : null;

  const displayRamUsedGb: number | null = hostInfo?.usedMemMb
    ? Number((hostInfo.usedMemMb / 1024).toFixed(1))
    : hasRamReading ? telemetry.ramUsedGb : null;

  const healthReading = readHealthScore({
    hostInfo,
    healthScore,
    healthSampleCount: registryItems.length + startupItems.length
  });

  // Host reading first; navigator.deviceMemory is only a labelled fallback.
  const ramReading = readTotalRam({ hostInfo, deviceMemoryGb: realReport?.hardware.deviceMemoryGb });

  const displayRamTotalGb: number | null = isAvailable(ramReading)
    ? ramReading.value.gb
    : telemetry.ramTotalGb > 0 ? telemetry.ramTotalGb : null;

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-[var(--table-head)] text-black font-mono border-b-2 border-cyan-300 px-3 py-2 pt-2.5 pb-2 flex items-center justify-between gap-2 transition-all select-none shadow-[0_2px_10px_rgba(0,0,0,0.5)] window-drag-region cursor-grab active:cursor-grabbing">
        {/* Zone 1: Window Controls (Esquina Superior Izquierda) & App Identity */}
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Esquina Superior Izquierda: Botones de Ventana (Cerrar, Minimizar, Maximizar) */}
          <div className="flex items-center gap-1.5 bg-black/70 p-1.5 border border-black shadow-[2px_2px_0px_rgba(0,0,0,0.8)] window-no-drag">
            <button
              onClick={() => {
                if (window.electronAPI?.close) {
                  window.electronAPI.close();
                } else if (window.confirm(t('hdrExitConfirm'))) {
                  window.close();
                }
              }}
              className="w-4 h-4 rounded-full bg-rose-500 hover:bg-rose-400 border border-rose-200/80 flex items-center justify-center text-black font-black cursor-pointer transition-transform hover:scale-110 shadow-[0_0_8px_rgba(244,63,94,0.9)]"
              title={t('hdrCloseTitle')}
              aria-label={t('hdrCloseAria')}
            >
              <X className="w-2.5 h-2.5 text-black stroke-[3]" />
            </button>

            <button
              onClick={() => {
                if (window.electronAPI?.minimize) {
                  window.electronAPI.minimize();
                } else {
                  toggleFullscreen();
                }
              }}
              className="w-4 h-4 rounded-full bg-amber-400 hover:bg-amber-300 border border-amber-100/80 flex items-center justify-center text-black font-black cursor-pointer transition-transform hover:scale-110 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
              title={t('hdrMinTitle')}
              aria-label={t('hdrMinAria')}
            >
              <Minus className="w-2.5 h-2.5 text-black stroke-[3]" />
            </button>

            <button
              onClick={() => {
                if (window.electronAPI?.maximize) {
                  window.electronAPI.maximize();
                } else {
                  toggleFullscreen();
                }
              }}
              className="w-4 h-4 rounded-full bg-emerald-400 hover:bg-emerald-300 border border-emerald-100/80 flex items-center justify-center text-black font-black cursor-pointer transition-transform hover:scale-110 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
              title={t('hdrMaxTitle')}
              aria-label={t('hdrMaxAria')}
            >
              <Square className="w-2 h-2 text-black stroke-[3]" />
            </button>
          </div>

          <div className="h-6 w-[1px] bg-black/40" />

          {/* Logo & App Title */}
          <div className="flex items-center gap-2 window-no-drag">
            <div className="h-8 w-8 bg-[var(--chrome)] text-cyan-300 flex items-center justify-center font-bold border border-cyan-300 shrink-0 shadow-[2px_2px_0px_rgba(0,0,0,0.8)]">
              <Activity className="w-4.5 h-4.5 text-cyan-300 animate-pulse" />
            </div>

            <button
              onClick={() => setActiveTab('dashboard')}
              className="text-xs font-bold tracking-tight text-black hover:text-white header-btn-lift cursor-pointer text-left uppercase py-0.5"
            >
              <span className="font-extrabold text-sm tracking-widest font-orbitron">NEXUS</span>
              <span className="text-[9px] block opacity-90 font-bold tracking-wider font-chakra">OPTIMIZER DESKTOP SYSTEM</span>
            </button>
          </div>
        </div>

        {/* Zone 2: Primary Actions Organized in Logical Clusters - Icon Only with Physical Lift-Up Effect */}
        {/* Una sola fila: el título y los botones de ventana quedan fijos y los
            controles restantes se desplazan en horizontal, sin envolver ni
            recortarse (el body tiene overflow-x: hidden). */}
        <div className="relative flex items-center flex-1 min-w-0">
          {/* Cuando la fila está desplazada, un degradado con flecha marca que a
              la izquierda hay más controles y tapa el corte a mitad de botón. */}
          {actionsScrolled && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 flex items-center bg-[linear-gradient(to_right,var(--table-head)_0,var(--table-head)_50%,transparent_100%)]"
            >
              <ChevronLeft className="w-4 h-4 text-black/80 -ml-1.5" />
            </div>
          )}
          <div
            ref={headerActionsRef}
            onScroll={updateActionsScrolled}
            className="flex items-center gap-2 py-1 window-no-drag flex-1 min-w-0 overflow-x-auto whitespace-nowrap"
          >
          
          {/* Cluster 1: System Audit, Network & Diagnostic Tools.
              `ml-auto` lo alinea a la derecha cuando sobra lugar y se anula solo
              cuando no entra, para que el scroll arranque en el primer control. */}
          <div className="ml-auto flex items-center gap-1.5 shrink-0 bg-black/15 p-1 border border-black/30">
            {/* CLI Terminal Button */}
            <button
              onClick={() => setIsCliOpen(true)}
              className="w-8 h-8 bg-[var(--chrome)] text-cyan-300 hover:text-white font-bold text-xs flex items-center justify-center border border-cyan-300 cursor-pointer header-btn-lift shrink-0"
              title={t('cliTitle')}
              aria-label={t('hdrAriaCli')}
            >
              <Terminal className="w-4 h-4" />
            </button>

            {/* Hardware Benchmark Test Button */}
            <button
              onClick={() => setIsBenchmarkOpen(true)}
              className="w-8 h-8 bg-[var(--chrome)] text-yellow-300 hover:text-white font-bold text-xs flex items-center justify-center border border-cyan-300 cursor-pointer header-btn-lift shrink-0"
              title={t('title_benchmark_btn')}
              aria-label={t('hdrAriaBenchmark')}
            >
              <Flame className="w-4 h-4 fill-current" />
            </button>

            {/* Network Ping & Speed Test Button */}
            <button
              onClick={() => setIsNetOpen(true)}
              className="w-8 h-8 bg-[var(--chrome)] text-cyan-300 hover:text-white font-bold text-xs flex items-center justify-center border border-cyan-300 cursor-pointer header-btn-lift shrink-0"
              title={t('title_network_btn')}
              aria-label={t('hdrAriaNetwork')}
            >
              <Wifi className="w-4 h-4" />
            </button>

            {/* Privacy Shield Button */}
            <button
              onClick={() => setIsSecurityOpen(true)}
              className="w-8 h-8 bg-[var(--chrome)] text-emerald-300 hover:text-white font-bold text-xs flex items-center justify-center border border-cyan-300 cursor-pointer header-btn-lift shrink-0"
              title={t('title_privacy_btn')}
              aria-label={t('hdrAriaPrivacy')}
            >
              <ShieldCheck className="w-4 h-4" />
            </button>

            {/* Battery & Power Health Button */}
            <button
              onClick={() => setIsBatteryOpen(true)}
              className="w-8 h-8 bg-[var(--chrome)] text-lime-400 hover:text-white font-bold text-xs flex items-center justify-center border border-cyan-300 cursor-pointer header-btn-lift shrink-0"
              title={t('title_battery_btn')}
              aria-label={t('hdrAriaBattery')}
            >
              <Battery className="w-4 h-4" />
            </button>

            {/* Export Report TXT Button */}
            <button
              onClick={() => downloadAsciiReport({
                healthScore,
                healthSampleCount: registryItems.length + startupItems.length,
                totalPurgeFreedMb,
                totalCleanFreedMb,
                totalIssuesRepaired,
                lastOptimizationDate: lastOptimizationDate ?? t('lastOptInitial'),
                report: realReport,
                hostInfo
              }, reportTexts(t))}
              className="w-8 h-8 bg-[var(--chrome)] text-emerald-300 hover:text-white font-bold text-xs flex items-center justify-center border border-cyan-300 cursor-pointer header-btn-lift shrink-0"
              title={t('title_export_report_btn')}
              aria-label={t('hdrAriaExport')}
            >
              <Download className="w-4 h-4" />
            </button>
          </div>

          <div className="hidden sm:block w-[1px] h-6 bg-black/40 shrink-0" />

          {/* Cluster 2: Performance & Boost Profile Controls */}
          <div className="flex items-center gap-1.5 shrink-0 bg-black/15 p-1 border border-black/30">
            {/* Boost Mode Selector */}
            <div className="hidden xl:flex items-center gap-1 bg-[var(--chrome)] p-0.5 border border-cyan-300/60">
              {boostModes.map((mode) => (
                <button
                  key={mode.id}
                  onClick={() => setBoostProfile(mode.id)}
                  className={`px-1.5 h-6 text-[10px] font-bold header-btn-lift cursor-pointer ${
                    boostProfile === mode.id
                      ? 'bg-yellow-300 text-black font-extrabold shadow-[0_2px_6px_rgba(0,0,0,0.6)]'
                      : 'text-cyan-300 hover:text-white'
                  }`}
                  title={(() => {
                    const info = powerProfiles.find((p) => p.id === mode.id);
                    const vars = { title: t('title_boost_profile'), label: mode.label };
                    if (!info) return fillText(t('hdrBoostHint'), vars);
                    if (!info.available) return fillText(t('hdrBoostNoPlan'), { ...vars, plan: info.expected });
                    const plan = info.plan?.name ?? '';
                    const isActive = Boolean(activePowerPlan && info.plan?.name === activePowerPlan);
                    return fillText(isActive ? t('hdrBoostActive') : t('hdrBoostPlan'), { ...vars, plan });
                  })()}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {/* Real-time CPU Usage Indicator */}
            <div className="flex items-center gap-1">
              <div
                className="h-8 px-2 sm:px-2.5 text-[11px] font-bold text-cyan-300 bg-[var(--chrome)] border border-cyan-300 flex items-center justify-center gap-1.5 shrink-0 hover:border-yellow-300 transition-colors cursor-default"
                title={fillText(t('hdrCpuTitle'), {
                  pct: displayCpuUsage === null ? t('measurementUnavailable') : `${displayCpuUsage}%`,
                  model: displayCpuModel,
                  freq: displayCpuFreq
                })}
              >
                <Cpu className="w-3.5 h-3.5 text-yellow-300 animate-pulse shrink-0" />
                <span className="text-[9px] text-slate-300 font-extrabold hidden md:inline">CPU:</span>
                <span className="tabular-nums font-bold font-orbitron text-yellow-300">
                  {displayCpuUsage === null ? '--' : `${displayCpuUsage}%`}
                </span>
                <span className="text-[9px] text-cyan-400 font-mono hidden xl:inline opacity-80">[{displayCpuFreq}]</span>
              </div>
            </div>

            {/* Health score and the coverage it was computed from */}
            <div
              className="h-8 px-2 sm:px-2.5 text-[11px] font-bold text-cyan-300 bg-[var(--chrome)] border border-cyan-300 flex items-center justify-center gap-1.5 shrink-0 cursor-default"
              title={`${t('healthLevel')}: ${formatMeasurement(healthReading, (health) => `${health.score}%`, t('measurementUnavailable'))} · ${formatMeasurement(
                healthReading,
                (health) => formatHealthCoverage(health.sampleCount, {
                  one: t('healthCoverageOne'),
                  many: t('healthCoverageMany')
                }),
                t('healthNoCoverage')
              )}`}
            >
              <Activity className={`w-3.5 h-3.5 shrink-0 ${isAvailable(healthReading) && healthReading.value.score > 80 ? 'text-emerald-300' : 'text-yellow-300'}`} />
              {/* Etiqueta corta como CPU: y RAM:. El nombre completo es largo y se
                  cortaba en la fila del encabezado, así que queda en el tooltip. */}
              <span className="text-[9px] text-slate-300 font-extrabold hidden md:inline">{t('health_badge_label')}:</span>
              <span className="tabular-nums font-bold font-orbitron text-emerald-300">
                {formatMeasurement(healthReading, (health) => `${health.score}%`, t('measurementUnavailable'))}
              </span>
              <span className="text-[9px] text-cyan-400 font-mono hidden xl:inline opacity-90">
                {formatMeasurement(
                  healthReading,
                  (health) => formatHealthCoverage(health.sampleCount, {
                    one: t('healthCoverageOne'),
                    many: t('healthCoverageMany')
                  }),
                  t('healthNoCoverage')
                )}
              </span>
            </div>

            {/* RAM Purge Button with MemoryStick RAM Icon */}
            <div className="flex items-center gap-1">
              <button
                onClick={purgeRamNow}
                disabled={isPurgingRam}
                className="h-8 px-2 sm:px-2.5 text-[11px] font-bold text-cyan-300 bg-[var(--chrome)] border border-cyan-300 hover:bg-cyan-950 hover:text-white hover:border-yellow-300 header-btn-lift flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                title={fillText(t('hdrRamTitle'), {
                  title: t('title_ram_purge_btn'),
                  used: String(displayRamUsedGb ?? '—'),
                  total: String(displayRamTotalGb ?? '—'),
                  pct: String(displayRamPct ?? '—')
                })}
                aria-label={t('hdrAriaPurgeRam')}
              >
                <MemoryStick className={`w-3.5 h-3.5 shrink-0 ${isPurgingRam ? 'animate-spin text-yellow-300' : 'text-cyan-300'}`} />
                <span className="text-[9px] text-slate-300 font-extrabold hidden md:inline">RAM:</span>
                <span className="tabular-nums font-bold font-orbitron text-yellow-300">{displayRamPct ?? '—'}%</span>
                <span className="text-[9px] text-cyan-400 font-mono hidden lg:inline opacity-90">
                  ({displayRamUsedGb ?? '—'}/{displayRamTotalGb ?? '—'} GB)
                </span>
              </button>
              <div className="hidden lg:block">
                <HelpTooltip
                  title={t('tooltip_ram_purge_title')}
                  text={t('tooltip_ram_purge_text')}
                  position="bottom-end"
                />
              </div>
            </div>
          </div>

          <div className="hidden sm:block w-[1px] h-6 bg-black/40 shrink-0" />

          {/* Cluster 3: System Preferences (Language, Sound, Fullscreen, Help) */}
          <div className="flex items-center gap-1.5 shrink-0 bg-black/15 p-1 border border-black/30">
            {/* Language Selector */}
            <div className="h-8 flex items-center gap-1 bg-[var(--chrome)] text-cyan-300 px-1.5 text-[11px] border border-cyan-300 header-btn-lift shrink-0">
              <Globe className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                className="bg-transparent text-cyan-300 focus:outline-none cursor-pointer font-bold text-[11px] py-0"
                title={t('title_lang_select')}
              >
                {Object.entries(LANGUAGE_LABELS).map(([langKey, labelObj]) => (
                  <option key={langKey} value={langKey} className="bg-[var(--chrome)] text-cyan-300">
                    [{labelObj.code}]
                  </option>
                ))}
              </select>
            </div>

            {/* Retro Beep Sound Toggle */}
            <button
              onClick={() => setSoundBeepEnabled(!soundBeepEnabled)}
              className={`w-8 h-8 font-bold flex items-center justify-center border cursor-pointer header-btn-lift shrink-0 ${
                soundBeepEnabled
                  ? 'bg-[var(--chrome)] text-yellow-300 border-yellow-300'
                  : 'bg-black/40 text-black/60 border-black/40'
              }`}
              title={soundBeepEnabled ? t('beepOn') : t('beepOff')}
              aria-label={t('hdrAriaBeep')}
            >
              {soundBeepEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Fullscreen Toggle Button */}
            <button
              onClick={toggleFullscreen}
              className="w-8 h-8 bg-[var(--chrome)] text-yellow-300 hover:text-white font-bold text-xs flex items-center justify-center border border-cyan-300 cursor-pointer header-btn-lift shrink-0"
              title={isFullscreen ? t('fullscreenOff') : t('fullscreenOn')}
              aria-label={t('hdrAriaFullscreen')}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            {/* Help Button */}
            <button
              onClick={() => setIsHelpOpen(true)}
              className="w-8 h-8 bg-[var(--chrome)] text-yellow-300 hover:text-white font-bold text-xs flex items-center justify-center border border-cyan-300 cursor-pointer header-btn-lift shrink-0"
              title={t('title_help_btn')}
              aria-label={t('hdrAriaHelp')}
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>

          </div>
        </div>
      </header>

      {/* Modals */}
      <HelpSystemModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
      <CliTerminalModal isOpen={isCliOpen} onClose={() => setIsCliOpen(false)} />
      <HardwareBenchmarkModal isOpen={isBenchmarkOpen} onClose={() => setIsBenchmarkOpen(false)} />
      <NetworkSpeedModal isOpen={isNetOpen} onClose={() => setIsNetOpen(false)} />
      <PrivacySecurityModal isOpen={isSecurityOpen} onClose={() => setIsSecurityOpen(false)} />
      <PowerBatteryModal isOpen={isBatteryOpen} onClose={() => setIsBatteryOpen(false)} />
    </>
  );
};

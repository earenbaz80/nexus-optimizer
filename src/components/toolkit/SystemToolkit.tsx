import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { voiceSynthesizer } from '../../utils/voiceSynthesizer';
import { NativeScriptGenerator } from './NativeScriptGenerator';
import { PowerBatteryModal } from '../power/PowerBatteryModal';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { 
  Wrench, 
  Wifi, 
  ShieldCheck, 
  FileText, 
  Sparkles,
  Search,
  HardDrive,
  Battery
} from 'lucide-react';

export const SystemToolkit: React.FC = () => {
  const {
    flushDnsCache,
    optimizeTcpStack,
    toolkitStatusMessage,
    openSystemRestore,
    auditLogs,
    showToast,
    t
  } = useSystem();

  // restore point state removed (no fake restore points)
  const [isBatteryModalOpen, setIsBatteryModalOpen] = useState(false);
  const [logFilter, setLogFilter] = useState<string>('all');
  const [logSearch, setLogSearch] = useState('');

  const filteredLogs = auditLogs.filter((log) => {
    const matchesCategory = logFilter === 'all' || log.category === logFilter;
    const matchesSearch =
      log.action.toLowerCase().includes(logSearch.toLowerCase()) ||
      log.details.toLowerCase().includes(logSearch.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // handleCreateRestore removed: no fake restore points

  return (
    <div className="space-y-2.5 font-mono">
      {/* Network & Low-Level Tuning Tools */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 px-1">
          <Wrench className="w-4 h-4 text-cyan-400" />
          <h3 className="text-xs font-bold text-white tracking-tight uppercase">
            {t('toolkit_network_title')}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
          <LiquidGlassCard className="p-2 flex flex-col justify-between space-y-2">
            <div className="flex items-start gap-2">
              <div className="w-8 h-8 rounded bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
                <Wifi className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <h4 className="text-xs font-bold text-white">{t('flush_dns_title')}</h4>
                <p className="text-[10px] text-slate-300">
                  {t('flush_dns_desc')}
                </p>
              </div>
            </div>

            <button
              onClick={flushDnsCache}
              disabled={!!toolkitStatusMessage}
              className="w-full py-1.5 bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 hover:bg-cyan-500/30 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('flush_dns_btn')}</span>
            </button>
          </LiquidGlassCard>

          <LiquidGlassCard className="p-2 flex flex-col justify-between space-y-2">
            <div className="flex items-start gap-2">
              <div className="w-8 h-8 rounded bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
                <HardDrive className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <h4 className="text-xs font-bold text-white">{t('tcp_tune_title')}</h4>
                <p className="text-[10px] text-slate-300">
                  {t('tcp_tune_desc')}
                </p>
              </div>
            </div>

            <button
              onClick={optimizeTcpStack}
              disabled={!!toolkitStatusMessage}
              className="w-full py-1.5 bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 hover:bg-indigo-500/30 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('tcp_tune_btn')}</span>
            </button>
          </LiquidGlassCard>

          <LiquidGlassCard className="p-2 flex flex-col justify-between space-y-2">
            <div className="flex items-start gap-2">
              <div className="w-8 h-8 rounded bg-yellow-500/20 border border-yellow-400/30 flex items-center justify-center text-yellow-300 shrink-0">
                <Wrench className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <h4 className="text-xs font-bold text-white">{t('game_turbo_title')}</h4>
                <p className="text-[10px] text-slate-300">
                  {t('game_turbo_desc')}
                </p>
              </div>
            </div>

            <button
              onClick={() => {
                voiceSynthesizer.speak("Game Turbo mode activated.");
                showToast("Game Turbo Core Activated!");
              }}
              className="w-full py-1.5 bg-yellow-500/20 border border-yellow-400/30 text-yellow-300 hover:bg-yellow-500/30 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('game_turbo_btn')}</span>
            </button>
          </LiquidGlassCard>

          <LiquidGlassCard className="p-2 flex flex-col justify-between space-y-2">
            <div className="flex items-start gap-2">
              <div className="w-8 h-8 rounded bg-lime-500/20 border border-lime-400/30 flex items-center justify-center text-lime-300 shrink-0">
                <Battery className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <h4 className="text-xs font-bold text-white">{t('batteryStatus')}</h4>
                <p className="text-[10px] text-slate-300">
                  {t('batteryModalTitle')}
                </p>
              </div>
            </div>

            <button
              onClick={() => setIsBatteryModalOpen(true)}
              className="w-full py-1.5 bg-lime-500/20 border border-lime-400/30 text-lime-300 hover:bg-lime-500/30 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Battery className="w-3.5 h-3.5" />
              <span>{t('net_battery')}</span>
            </button>
          </LiquidGlassCard>
        </div>
      </div>

      {/* Progressive Web App (PWA) Offline & Android Installation Card */}
      <PWAInstallButton variant="card" />

      {/* OS Native Script Generator (.ps1, .bat, .sh) */}
      <NativeScriptGenerator />

      {/* System Restore (honest: opens Windows System Restore UI) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white tracking-tight">
              {t('restore_points_title')}
            </h3>
          </div>
        </div>

        <LiquidGlassCard className="p-4 space-y-2">
          <p className="text-xs text-slate-300">
            Los puntos de restauracion reales se gestionan desde Restaurar sistema de Windows.
            Nexus Optimizer no crea puntos fake; usa el boton para abrir la herramienta oficial.
          </p>
          <button
            onClick={openSystemRestore}
            className="px-3 py-1.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Abrir Restaurar sistema de Windows</span>
          </button>
        </LiquidGlassCard>
      </div>

      {/* Audit Logs & Action History */}
      <div className="space-y-3 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-white tracking-tight">
              {t('audit_logs_title')}
            </h3>
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder={t('search_logs_placeholder')}
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              className="w-full bg-[#071330]/80 border border-cyan-500/20 rounded pl-8 pr-2.5 py-1 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        <LiquidGlassCard className="p-0 overflow-hidden">
          <div className="divide-y divide-cyan-500/10">
            {filteredLogs.map((log) => (
              <div key={log.id} className="p-3.5 hover:bg-cyan-500/5 transition-colors">
                <div className="flex items-center justify-between text-xs mb-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-cyan-400 text-[11px]">{log.timestamp}</span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {log.category}
                    </span>
                    <h5 className="font-bold text-white">{log.action}</h5>
                  </div>
                  {log.freedSpaceMb && (
                    <span className="font-mono text-[11px] text-emerald-400 font-semibold">
                      +{(log.freedSpaceMb / 1024).toFixed(1)} GB
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-300 font-sans pl-16">
                  {log.details}
                </p>
              </div>
            ))}
          </div>
        </LiquidGlassCard>
      </div>

      <PowerBatteryModal isOpen={isBatteryModalOpen} onClose={() => setIsBatteryModalOpen(false)} />
    </div>
  );
};

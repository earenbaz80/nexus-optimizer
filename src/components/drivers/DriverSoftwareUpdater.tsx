import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { MarqueeText } from '../common/MarqueeText';
import { ManualDriverScanner } from './ManualDriverScanner';
import { WindowsNativeDriverTools } from './WindowsNativeDriverTools';
import { DriverFileInspector } from './DriverFileInspector';
import { 
  Download, 
  RefreshCw, 
  Search, 
  CheckCircle2, 
  AlertTriangle, 
  ShieldCheck, 
  Cpu, 
  Terminal, 
  FileCode, 
  Monitor, 
  Smartphone, 
  Sliders, 
  Check, 
  Filter,
  Eye,
  ExternalLink,
  Info
} from 'lucide-react';

export const DriverSoftwareUpdater: React.FC = () => {
  const {
    drivers,
    software,
    driverPlatform,
    setDriverPlatform,
    updateSingleDriver,
    updateAllDrivers,
    updateSingleSoftware,
    updateAllSoftware,
    verifySingleDriver,
    verifySingleSoftware,
    t
  } = useSystem();

  const [activeSubTab, setActiveSubTab] = useState<'all' | 'drivers' | 'software' | 'tools' | 'inspector'>('all');
  const [filterQuery, setFilterQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'outdated' | 'updated'>('all');
  const [backupDriversBeforeUpdate, setBackupDriversBeforeUpdate] = useState(true);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  const outdatedDrivers = drivers.filter((d) => d.status === 'outdated');
  const outdatedSoftware = software.filter((s) => s.status === 'outdated');
  const totalOutdatedCount = outdatedDrivers.length + outdatedSoftware.length;
  const criticalOutdatedCount = outdatedDrivers.filter((d) => d.severity === 'critical').length;

  const filteredDrivers = drivers.filter((d) => {
    const matchesQuery =
      d.name.toLowerCase().includes(filterQuery.toLowerCase()) ||
      d.deviceCategory.toLowerCase().includes(filterQuery.toLowerCase()) ||
      d.hardwareId.toLowerCase().includes(filterQuery.toLowerCase());

    if (!matchesQuery) return false;

    if (severityFilter === 'critical') return d.severity === 'critical' && d.status === 'outdated';
    if (severityFilter === 'outdated') return d.status === 'outdated';
    if (severityFilter === 'updated') return d.status === 'updated';
    return true;
  });

  const filteredSoftware = software.filter((s) => {
    const matchesQuery =
      s.name.toLowerCase().includes(filterQuery.toLowerCase()) ||
      s.publisher.toLowerCase().includes(filterQuery.toLowerCase()) ||
      s.category.toLowerCase().includes(filterQuery.toLowerCase());

    if (!matchesQuery) return false;

    if (severityFilter === 'critical') return s.vulnerabilitiesFixed > 2 && s.status === 'outdated';
    if (severityFilter === 'outdated') return s.status === 'outdated';
    if (severityFilter === 'updated') return s.status === 'updated';
    return true;
  });

  const handleUpdateAll = () => {
    if (activeSubTab === 'drivers') {
      updateAllDrivers();
    } else if (activeSubTab === 'software') {
      updateAllSoftware();
    } else {
      updateAllDrivers();
      updateAllSoftware();
    }
  };

  return (
    <div className="space-y-2.5 font-mono">
      {/* Platform Switcher Banner (Windows PC vs GNU/Linux Desktop) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 bg-[#000044] border-2 border-cyan-400">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-[#000088] border border-cyan-300 text-cyan-300">
            <Monitor className="w-5 h-5 text-cyan-300" />
          </div>
          <div>
            <div className="text-xs font-bold text-white uppercase flex items-center gap-2">
              <span>ENTORNO DE ORDENADOR DETECTADO:</span>
              <span className="px-1.5 py-0.2 text-[10px] font-bold border bg-cyan-950 text-cyan-300 border-cyan-400">
                {driverPlatform === 'windows' ? 'WINDOWS DESKTOP PC' : 'GNU/LINUX DESKTOP'}
              </span>
            </div>
            <p className="text-[11px] text-slate-300">
              {driverPlatform === 'windows'
                ? 'Inspección de hardware Win32, adaptadores DirectX, drivers WHQL y subsistemas Windows.'
                : 'Inspección de kernel Linux, adaptadores de red, controladoras de disco y paquetes del sistema.'}
            </p>
          </div>
        </div>

        {/* Platform Selector Buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setDriverPlatform('windows')}
            className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
              driverPlatform === 'windows'
                ? 'bg-cyan-400 text-black border-white shadow-[0_0_10px_rgba(6,182,212,0.6)] font-extrabold'
                : 'bg-[#000066] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Windows PC</span>
          </button>

          <button
            onClick={() => setDriverPlatform('linux')}
            className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
              driverPlatform === 'linux'
                ? 'bg-cyan-400 text-black border-white shadow-[0_0_10px_rgba(6,182,212,0.6)] font-extrabold'
                : 'bg-[#000066] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>GNU/Linux PC</span>
          </button>
        </div>
      </div>

      {/* Hero Overview */}
      <LiquidGlassCard variant="elevated" title={t('drivers_module_title')}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span>
                {totalOutdatedCount > 0
                  ? `${totalOutdatedCount} ${t('updates_available')}`
                  : t('all_drivers_updated')}
              </span>
              {criticalOutdatedCount > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 bg-rose-600 text-white font-extrabold animate-pulse">
                  {criticalOutdatedCount} CRÍTICAS
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-300">
              {driverPlatform === 'windows'
                ? 'Controladores y adaptadores físicos de Windows PC con firmas WHQL.'
                : 'Módulos reales del Kernel GNU/Linux y adaptadores del sistema.'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <label className="flex items-center gap-1 text-xs text-yellow-300 bg-[#000055] px-2 py-1 border border-cyan-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={backupDriversBeforeUpdate}
                onChange={(e) => setBackupDriversBeforeUpdate(e.target.checked)}
                className="accent-cyan-400 cursor-pointer"
              />
              <span>{t('backup_sys')}</span>
            </label>

            <button
              onClick={handleUpdateAll}
              disabled={totalOutdatedCount === 0}
              className="px-3.5 py-1.5 bg-yellow-300 text-black font-extrabold text-xs flex items-center gap-1.5 border border-white hover:bg-yellow-200 disabled:opacity-50 cursor-pointer min-h-[34px] shadow-[0_0_8px_rgba(250,204,21,0.4)] active:scale-95"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('update_all_drivers_btn')}</span>
            </button>
          </div>
        </div>
      </LiquidGlassCard>

      {/* Manual Driver & Software Scanner Hub */}
      <ManualDriverScanner />

      {/* Navigation Sub-Tabs & Filtering */}
      <div className="space-y-1.5">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-1.5">
          {/* Sub-tabs */}
          <div className="flex items-center bg-[#000080] border border-cyan-400 p-0.5 text-xs overflow-x-auto touch-pan-x no-scrollbar">
            <button
              onClick={() => setActiveSubTab('all')}
              className={`px-2.5 py-1 min-h-[32px] font-bold cursor-pointer whitespace-nowrap ${
                activeSubTab === 'all' ? 'bg-cyan-400 text-black' : 'text-slate-200 hover:text-white'
              }`}
            >
              {t('drivers_subtab_all').toUpperCase()} ({drivers.length + software.length})
            </button>
            <button
              onClick={() => setActiveSubTab('drivers')}
              className={`px-3 py-1 min-h-[32px] font-bold cursor-pointer whitespace-nowrap ${
                activeSubTab === 'drivers' ? 'bg-cyan-400 text-black' : 'text-slate-200 hover:text-white'
              }`}
            >
              {t('drivers_subtab_drivers').toUpperCase()} ({drivers.length})
            </button>
            <button
              onClick={() => setActiveSubTab('software')}
              className={`px-3 py-1 min-h-[32px] font-bold cursor-pointer whitespace-nowrap ${
                activeSubTab === 'software' ? 'bg-cyan-400 text-black' : 'text-slate-200 hover:text-white'
              }`}
            >
              {t('drivers_subtab_software').toUpperCase()} ({software.length})
            </button>
            <button
              onClick={() => setActiveSubTab('tools')}
              className={`px-3 py-1 min-h-[32px] font-bold cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                activeSubTab === 'tools' ? 'bg-yellow-300 text-black' : 'text-yellow-300 hover:text-yellow-200'
              }`}
            >
              <Terminal className="w-3 h-3" />
              <span>{t('navToolkit').toUpperCase()}</span>
            </button>
            <button
              onClick={() => setActiveSubTab('inspector')}
              className={`px-3 py-1 min-h-[32px] font-bold cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                activeSubTab === 'inspector' ? 'bg-emerald-400 text-black' : 'text-emerald-300 hover:text-emerald-200'
              }`}
            >
              <FileCode className="w-3 h-3" />
              <span>{t('scriptsTitle').split(' ')[0].toUpperCase()} / INF</span>
            </button>
          </div>

          {/* Search bar */}
          <div className="relative w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-cyan-300 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder={t('search_drivers_placeholder')}
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              className="w-full bg-[#000066] border border-cyan-400 pl-8 pr-2 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
            />
          </div>
        </div>

        {/* Severity Filter pills */}
        {(activeSubTab === 'all' || activeSubTab === 'drivers' || activeSubTab === 'software') && (
          <div className="flex items-center gap-1 text-[11px] bg-[#000055] p-1 border border-cyan-900">
            <Filter className="w-3 h-3 text-cyan-400 ml-1" />
            <span className="text-slate-400 mr-1">Filtrar estado:</span>
            <button
              onClick={() => setSeverityFilter('all')}
              className={`px-2 py-0.2 border ${severityFilter === 'all' ? 'bg-cyan-400 text-black font-bold border-white' : 'text-slate-300 border-transparent hover:border-cyan-700'}`}
            >
              Todos ({drivers.length + software.length})
            </button>
            <button
              onClick={() => setSeverityFilter('critical')}
              className={`px-2 py-0.2 border ${severityFilter === 'critical' ? 'bg-rose-600 text-white font-bold border-white' : 'text-rose-300 border-transparent hover:border-rose-700'}`}
            >
              Críticos ({criticalOutdatedCount})
            </button>
            <button
              onClick={() => setSeverityFilter('outdated')}
              className={`px-2 py-0.2 border ${severityFilter === 'outdated' ? 'bg-amber-500 text-black font-bold border-white' : 'text-amber-300 border-transparent hover:border-amber-700'}`}
            >
              Desactualizados ({totalOutdatedCount})
            </button>
            <button
              onClick={() => setSeverityFilter('updated')}
              className={`px-2 py-0.2 border ${severityFilter === 'updated' ? 'bg-emerald-600 text-white font-bold border-white' : 'text-emerald-300 border-transparent hover:border-emerald-700'}`}
            >
              Al día ({drivers.length + software.length - totalOutdatedCount})
            </button>
          </div>
        )}
      </div>

      {/* Tools View */}
      {activeSubTab === 'tools' && <WindowsNativeDriverTools />}

      {/* File Inspector View */}
      {activeSubTab === 'inspector' && <DriverFileInspector />}

      {/* Drivers List */}
      {(activeSubTab === 'all' || activeSubTab === 'drivers') && (
        <div className="space-y-2">
          <div className="bg-[#00aaaa] text-black px-2 py-1 text-xs font-bold flex justify-between items-center">
            <span className="flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-black" />
              <span>{t('hw_devices_title')}</span>
            </span>
            <span>{outdatedDrivers.length} {t('obtained_count')} / {drivers.length} TOTAL</span>
          </div>

          <div className="space-y-1.5">
            {filteredDrivers.length === 0 ? (
              <div className="p-4 text-center text-xs text-yellow-300 border border-cyan-800 bg-[#000033]">
                No se detectaron controladores en este filtro. Solo se muestran componentes 100% reales.
              </div>
            ) : (
              filteredDrivers.map((driver) => {
              const isOutdated = driver.status === 'outdated';
              const isUpdating = driver.status === 'downloading' || driver.status === 'installing';
              const isUpdated = driver.status === 'updated';
              const isExpanded = expandedItemId === driver.id;

              return (
                <LiquidGlassCard
                  key={driver.id}
                  variant={isOutdated ? 'amber' : 'default'}
                  className="p-2.5 transition-all"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <div className="flex-1 min-w-0">
                          <MarqueeText text={driver.name} className="text-xs font-bold text-white" />
                        </div>
                        <span className="text-[10px] text-cyan-300 bg-cyan-950 px-1 border border-cyan-800 shrink-0 font-mono">
                          [{driver.deviceCategory}]
                        </span>
                        {driver.whqlCertified && (
                          <span className="text-[10px] text-emerald-300 bg-emerald-950 px-1 border border-emerald-500 shrink-0 font-bold flex items-center gap-0.5">
                            <ShieldCheck className="w-3 h-3 text-emerald-400" />
                            WHQL
                          </span>
                        )}
                        {driver.severity === 'critical' && isOutdated && (
                          <span className="text-[10px] text-rose-300 font-bold bg-rose-950 px-1 border border-rose-600 shrink-0 flex items-center gap-0.5">
                            <AlertTriangle className="w-3 h-3 text-rose-400" />
                            {t('critical_badge')}
                          </span>
                        )}
                      </div>

                      <div className="text-[10px] text-slate-300 flex items-center gap-2 flex-wrap">
                        <span>{t('current_ver')} <span className="text-slate-100 font-mono">{driver.currentVersion}</span></span>
                        <span className="text-cyan-300">→</span>
                        <span>{t('new_ver')} <span className="text-yellow-300 font-bold font-mono">{driver.latestVersion}</span></span>
                        <span>· {driver.releaseDate}</span>
                        <span>· {driver.sizeMb} MB</span>
                      </div>

                      {/* Technical Details Preview */}
                      <div className="w-full min-w-0">
                        <MarqueeText text={`ID: ${driver.hardwareId}`} className="text-xs text-slate-300 font-mono" />
                      </div>
                    </div>

                    <div className="shrink-0 self-end sm:self-center flex items-center gap-1.5">
                      {/* Manual Verify Single Driver */}
                      <button
                        onClick={() => verifySingleDriver(driver.id)}
                        disabled={isUpdating}
                        className="px-2.5 py-1.5 min-h-[32px] bg-[#000055] text-cyan-200 hover:text-white border border-cyan-500 hover:bg-[#000077] text-xs font-bold cursor-pointer"
                        title="Verificar firma digital WHQL y catálogo oficial para este dispositivo"
                      >
                        Verificar
                      </button>

                      {isUpdating && (
                        <span className="text-xs text-yellow-300 font-bold flex items-center gap-1">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> {t('downloading_label')}
                        </span>
                      )}
                      {isUpdated && (
                        <span className="text-xs text-emerald-300 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> {t('up_to_date_badge')}
                        </span>
                      )}
                      {isOutdated && (
                        <button
                          onClick={() => updateSingleDriver(driver.id)}
                          className="px-3.5 py-1.5 min-h-[32px] bg-cyan-400 text-black font-extrabold text-xs hover:bg-cyan-300 active:scale-95 cursor-pointer flex items-center justify-center border border-white"
                        >
                          {t('update_single_btn')}
                        </button>
                      )}

                      <button
                        onClick={() => setExpandedItemId(isExpanded ? null : driver.id)}
                        className="px-1.5 py-1 text-slate-400 hover:text-white border border-slate-700 text-xs"
                      >
                        {isExpanded ? '▲' : '▼'}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Item View */}
                  {isExpanded && (
                    <div className="mt-2 pt-2 border-t border-cyan-900 text-xs space-y-1 bg-[#000033] p-2">
                      <div className="text-cyan-300 font-bold text-[11px]">Información Técnica y Diagnóstico de Dispositivo:</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                        <div>
                          <span className="text-slate-400">Hardware ID completo:</span>
                          <div className="text-yellow-300 font-mono select-all break-all">{driver.hardwareId}</div>
                        </div>
                        <div>
                          <span className="text-slate-400">Certificación y Seguridad:</span>
                          <div className="text-white">
                            {driver.whqlCertified ? 'Firmado por Microsoft Windows Hardware Compatibility' : 'Controlador Genérico / OEM'}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </LiquidGlassCard>
              );
            })
          )}
          </div>
        </div>
      )}

      {/* Software List */}
      {(activeSubTab === 'all' || activeSubTab === 'software') && (
        <div className="space-y-2 pt-2">
          <div className="bg-[#00aaaa] text-black px-2 py-1 text-xs font-bold flex justify-between items-center">
            <span className="flex items-center gap-1.5">
              <FileCode className="w-3.5 h-3.5 text-black" />
              <span>{t('drivers_subtab_software').toUpperCase()} DEL SISTEMA Y RUNTIMES</span>
            </span>
            <span>{outdatedSoftware.length} {t('obtained_count')} / {software.length} TOTAL</span>
          </div>

          <div className="space-y-1.5">
            {filteredSoftware.length === 0 ? (
              <div className="p-4 text-center text-xs text-yellow-300 border border-cyan-800 bg-[#000033]">
                No se detectó software instalado en este filtro. Solo se muestran paquetes reales.
              </div>
            ) : (
              filteredSoftware.map((soft) => {
              const isOutdated = soft.status === 'outdated';
              const isUpdating = soft.status === 'downloading' || soft.status === 'installing';
              const isUpdated = soft.status === 'updated';

              return (
                <LiquidGlassCard
                  key={soft.id}
                  variant={isOutdated ? 'amber' : 'default'}
                  className="p-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <div className="flex-1 min-w-0">
                          <MarqueeText text={soft.name} className="text-xs sm:text-[13px] font-bold text-white" />
                        </div>
                        <div className="max-w-[200px] min-w-0">
                          <MarqueeText text={`(${soft.publisher})`} className="text-xs text-slate-300" />
                        </div>
                        <span className="text-xs text-cyan-300 bg-cyan-950 px-1 border border-cyan-800 shrink-0 font-mono">
                          [{soft.category}]
                        </span>
                        {soft.vulnerabilitiesFixed > 0 && isOutdated && (
                          <span className="text-xs text-rose-300 bg-rose-950 px-1.5 py-0.5 border border-rose-600 shrink-0 font-bold font-orbitron">
                            {soft.vulnerabilitiesFixed} CVE Parcheados
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-300 flex items-center gap-2 flex-wrap">
                        <span>{t('current_ver')} <span className="text-slate-100 font-mono">{soft.currentVersion}</span></span>
                        <span className="text-cyan-300">→</span>
                        <span>{t('new_ver')} <span className="text-yellow-300 font-bold font-mono">{soft.latestVersion}</span></span>
                        <span>· {soft.sizeMb} MB</span>
                      </div>

                      {soft.releaseNotes && (
                        <div className="w-full min-w-0">
                          <MarqueeText text={`Notas: ${soft.releaseNotes}`} className="text-xs text-slate-300 italic" />
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 self-end sm:self-center flex items-center gap-1.5">
                      <button
                        onClick={() => verifySingleSoftware(soft.id)}
                        disabled={isUpdating}
                        className="px-2.5 py-1.5 min-h-[32px] bg-[#000055] text-cyan-200 hover:text-white border border-cyan-500 hover:bg-[#000077] text-xs font-bold cursor-pointer"
                        title="Verificar con repositorio oficial"
                      >
                        Verificar
                      </button>

                      {isUpdating && (
                        <span className="text-xs text-yellow-300 font-bold flex items-center gap-1">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> {t('downloading_label')}
                        </span>
                      )}
                      {isUpdated && (
                        <span className="text-xs text-emerald-300 font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> {t('up_to_date_badge')}
                        </span>
                      )}
                      {isOutdated && (
                        <button
                          onClick={() => updateSingleSoftware(soft.id)}
                          className="px-3.5 py-1.5 min-h-[32px] bg-cyan-400 text-black font-extrabold text-xs hover:bg-cyan-300 active:scale-95 cursor-pointer border border-white"
                        >
                          {t('update_single_btn')}
                        </button>
                      )}
                    </div>
                  </div>
                </LiquidGlassCard>
              );
            })
          )}
          </div>
        </div>
      )}
    </div>
  );
};

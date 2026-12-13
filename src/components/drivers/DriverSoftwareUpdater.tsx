import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { MarqueeText } from '../common/MarqueeText';
import { ManualDriverScanner } from './ManualDriverScanner';
import { WindowsNativeDriverTools } from './WindowsNativeDriverTools';
import { DriverFileInspector } from './DriverFileInspector';
import { 
  Download, 
  Search, 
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
    updateAllDrivers,
    verifySingleDriver,
    inventoryReady,
    t
  } = useSystem();
  const driversLoading = !inventoryReady?.drivers;
  const softwareLoading = !inventoryReady?.software;

  const [activeSubTab, setActiveSubTab] = useState<'all' | 'drivers' | 'software' | 'tools' | 'inspector'>('all');
  const [filterQuery, setFilterQuery] = useState('');
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  // Ni los dispositivos ni los paquetes traen estado de actualización: el host
  // informa la versión instalada y nada más, así que no hay conteo de "al día"
  // ni filtro por estado que mostrar.
  const filteredDrivers = drivers.filter((d) =>
    d.name.toLowerCase().includes(filterQuery.toLowerCase()) ||
    d.deviceCategory.toLowerCase().includes(filterQuery.toLowerCase()) ||
    d.hardwareId.toLowerCase().includes(filterQuery.toLowerCase())
  );

  const filteredSoftware = software.filter((s) =>
    s.name.toLowerCase().includes(filterQuery.toLowerCase()) ||
    s.publisher.toLowerCase().includes(filterQuery.toLowerCase()) ||
    s.category.toLowerCase().includes(filterQuery.toLowerCase())
  );

  return (
    <div className="space-y-2.5 font-mono">
      {/* Platform Switcher Banner (Windows PC vs GNU/Linux Desktop) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 p-2 bg-[var(--panel-sunken)] border-2 border-cyan-400">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-[var(--panel-btn-hover)] border border-cyan-300 text-cyan-300">
            <Monitor className="w-5 h-5 text-cyan-300" />
          </div>
          <div>
            <div className="text-xs font-bold text-white uppercase flex flex-wrap items-center gap-2">
              <span>{t('drvEnvDetected')}</span>
              <span className="px-1.5 py-0.2 text-[10px] font-bold border bg-cyan-950 text-cyan-300 border-cyan-400">
                {/* Until the host answers, the platform is unknown: no claim. */}
                {driverPlatform === 'windows'
                  ? 'WINDOWS DESKTOP PC'
                  : driverPlatform === 'linux'
                    ? 'GNU/LINUX DESKTOP'
                    : t('measurementUnavailable')}
              </span>
            </div>
            {driverPlatform && (
              <p className="text-[11px] text-slate-300">
                {driverPlatform === 'windows' ? t('drvPlatformDescWindows') : t('drvPlatformDescLinux')}
              </p>
            )}
          </div>
        </div>

        {/* Platform Selector Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 lg:shrink-0">
          <button
            onClick={() => setDriverPlatform('windows')}
            className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
              driverPlatform === 'windows'
                ? 'bg-cyan-400 text-black border-white shadow-[0_0_10px_rgba(6,182,212,0.6)] font-extrabold'
                : 'bg-[var(--panel-btn)] text-slate-300 border-cyan-800 hover:border-cyan-400'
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
                : 'bg-[var(--panel-btn)] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>GNU/Linux PC</span>
          </button>
        </div>
      </div>

      {/* Hero Overview */}
      <LiquidGlassCard variant="elevated" title={t('drivers_module_title')}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              {/* While the lists are read, a zero would read as "none installed". */}
              <span>
                {driversLoading
                  ? t('hostInventoryReading')
                  : t('drvHeroDriversCount').replace('{count}', String(drivers.length))}
              </span>
              {!softwareLoading && (
                <span className="text-[10px] px-1.5 py-0.5 bg-cyan-950 text-cyan-300 border border-cyan-700 font-bold">
                  {t('drvHeroSoftwareCount').replace('{count}', String(software.length))}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-300">
              {driverPlatform === 'windows'
                ? `${t('drvHeroDescWindows')}${t('hostNoUpdateNote')}`
                : driverPlatform === 'linux'
                  ? t('drvHeroDescLinux')
                  : t('measurementUnavailable')}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {/* No hay actualización que aplicar desde acá: se abre la herramienta del SO. */}
            <button
              onClick={() => updateAllDrivers()}
              className="px-3.5 py-1.5 bg-yellow-300 text-black font-extrabold text-xs flex items-center gap-1.5 border border-white hover:bg-yellow-200 cursor-pointer min-h-[34px] shadow-[0_0_8px_rgba(250,204,21,0.4)] active:scale-95"
              title={t('drvOpenWinUpdateTitle')}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('drvOpenWinUpdate')}</span>
            </button>
          </div>
        </div>
      </LiquidGlassCard>

      <CollapsibleSection
        id="drivers-catalog"
        title={t('drvCatalogTitle')}
        badge={drivers.length + software.length}
        contentClassName="space-y-2"
      >
      {/* Manual Driver & Software Scanner Hub */}
      <ManualDriverScanner />

      {/* Navigation Sub-Tabs & Filtering */}
      <div className="space-y-1.5">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-1.5">
          {/* Sub-tabs */}
          <div className="flex items-center bg-[var(--panel-bar)] border border-cyan-400 p-0.5 text-xs overflow-x-auto touch-pan-x no-scrollbar md:flex-wrap md:overflow-visible">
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
              className="w-full bg-[var(--panel-btn)] border border-cyan-400 pl-8 pr-2 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
            />
          </div>
        </div>

        {/* Severity Filter pills */}
        {(activeSubTab === 'all' || activeSubTab === 'drivers' || activeSubTab === 'software') && (
          <div className="flex items-center gap-1 text-[11px] bg-[var(--panel-btn)] p-1 border border-cyan-900">
            <Filter className="w-3 h-3 text-cyan-400 ml-1" />
            <span className="text-slate-300">
              {t('drvFilterInstalledNote').replace('{count}', String(drivers.length + software.length))}
              {t('hostNoUpdateNote')}
            </span>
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
          <div className="bg-[var(--table-head)] text-black px-2 py-1 text-xs font-bold flex justify-between items-center">
            <span className="flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-black" />
              <span>{t('hw_devices_title')}</span>
            </span>
            <span>{t('drvDriversHeaderCount').replace('{count}', String(drivers.length))}</span>
          </div>

          <div className="space-y-1.5">
            {filteredDrivers.length === 0 ? (
              <div className="p-4 text-center text-xs text-yellow-300 border border-cyan-800 bg-[var(--panel-soft)]">
                {t('drvDriversEmpty')}
              </div>
            ) : (
              filteredDrivers.map((driver) => {
              const isExpanded = expandedItemId === driver.id;

              return (
                <LiquidGlassCard
                  key={driver.id}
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
                        {driver.signature === 'whql' && (
                          <span className="text-[10px] text-emerald-300 bg-emerald-950 px-1 border border-emerald-500 shrink-0 font-bold flex items-center gap-0.5">
                            <ShieldCheck className="w-3 h-3 text-emerald-400" />
                            WHQL
                          </span>
                        )}
                      </div>

                      {/* Solo lo leído: versión y fecha instaladas; el host no
                          informa qué versión hay disponible. */}
                      <div className="text-[10px] text-slate-300 flex items-center gap-2 flex-wrap">
                        <span>{t('current_ver')} <span className="text-slate-100 font-mono">{driver.currentVersion || t('version_unknown')}</span></span>
                        <span>· {driver.releaseDate || t('measurementUnavailable')}</span>
                        <span className="text-amber-300">· {t('update_unverifiable')}</span>
                      </div>

                      {/* Technical Details Preview */}
                      <div className="w-full min-w-0">
                        <MarqueeText text={`ID: ${driver.hardwareId || t('measurementUnavailable')}`} className="text-xs text-slate-300 font-mono" />
                      </div>
                    </div>

                    <div className="shrink-0 self-end sm:self-center flex items-center gap-1.5">
                      {/* Manual Verify Single Driver */}
                      <button
                        onClick={() => verifySingleDriver(driver.id)}
                        className="px-2.5 py-1.5 min-h-[32px] bg-[var(--panel-btn)] text-cyan-200 hover:text-white border border-cyan-500 hover:bg-[var(--panel-btn-hover)] text-xs font-bold cursor-pointer"
                        title={t('drvVerifyTitle')}
                      >
                        {t('drvVerify')}
                      </button>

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
                    <div className="mt-2 pt-2 border-t border-cyan-900 text-xs space-y-1 bg-[var(--panel-soft)] p-2">
                      <div className="text-cyan-300 font-bold text-[11px]">{t('drvTechInfo')}</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px]">
                        <div>
                          <span className="text-slate-400">{t('drvHardwareIdLabel')}</span>
                          <div className="text-yellow-300 font-mono select-all break-all">{driver.hardwareId || t('measurementUnavailable')}</div>
                        </div>
                        <div>
                          <span className="text-slate-400">{t('drvSignatureLabel')}</span>
                          <div className="text-white">
                            {driver.signature === 'whql'
                              ? `WHQL · ${driver.signerName || t('drvSignatureNotVerified')}`
                              : driver.signature === 'vendor'
                                ? t('drvSignedNoWhql').replace('{signer}', driver.signerName ?? t('drvSignerUnknown'))
                                : driver.signature === 'unsigned'
                                  ? t('drvSignatureInvalid')
                                  : t('drvSignatureUnverifiable')}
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
          <div className="bg-[var(--table-head)] text-black px-2 py-1 text-xs font-bold flex justify-between items-center">
            <span className="flex items-center gap-1.5">
              <FileCode className="w-3.5 h-3.5 text-black" />
              <span>{t('drvSoftwareHeader')}</span>
            </span>
            <span>{t('drvSoftwareHeaderCount').replace('{count}', String(software.length))}</span>
          </div>

          <div className="space-y-1.5">
            {filteredSoftware.length === 0 ? (
              <div className="p-4 text-center text-xs text-yellow-300 border border-cyan-800 bg-[var(--panel-soft)]">
                {t('drvSoftwareEmpty')}
              </div>
            ) : (
              filteredSoftware.map((soft) => {
              return (
                <LiquidGlassCard key={soft.id} className="p-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <div className="flex-1 min-w-0">
                          <MarqueeText text={soft.name} className="text-xs sm:text-[13px] font-bold text-white" />
                        </div>
                        {soft.publisher?.trim() && (
                          <div className="max-w-[200px] min-w-0">
                            <MarqueeText text={soft.publisher.trim()} className="text-xs text-slate-300" />
                          </div>
                        )}
                        <span className="text-xs text-cyan-300 bg-cyan-950 px-1 border border-cyan-800 shrink-0 font-mono">
                          [{soft.category}]
                        </span>
                      </div>

                      {/* Solo lo leído: la versión y el tamaño que informa el host. Cuando
                          no los informa se dice, en vez de dejar el campo vacío. */}
                      <div className="text-xs text-slate-300 flex items-center gap-2 flex-wrap">
                        <span>{t('current_ver')} <span className="text-slate-100 font-mono">{soft.currentVersion || t('version_unknown')}</span></span>
                        <span>· {soft.sizeMb != null ? `${soft.sizeMb} MB` : t('size_unknown')}</span>
                        <span className="text-amber-300">· {t('update_unverifiable')}</span>
                      </div>
                    </div>
                  </div>
                </LiquidGlassCard>
              );
            })
          )}
          </div>
        </div>
      )}
      </CollapsibleSection>
    </div>
  );
};

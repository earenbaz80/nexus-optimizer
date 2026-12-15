import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { MarqueeText } from '../common/MarqueeText';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { 
  Trash2, 
  Search, 
  RefreshCw, 
  HardDrive
} from 'lucide-react';

export const AppUninstaller: React.FC = () => {
  const {
    installedApps,
    uninstallApp,
    batchUninstall,
    refreshInstalledApps,
    refreshRealHardwareReport,
    isInspectingHardware,
    inventoryReady,
    storeAppsPending,
    storeAppsUnreadable,
    t
  } = useSystem();
  // The list arrives on its own: waiting for every inventory kept the header
  // saying "reading" while this one was already here.
  const isInventoryLoading = !inventoryReady?.software;

  const [selectedCategory, setSelectedCategory] = useState<'all' | 'bloatware' | 'large' | 'rarely'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAppIds, setSelectedAppIds] = useState<string[]>([]);
  const [isRefreshingInventory, setIsRefreshingInventory] = useState(false);

  useEffect(() => {
    refreshRealHardwareReport();
  }, [refreshRealHardwareReport]);

  const bloatwareCount = installedApps.filter((a) => a.isBloatware).length;

  const filteredApps = installedApps.filter((app) => {
    let matchesCategory = true;
    if (selectedCategory === 'bloatware') matchesCategory = app.isBloatware;
    if (selectedCategory === 'large') matchesCategory = (app.sizeMb ?? 0) > 1000;
    if (selectedCategory === 'rarely') matchesCategory = app.frequency === 'Rarely' || app.frequency === 'Never';

    const matchesSearch =
      app.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.publisher.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesCategory && matchesSearch;
  });

  const toggleAppSelection = (id: string) => {
    setSelectedAppIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBatchUninstall = () => {
    if (selectedAppIds.length === 0) return;
    batchUninstall(selectedAppIds);
    setSelectedAppIds([]);
  };

  const handleRefreshInventory = async () => {
    setIsRefreshingInventory(true);
    try {
      await refreshInstalledApps();
    } finally {
      setIsRefreshingInventory(false);
    }
  };

  return (
    <div className="space-y-2 font-mono">
      <LiquidGlassCard variant="elevated" title={t('uninstaller_module_title')}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span>
                {/* The list arrives after the host answers: 0 is not "none". */}
                {t('total_software_mgmt')}:{" "}
                {isInventoryLoading
                  ? t('hostInventoryReading')
                  : t('uninstProgramsCount').replace('{count}', String(installedApps.length))}
              </span>
              {storeAppsPending && (
                <span className="text-xs text-cyan-300 normal-case">{t('uninstStoreAppsReading')}</span>
              )}
              {!storeAppsPending && storeAppsUnreadable && (
                <span className="text-xs text-amber-300 normal-case" role="status">
                  {t('uninstStoreAppsUnreadable')}
                </span>
              )}
              {bloatwareCount > 0 && (
                <span className="text-xs bg-amber-500 text-black font-extrabold px-2 py-0.5 border border-yellow-300">
                  {bloatwareCount} bloatware
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-300">
              {t('uninstaller_module_desc')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <button
              onClick={handleRefreshInventory}
              disabled={isRefreshingInventory}
              className="px-3 py-1.5 min-h-[36px] bg-[var(--panel-bar)] hover:bg-[var(--panel-head)] text-cyan-200 font-extrabold text-xs flex items-center gap-1.5 border border-cyan-400 cursor-pointer active:scale-95 disabled:opacity-50"
              title={t('uninstRefreshTitle')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingInventory ? 'animate-spin' : ''}`} />
              <span>{isRefreshingInventory ? t('uninstRefreshing') : t('uninstRefreshBtn')}</span>
            </button>

            <button
              onClick={() => refreshRealHardwareReport()}
              disabled={isInspectingHardware}
              className="px-3 py-1.5 min-h-[36px] bg-cyan-500 hover:bg-cyan-400 text-black font-extrabold text-xs flex items-center gap-1.5 border border-white cursor-pointer active:scale-95 disabled:opacity-50"
              title={t('uninstRescanTitle')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isInspectingHardware ? 'animate-spin' : ''}`} />
              <span>{isInspectingHardware ? t('uninstScanning') : t('uninstRescanBtn')}</span>
            </button>

            {selectedAppIds.length > 0 && (
              <button
                onClick={handleBatchUninstall}
                className="focus-ring-outside px-3 py-1.5 min-h-[36px] bg-[var(--danger-fill)] text-white font-extrabold text-xs flex items-center gap-1 border border-white hover:bg-[var(--danger-fill-hover)] cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('batch_uninstall_btn')} ({selectedAppIds.length})</span>
              </button>
            )}
          </div>
        </div>
      </LiquidGlassCard>

      <CollapsibleSection
        id="uninstaller-apps"
        title={t('uninstInstalledPrograms')}
        badge={isInventoryLoading ? t('hostInventoryReading') : filteredApps.length}
        contentClassName="space-y-2"
      >
      {/* Filter toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1.5">
        <div className="flex items-center bg-[var(--panel-bar)] border border-cyan-400 p-0.5 text-xs overflow-x-auto touch-pan-x no-scrollbar md:flex-wrap md:overflow-visible">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-2.5 py-1 min-h-[34px] font-bold cursor-pointer whitespace-nowrap ${
              selectedCategory === 'all' ? 'bg-cyan-400 text-black' : 'text-slate-300 hover:text-white'
            }`}
          >
            {t('all_tab')} ({isInventoryLoading ? '…' : installedApps.length})
          </button>
          <button
            onClick={() => setSelectedCategory('bloatware')}
            className={`px-2.5 py-1 min-h-[34px] font-bold cursor-pointer whitespace-nowrap ${
              selectedCategory === 'bloatware' ? 'bg-cyan-400 text-black' : 'text-slate-300 hover:text-white'
            }`}
          >
            {t('bloatware_tab')} ({isInventoryLoading ? '…' : bloatwareCount})
          </button>
          <button
            onClick={() => setSelectedCategory('large')}
            className={`px-3 py-2 min-h-[40px] font-bold cursor-pointer whitespace-nowrap ${
              selectedCategory === 'large' ? 'bg-cyan-400 text-black' : 'text-slate-300 hover:text-white'
            }`}
          >
            {t('large_tab')}
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-cyan-300 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder={t('search_apps_placeholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[var(--panel-btn)] border border-cyan-400 pl-8 pr-2 py-1 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
          />
        </div>
      </div>

      {/* List */}
      <div className="space-y-1.5">
        {filteredApps.map((app) => {
          const isSelected = selectedAppIds.includes(app.id);
          const isUninstalling = app.uninstallStatus === 'uninstalling' || app.uninstallStatus === 'scanning_residuals';

          return (
            <LiquidGlassCard
              key={app.id}
              variant={app.isBloatware ? 'amber' : 'default'}
              className="p-2.5"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleAppSelection(app.id)}
                    disabled={isUninstalling}
                    className="mt-0.5 accent-cyan-400 cursor-pointer"
                  />

                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <div className="flex-1 min-w-0">
                        <MarqueeText text={app.name} className="text-xs sm:text-[13px] font-bold text-white" />
                      </div>
                      {app.publisher?.trim() && (
                        <div className="max-w-[200px] min-w-0">
                          <MarqueeText text={app.publisher.trim()} className="text-xs text-slate-300" />
                        </div>
                      )}

                      {app.isBloatware && (
                        <span className="text-xs bg-rose-950 text-rose-300 px-1.5 py-0.5 border border-rose-500 font-bold shrink-0 font-orbitron">
                          {t('bloatware_tab')}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-300 flex items-center gap-2 flex-wrap">
                      <span>{app.version?.trim() ? app.version : t('uninstVersionUnknown')}</span>
                      {app.sizeMb != null && <span>· {app.sizeMb} MB</span>}
                      <span>· {app.installDate}</span>
                      {app.frequency && (
                        <span className="text-cyan-300 font-semibold">· {app.frequency}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 self-end md:self-center">
                  {isUninstalling ? (
                    <span className="text-xs text-yellow-300 font-bold flex items-center gap-1">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" /> {t('purging')}
                    </span>
                  ) : (
                    <button
                      onClick={() => uninstallApp(app.id)}
                      className="focus-ring-outside px-3.5 py-2 min-h-[40px] bg-[var(--danger-fill)] text-white font-extrabold text-xs hover:bg-[var(--danger-fill-hover)] cursor-pointer active:scale-95 flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('uninstall_btn')}</span>
                    </button>
                  )}
                </div>
              </div>
            </LiquidGlassCard>
          );
        })}
      </div>
      </CollapsibleSection>
    </div>
  );
};

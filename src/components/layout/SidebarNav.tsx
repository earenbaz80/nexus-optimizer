import React from 'react';
import { useSystem } from '../../context/SystemContext';
import { NavigationTab } from '../../types/system';
import { DosProgressBar } from '../common/DosProgressBar';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { 
  Folder, 
  PanelLeftClose, 
  PanelLeftOpen, 
  LayoutDashboard, 
  Cpu, 
  Database, 
  Activity, 
  Rocket, 
  Trash2, 
  Wrench, 
  Settings, 
  Sparkles,
  Download,
  RefreshCw, 
  Flame,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

export const SidebarNav: React.FC = () => {
  const { 
    activeTab, 
    setActiveTab, 
    drivers, 
    software,
    registryItems, 
    startupItems,
    installedApps,
    healthScore,
    hostInfo,
    realReport,
    startSystemScan,
    scanState,
    boostProfile,
    setBoostProfile,
    isSidebarCollapsed,
    toggleSidebarCollapse,
    t
  } = useSystem();

  const outdatedDriversCount = drivers.filter((d) => d.status === 'outdated').length;
  const outdatedSoftCount = software.filter((s) => s.status === 'outdated').length;
  const totalOutdated = outdatedDriversCount + outdatedSoftCount;
  const unfixedRegistry = registryItems.filter((r) => !r.isFixed).length;
  const highImpactStartup = startupItems.filter((s) => s.impact === 'High' && s.enabled && !s.isDelayed).length;
  const bloatwareCount = installedApps.filter((a) => a.isBloatware).length;

  const isWindows = hostInfo?.platform === 'win32' || realReport?.software.osName.includes('Windows');

  const navItems = [
    { id: 'dashboard', labelKey: 'navDashboard', hotkey: 'F1', icon: LayoutDashboard },
    { id: 'drivers', labelKey: 'navDrivers', hotkey: 'F2', icon: Cpu, count: totalOutdated > 0 ? totalOutdated : undefined, countColor: 'bg-yellow-400 text-black' },
    { id: 'registry', labelKey: 'navRegistry', hotkey: 'F3', icon: Database, count: unfixedRegistry > 0 ? unfixedRegistry : undefined, countColor: 'bg-cyan-400 text-black' },
    { id: 'monitor', labelKey: 'navMonitor', hotkey: 'F4', icon: Activity },
    { id: 'startup', labelKey: 'navStartup', hotkey: 'F5', icon: Rocket, count: highImpactStartup > 0 ? highImpactStartup : undefined, countColor: 'bg-rose-500 text-white' },
    { id: 'uninstaller', labelKey: 'navUninstaller', hotkey: 'F6', icon: Trash2, count: bloatwareCount > 0 ? bloatwareCount : undefined, countColor: 'bg-yellow-400 text-black' },
    { id: 'toolkit', labelKey: 'navToolkit', hotkey: 'F7', icon: Wrench },
    { id: 'tweaks', labelKey: 'navTweaks', hotkey: 'F9', icon: Sparkles },
    { id: 'wintools', labelKey: 'navWinTools', hotkey: 'F10', icon: Wrench },
    { id: 'appinstaller', labelKey: 'navAppInstaller', hotkey: '', icon: Download },
    { id: 'presets', labelKey: 'navPresets', hotkey: '', icon: Sparkles },
    { id: 'services', labelKey: 'navServices', hotkey: '', icon: Settings },
    { id: 'winupdate', labelKey: 'navWinUpdate', hotkey: '', icon: RefreshCw },
    { id: 'settings', labelKey: 'navSettings', hotkey: 'F8', icon: Settings },
    { 
      id: 'scan', 
      labelKey: 'fn9', 
      hotkey: 'F9',
      icon: Sparkles,
      action: () => {
        setActiveTab('dashboard');
        if (scanState === 'idle') startSystemScan();
      }
    },
    { 
      id: 'turbo', 
      labelKey: 'fn10', 
      hotkey: 'F10',
      icon: Flame,
      action: () => setBoostProfile(boostProfile === 'gaming' ? 'balanced' : 'gaming')
    }
  ];

  const getLabel = (item: typeof navItems[0]) => {
    if (item.id === 'scan') {
      return `9. ${t('fn9')}`;
    }
    if (item.id === 'turbo') {
      return `10. ${t('fn10')} (${boostProfile === 'gaming' ? 'GAME' : 'STD'})`;
    }
    return t(item.labelKey);
  };

  return (
    <aside 
      className={`shrink-0 flex flex-col p-1.5 bg-[#000066] border-2 border-cyan-400 h-full select-none font-mono shadow-[0_0_15px_rgba(0,0,0,0.6)] transition-all duration-300 ease-in-out overflow-y-auto overflow-x-visible no-scrollbar ${
        isSidebarCollapsed ? 'w-14 sm:w-16' : 'w-56 sm:w-60'
      }`}
    >
      <div className="flex flex-col justify-between min-h-full space-y-2">
        {/* Directory / Panel Header & Collapse Toggle */}
        <div className="space-y-1.5">
          <div className="bg-[#00aaaa] text-black px-2 py-1 font-bold text-xs flex items-center justify-between border-b border-black">
            {!isSidebarCollapsed ? (
              <>
                <span className="font-extrabold text-[12px] truncate">{isWindows ? 'C:\\SYS\\*' : '/sys/*'}</span>
                <button
                  onClick={toggleSidebarCollapse}
                  className="hover:bg-black hover:text-cyan-300 p-0.5 border border-black cursor-pointer header-btn-lift flex items-center justify-center shrink-0 ml-1"
                  title={t('title_collapse_sidebar')}
                  aria-label="Plegar panel lateral"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                onClick={toggleSidebarCollapse}
                className="w-full flex items-center justify-center hover:bg-black hover:text-cyan-300 p-0.5 border border-black cursor-pointer header-btn-lift"
                title={t('title_expand_sidebar')}
                aria-label="Desplegar panel lateral"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Navigation Items List */}
          <div className="space-y-1">
            {navItems.map((item) => {
              const isActive = activeTab === item.id || (item.id === 'scan' && activeTab === 'dashboard' && scanState !== 'idle');
              const IconComponent = item.icon;

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.action) {
                      item.action();
                    } else {
                      setActiveTab(item.id as NavigationTab);
                    }
                  }}
                  title={`${getLabel(item)} [${item.hotkey}]`}
                  aria-label={getLabel(item)}
                  className={`w-full flex items-center cursor-pointer border ${
                    isSidebarCollapsed 
                      ? 'sidebar-collapsed-btn-lift justify-center p-2' 
                      : 'sidebar-btn-lift justify-between px-2.5 py-1.5 text-xs sm:text-[13px]'
                  } ${
                    isActive
                      ? 'bg-cyan-400 text-black font-extrabold border-white shadow-[0_0_12px_rgba(0,255,255,0.6)]'
                      : 'bg-[#000080] text-slate-100 hover:bg-cyan-950 hover:text-cyan-300 border-cyan-600/50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <IconComponent className={`w-4 h-4 shrink-0 ${isActive ? 'text-black' : 'text-cyan-300'}`} />
                    {!isSidebarCollapsed && (
                      <span className="truncate font-semibold tracking-wide text-left">{getLabel(item)}</span>
                    )}
                  </div>

                  {!isSidebarCollapsed && (
                    <div className="flex items-center gap-1.5 shrink-0 ml-1">
                      {item.count !== undefined && (
                        <span className={`text-[11px] font-bold px-1.5 py-0.2 ${item.countColor}`}>
                          {item.count}
                        </span>
                      )}
                      <span className={`text-[11px] font-bold font-orbitron ${isActive ? 'text-black' : 'text-yellow-300'}`}>
                        {item.hotkey}
                      </span>
                    </div>
                  )}

                  {isSidebarCollapsed && item.count !== undefined && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-yellow-400 border border-black animate-pulse" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Desktop PWA App Shortcut */}
          {!isSidebarCollapsed && (
            <div className="sidebar-btn-lift my-1.5 w-full">
              <PWAInstallButton variant="sidebar" />
            </div>
          )}
        </div>

        {/* Desktop Health Score Box */}
        {!isSidebarCollapsed ? (
          <div className="border-2 border-cyan-400 bg-[#000080] p-2 space-y-1.5 sidebar-btn-lift cursor-pointer" onClick={() => setActiveTab('dashboard')}>
            <div className="text-[12px] font-bold text-yellow-300 flex items-center justify-between border-b border-cyan-500/30 pb-0.5 font-chakra">
              <span>{t('healthLevel')}</span>
              <span className="text-cyan-300 font-extrabold font-orbitron tracking-wider text-xs">{healthScore}%</span>
            </div>

            <DosProgressBar
              value={healthScore}
              totalBlocks={14}
              color={healthScore > 80 ? 'emerald' : 'yellow'}
              showPercentage={false}
              size="sm"
            />

            <div className="text-[11px] text-slate-300 flex justify-between">
              <span>{t('pc_status_label')}</span>
              <span className={healthScore > 80 ? 'text-emerald-300 font-bold crt-glow-emerald' : 'text-yellow-300 font-bold crt-glow-yellow'}>
                {healthScore > 80 ? t('state_optimal') : t('state_review')}
              </span>
            </div>

            <div className="text-[10px] text-cyan-200 border-t border-cyan-700/50 pt-1 flex items-center justify-between">
              <span>{t('env_label')}</span>
              <strong className="text-white">{isWindows ? 'Windows PC' : 'Linux PC'}</strong>
            </div>
          </div>
        ) : (
          <div 
            className="border-2 border-cyan-400 bg-[#000080] p-1 flex flex-col items-center justify-center cursor-pointer hover:bg-cyan-950 transition-colors sidebar-collapsed-btn-lift"
            onClick={() => setActiveTab('dashboard')}
            title={`${t('healthLevel')}: ${healthScore}%`}
          >
            <span className="text-[9px] text-yellow-300 font-bold font-chakra">{t('health_badge_label')}</span>
            <span className="text-xs font-black text-cyan-300 font-orbitron">{healthScore}%</span>
          </div>
        )}
      </div>
    </aside>
  );
};

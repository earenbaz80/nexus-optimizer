import React, { useEffect, useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { NavigationTab } from '../../types/system';
import { DosProgressBar } from '../common/DosProgressBar';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { formatHealthCoverage, readHealthScore } from '../../shared/healthReading';
import { formatMeasurement, isAvailable } from '../../shared/measurement';
import {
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
  ChevronDown
} from 'lucide-react';

const GROUP_STORAGE_KEY = 'nexus_ui_nav_groups';

type NavEntry = {
  id: string;
  labelKey: string;
  hotkey: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
  countColor?: string;
  action?: () => void;
};

const DEFAULT_OPEN_GROUPS: Record<string, boolean> = {
  maintenance: true,
  system: true,
  tools: true
};

function readOpenGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(GROUP_STORAGE_KEY);
    if (!raw) return DEFAULT_OPEN_GROUPS;
    const stored = JSON.parse(raw) as Record<string, boolean>;
    return { ...DEFAULT_OPEN_GROUPS, ...stored };
  } catch {
    return DEFAULT_OPEN_GROUPS;
  }
}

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

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(readOpenGroups);

  // Un controlador no trae estado de actualización: el badge cuenta solo software.
  const totalOutdated = software.filter((s) => s.status === 'outdated').length;
  const unfixedRegistry = registryItems.filter((r) => !r.isFixed).length;
  const highImpactStartup = startupItems.filter((s) => s.impact === 'High' && s.enabled && !s.isDelayed).length;
  const bloatwareCount = installedApps.filter((a) => a.isBloatware).length;

  // Same provenance rule as the header, the dashboard and the exported report:
  // a score without host readings is not a measurement.
  const healthReading = readHealthScore({
    hostInfo,
    healthScore,
    healthSampleCount: registryItems.length + startupItems.length
  });

  const isWindows = hostInfo?.platform === 'win32' || realReport?.software.osName.includes('Windows');

  const navEntries: NavEntry[] = [
    { id: 'dashboard', labelKey: 'navDashboard', hotkey: 'F1', icon: LayoutDashboard },
    { id: 'drivers', labelKey: 'navDrivers', hotkey: 'F2', icon: Cpu, count: totalOutdated > 0 ? totalOutdated : undefined, countColor: 'bg-yellow-400 text-black' },
    { id: 'registry', labelKey: 'navRegistry', hotkey: 'F3', icon: Database, count: unfixedRegistry > 0 ? unfixedRegistry : undefined, countColor: 'bg-cyan-400 text-black' },
    { id: 'monitor', labelKey: 'navMonitor', hotkey: 'F4', icon: Activity },
    { id: 'startup', labelKey: 'navStartup', hotkey: 'F5', icon: Rocket, count: highImpactStartup > 0 ? highImpactStartup : undefined, countColor: 'bg-rose-500 text-white' },
    { id: 'uninstaller', labelKey: 'navUninstaller', hotkey: 'F6', icon: Trash2, count: bloatwareCount > 0 ? bloatwareCount : undefined, countColor: 'bg-yellow-400 text-black' },
    { id: 'toolkit', labelKey: 'navToolkit', hotkey: 'F7', icon: Wrench },
    { id: 'tweaks', labelKey: 'navTweaks', hotkey: '', icon: Sparkles },
    { id: 'wintools', labelKey: 'navWinTools', hotkey: '', icon: Wrench },
    { id: 'appinstaller', labelKey: 'navAppInstaller', hotkey: '', icon: Download },
    { id: 'presets', labelKey: 'navPresets', hotkey: '', icon: Sparkles },
    { id: 'services', labelKey: 'navServices', hotkey: '', icon: Settings },
    { id: 'winupdate', labelKey: 'navWinUpdate', hotkey: '', icon: RefreshCw },
    { id: 'settings', labelKey: 'navSettings', hotkey: 'F8', icon: Settings }
  ];

  const navGroups = [
    { id: 'maintenance', labelKey: 'navGroupMaintenance', itemIds: ['dashboard', 'registry', 'startup', 'uninstaller'] },
    { id: 'system', labelKey: 'navGroupSystem', itemIds: ['drivers', 'monitor', 'services', 'winupdate', 'settings'] },
    { id: 'tools', labelKey: 'navGroupTools', itemIds: ['toolkit', 'tweaks', 'wintools', 'appinstaller', 'presets'] }
  ];

  const quickActions: NavEntry[] = [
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

  // Keep the group that holds the current tab open when the user navigates with hotkeys.
  useEffect(() => {
    const activeGroup = navGroups.find((group) => group.itemIds.includes(activeTab));
    if (!activeGroup) return;
    setOpenGroups((prev) => (prev[activeGroup.id] ? prev : { ...prev, [activeGroup.id]: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  useEffect(() => {
    try {
      localStorage.setItem(GROUP_STORAGE_KEY, JSON.stringify(openGroups));
    } catch {
      // Storage unavailable: groups still toggle for this session.
    }
  }, [openGroups]);

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const getLabel = (item: NavEntry) => {
    if (item.id === 'scan') {
      return `9. ${t('fn9')}`;
    }
    if (item.id === 'turbo') {
      return `10. ${t('fn10')} (${boostProfile === 'gaming' ? 'GAME' : 'STD'})`;
    }
    return t(item.labelKey);
  };

  const renderNavItem = (item: NavEntry) => {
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
        title={item.hotkey ? `${getLabel(item)} [${item.hotkey}]` : getLabel(item)}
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
            {item.hotkey && (
              <span className={`text-[11px] font-bold font-orbitron ${isActive ? 'text-black' : 'text-yellow-300'}`}>
                {item.hotkey}
              </span>
            )}
          </div>
        )}

        {isSidebarCollapsed && item.count !== undefined && (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-yellow-400 border border-black animate-pulse" />
        )}
      </button>
    );
  };

  const entriesById = new Map(navEntries.map((entry) => [entry.id, entry]));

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

          {/* Navigation Items: collapsible groups, or a flat icon list when the panel is collapsed */}
          <div className="space-y-1">
            {isSidebarCollapsed
              ? navEntries.map(renderNavItem)
              : navGroups.map((group) => {
                  const isOpen = openGroups[group.id] !== false;
                  const groupEntries = group.itemIds
                    .map((itemId) => entriesById.get(itemId))
                    .filter((entry): entry is NavEntry => Boolean(entry));

                  return (
                    <div key={group.id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        aria-expanded={isOpen}
                        aria-controls={`nav-group-${group.id}`}
                        className="w-full flex items-center justify-between gap-1 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-yellow-300 bg-[#000040] border border-cyan-700/60 hover:border-cyan-400 hover:text-white cursor-pointer"
                        title={isOpen ? `Plegar ${t(group.labelKey)}` : `Desplegar ${t(group.labelKey)}`}
                      >
                        <span className="truncate">{t(group.labelKey)}</span>
                        <ChevronDown
                          className={`w-3 h-3 shrink-0 transition-transform duration-150 ${isOpen ? '' : '-rotate-90'}`}
                        />
                      </button>
                      {isOpen && (
                        <div id={`nav-group-${group.id}`} className="space-y-1">
                          {groupEntries.map(renderNavItem)}
                        </div>
                      )}
                    </div>
                  );
                })}

            {/* Quick actions (F9 scan / F10 turbo) stay outside the groups */}
            {quickActions.map(renderNavItem)}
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
              <span className="text-cyan-300 font-extrabold font-orbitron tracking-wider text-xs">
                {formatMeasurement(healthReading, (health) => `${health.score}%`, t('measurementUnavailable'))}
              </span>
            </div>

            <DosProgressBar
              value={isAvailable(healthReading) ? healthReading.value.score : 0}
              totalBlocks={14}
              color={isAvailable(healthReading) && healthReading.value.score > 80 ? 'emerald' : 'yellow'}
              showPercentage={false}
              size="sm"
            />

            <div className="text-[11px] text-slate-300 flex justify-between">
              <span>{t('pc_status_label')}</span>
              <span className={isAvailable(healthReading) && healthReading.value.score > 80 ? 'text-emerald-300 font-bold crt-glow-emerald' : 'text-yellow-300 font-bold crt-glow-yellow'}>
                {formatMeasurement(
                  healthReading,
                  (health) => (health.score > 80 ? t('state_optimal') : t('state_review')),
                  t('measurementUnavailable')
                )}
              </span>
            </div>

            <div className="text-[10px] text-cyan-200 border-t border-cyan-700/50 pt-1 flex items-center justify-between">
              <span>{t('health_badge_label')}</span>
              <strong className="text-white">
                {formatMeasurement(
                  healthReading,
                  (health) => formatHealthCoverage(health.sampleCount, {
                    one: t('healthCoverageOne'),
                    many: t('healthCoverageMany')
                  }),
                  t('healthNoCoverage')
                )}
              </strong>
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
            title={`${t('healthLevel')}: ${formatMeasurement(healthReading, (health) => `${health.score}%`, t('measurementUnavailable'))} · ${formatMeasurement(
              healthReading,
              (health) => formatHealthCoverage(health.sampleCount, {
                one: t('healthCoverageOne'),
                many: t('healthCoverageMany')
              }),
              t('healthNoCoverage')
            )}`}
          >
            <span className="text-[9px] text-yellow-300 font-bold font-chakra">{t('health_badge_label')}</span>
            <span className="text-xs font-black text-cyan-300 font-orbitron">
              {formatMeasurement(healthReading, (health) => `${health.score}%`, '—')}
            </span>
          </div>
        )}
      </div>
    </aside>
  );
};

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { uninstallHostIds, verifyUninstallOutcome } from '../shared/uninstallOutcome.js';
import { overloadAlertParts } from '../shared/overloadAlert';
import { 
  NavigationTab, 
  BoostProfile, 
  ScanCategory, 
  DriverItem, 
  SoftwareItem, 
  RegistryItem, 
  ProcessItem, 
  StartupItem, 
  InstalledAppItem, 
  RestorePoint, 
  AuditLog, 
  TelemetryData
} from '../types/system';
import { soundEffects } from '../utils/audioBeep';
import { Language, SUPPORTED_LANGUAGES, TRANSLATIONS } from '../i18n/translations';
import { getFullSystemReport, FullSystemReport } from '../utils/hardwareDetector';
import {
  carryAudioReading,
  probeAudioOutput,
  withAudioReading,
  type AudioOutputReading
} from '../shared/audioReading';
import { isAvailable, type Measurement } from '../shared/measurement';
import {
  auditRealClientStorage,
  executeRealPurge,
  fetchRealHostInfo,
  fetchRealHostProcesses,
  fetchRealHostDrivers,
  fetchRealHostSoftware,
  fetchRealHostDisks,
  measureRealPing,
  executeRealUninstallApp,
  executeRealFixRegistry,
  executeRealToggleStartup,
  executeRealSystemClean,
  executeRealKillProcess,
  executeRealFlushDns,
  executeRealOptimizeTcp,
  executeRealHardwareDriverScan,
  executeRealHostMemoryPurge,
  partitionByResult,
  readHostRegisteredApps,
  readHostStoreApps,
  mergeHostApps,
  fetchPrivileges,
  apiFetch,
  ActionResult,
  RealHostInfo,
  RealHostProcess
} from '../utils/realSystemEngine';
import { useHostInspection, HostInspection, HostPhase } from '../hooks/useHostInspection';
import {
  buildScanCategories,
  scanCategoryTexts,
  summarizeScan,
  summarizeOptimization,
  summaryTexts,
  optimizationCleanTargets,
  type ScanReadings
} from '../shared/smartCare';
import { summarizeRamPurge } from '../shared/ramPurge';
import { computeHealthScore } from '../shared/healthReading';
import { describeActions, incompleteRunMessage } from '../shared/actions';
import { buildAuditTexts, rebuildAuditTexts, type AuditTextRecord } from '../shared/auditLog';
import { hostText, type HostMessage } from '../shared/hostMessages';

/** Keeps a host message rebuildable when it came with a key. */
function hostMessageRef(
  message?: string,
  key?: string,
  params?: Record<string, string | number>
): HostMessage | undefined {
  if (key) return { key, params };
  return message ? { text: message } : undefined;
}
import {
  TELEMETRY_POLL_MS,
  appendHistoryValue,
  appendTelemetryPoint,
  isTelemetryVisible
} from '../shared/telemetry';

/**
 * One performance profile and the real Windows power scheme it drives.
 * `available` is false when this host has no matching scheme, and then
 * selecting the profile changes nothing.
 */
export interface PowerProfileInfo {
  id: BoostProfile;
  available: boolean;
  plan: { guid: string; name: string } | null;
  expected: string;
}

/** The last run survives a reload, so the panel keeps its real time. */
const LAST_OPTIMIZATION_KEY = 'nexus_last_optimization_at';

interface SystemContextType {
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  boostProfile: BoostProfile;
  setBoostProfile: (profile: BoostProfile) => void;
  powerProfiles: PowerProfileInfo[];
  /** Name of the scheme Windows reports as active, or null if unreadable. */
  activePowerPlan: string | null;
  telemetry: TelemetryData;
  healthScore: number;
  /** When the last run happened, or null before the first one. */
  lastOptimizationDate: string | null;
  totalPurgeFreedMb: number;
  totalCleanFreedMb: number;
  totalIssuesRepaired: number;

  // Real Hardware Inspection & Environment Validation
  realReport: FullSystemReport | null;
  hostInfo: RealHostInfo | null;
  /** null until the check answers; false means actions will ask for elevation. */
  isAdmin: boolean | null;
  refreshRealHardwareReport: () => Promise<void>;
  isInspectingHardware: boolean;
  /**
   * True while the inventories (drivers, software, apps, services) are still
   * being read: an empty list then means "not read yet", not "none".
   */
  isInventoryLoading: boolean;
  /** Which inventory already arrived; each screen reads its own entry. */
  inventoryReady: {
    processes: boolean;
    drivers: boolean;
    software: boolean;
    /** false while the Store packages are still on their way. */
    storeApps: boolean;
    services: boolean;
    configs: boolean;
  };
  /** True while the program list is on screen but the Store apps are not. */
  storeAppsPending: boolean;
  /** True when Windows refused or failed the Store package read. */
  storeAppsUnreadable: boolean;
  /** Re-reads only the running process list, without the full hardware report. */
  refreshProcesses: (showFeedback?: boolean) => Promise<void>;
  isRefreshingProcesses: boolean;
  /**
   * Explicit user action: opens an AudioContext, reads frequency and latency,
   * closes it and stores the result in the report. Nothing does this at startup.
   */
  probeAudio: () => Promise<Measurement<AudioOutputReading>>;
  isProbingAudio: boolean;
  isSupportedOS: boolean;
  isRealHardwareDetected: boolean;
  isDesktopEnvironment: boolean;
  hasCheckedSystem: boolean;
  /** Phase of the host read: idle, loading, ready or error. */
  hostPhase: HostPhase;
  /** Reason of the failed host read, or null. */
  hostError: string | null;
  
  // CRT Color Theme Switcher
  crtTheme: 'commander' | 'green' | 'amber' | 'cyber';
  setCrtTheme: (theme: 'commander' | 'green' | 'amber' | 'cyber') => void;

  // i18n Language Multi-language
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;

  // Sound Beep Setting
  soundBeepEnabled: boolean;
  setSoundBeepEnabled: (enabled: boolean) => void;
  exportConfig: () => void;
  importConfig: (file: File) => Promise<void>;
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  
  // Quick / Smart Scan
  scanState: 'idle' | 'scanning' | 'scanned' | 'fixing' | 'completed';
  scanProgress: number;
  currentScanningCategory: string;
  scanCategories: ScanCategory[];
  /** Probes that failed in the last scan; empty when all answered. */
  scanFailedProbes: string[];
  /** Steps the last cleanup failed, with the count that completed. */
  optimizationOutcome: { applied: number; failed: string[]; purgeFreedMb: number | null; cleanFreedMb: number | null } | null;
  toggleScanCategory: (id: string) => void;
  startSystemScan: () => void;
  executeOptimization: () => void;
  resetScan: () => void;
  
  // Real Drivers & Software Management (Windows & Linux Only)
  drivers: DriverItem[];
  software: SoftwareItem[];
  /** null until the host reports its platform: a guess is not a reading. */
  driverPlatform: 'windows' | 'linux' | null;
  setDriverPlatform: (platform: 'windows' | 'linux') => void;
  isScanningDrivers: boolean;
  driverScanProgress: number;
  driverScanCurrentDevice: string;
  driverScanResults: {
    /** Rows read from the host: devices plus software packages. */
    scannedCount: number;
    /** Devices read. Their update state is not verifiable from here. */
    driverCount: number;
    /** Devices whose catalog signature is a valid WHQL one. */
    whqlCount: number;
    /** Software packages read from the host. Their update state is not read either. */
    softwareCount: number;
    lastScanTime: string;
  } | null;
  startManualDriverScan: () => Promise<void>;
  cancelDriverScan: () => void;
  verifySingleDriver: (id: string) => Promise<void>;
  verifySingleSoftware: (id: string) => Promise<void>;
  updateSingleDriver: (id: string) => void;
  updateAllDrivers: () => void;
  updateSingleSoftware: (id: string) => void;
  updateAllSoftware: () => void;
  
  // Real Registry & System Configuration
  registryItems: RegistryItem[];
  toggleRegistryItem: (id: string) => void;
  toggleAllRegistryItems: (selected: boolean) => void;
  fixSelectedRegistryItems: () => void;
  openSystemRestore: () => Promise<void>;
  // isDefraggingRegistry removed: defragRegistry was fake
  
  // Real Processes & Monitor
  processes: ProcessItem[];
  killProcess: (pid: number) => void;
  purgeRamNow: () => void;
  isPurgingRam: boolean;
  
  // Real Startup Daemons & Services
  startupItems: StartupItem[];
  toggleStartupItem: (id: string) => void;
  
  // Real Installed Software & Uninstaller
  installedApps: InstalledAppItem[];
  uninstallApp: (id: string) => void;
  batchUninstall: (ids: string[]) => void;
  /** Re-reads the host inventory only, as an explicit retry. Resolves true when it could read it. */
  refreshInstalledApps: () => Promise<boolean>;
  
  // Restore points & logs
  // restorePoints/createRestorePoint/rollbackRestorePoint/deleteRestorePoint removed:
  // no fake restore points; use openSystemRestore (rstrui.exe) for real ones
  auditLogs: AuditLog[];
  
  // Toolkit quick actions
  flushDnsCache: () => void;
  optimizeTcpStack: () => void;
  toolkitStatusMessage: string | null;
  
  // UI Notifications
  toastMessage: string | null;
  showToast: (msg: string, bringToFront?: boolean) => void;

  // Sidebar Collapsible state
  isSidebarCollapsed: boolean;
  toggleSidebarCollapse: () => void;

  // Telemetry Overload Alerts & Desktop Notifications
  telemetryAlertsEnabled: boolean;
  setTelemetryAlertsEnabled: (enabled: boolean) => void;
  telemetryAlertThreshold: number;
  setTelemetryAlertThreshold: (threshold: number) => void;
  desktopNotifPermission: NotificationPermission;
  requestDesktopNotificationPermission: () => Promise<NotificationPermission>;
}

/**
 * Host process rows -> UI rows. One mapping for the full inspection and the
 * dedicated process refresh, so both lists always mean the same thing.
 */
const toProcessItems = (hostProcesses: RealHostProcess[] | null | undefined): ProcessItem[] =>
  (hostProcesses ?? []).map((hp) => ({
    pid: hp.pid,
    name: hp.name,
    cpuPercentage: hp.cpuPercentage,
    memoryMb: hp.memoryMb,
    // Host-measured IO and priority; no per-process network counter exists.
    diskMbps: typeof hp.diskMbps === 'number' ? hp.diskMbps : null,
    networkKbps: typeof hp.networkKbps === 'number' ? hp.networkKbps : null,
    priority: hp.priority ?? null,
    isSystem: hp.isSystem === true,
    category: hp.category ?? 'App',
    threads: typeof hp.threads === 'number' ? hp.threads : null
  }));

/**
 * Host software rows -> UI rows. The host reports the installed package, its
 * size and its kind; it never reports an available version, an update state or
 * a severity, so none of those is invented here.
 */
const toSoftwareItems = (
  rows: any[] | null | undefined,
  fallbackCategory: string
): SoftwareItem[] =>
  (rows ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    publisher: s.publisher || '',
    category: s.category || fallbackCategory,
    currentVersion: s.currentVersion || s.version || '',
    sizeMb: typeof s.sizeMb === 'number' ? s.sizeMb : null
  }));

/**
 * Host registry rows -> UI rows. An entry without a key is dropped: the fix
 * command deletes one value of that exact key, and substituting another key
 * would touch a path nobody reported.
 */
const toRegistryItems = (rows: any[] | null | undefined): RegistryItem[] => {
  const items: RegistryItem[] = [];
  for (const row of rows ?? []) {
    const keyPath = typeof row?.key === 'string' ? row.key.trim() : '';
    if (!keyPath) continue;
    const grade = typeof row.severity === 'string' ? row.severity.trim().toLowerCase() : '';
    items.push({
      id: row.id,
      category: typeof row.category === 'string' ? row.category : '',
      keyPath,
      valueName: typeof row.valueName === 'string' ? row.valueName : '',
      issueDescription: typeof row.description === 'string' ? row.description : '',
      severity: grade === 'high' || grade === 'medium' || grade === 'low' ? grade : null,
      selected: row.selected !== false,
      isFixed: false
    });
  }
  return items;
};

const SystemContext = createContext<SystemContextType | undefined>(undefined);

/** Temperature in °C from a host field, or null when it is not a valid reading. */
function readTemperature(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export const SystemProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTabState, setActiveTabState] = useState<NavigationTab>('dashboard');
  const [boostProfile, setBoostProfileState] = useState<BoostProfile>('balanced');
  const [powerProfiles, setPowerProfiles] = useState<PowerProfileInfo[]>([]);
  const [activePowerPlan, setActivePowerPlan] = useState<string | null>(null);
  
  // Language Multi-language with localStorage persistence
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('nexus_lang') || localStorage.getItem('aerocore_lang');
      if (saved && SUPPORTED_LANGUAGES.includes(saved as Language)) {
        return saved as Language;
      }
    } catch {
      // ignore
    }
    return 'en';
  });

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('nexus_lang', lang);
    } catch {
      // ignore
    }
    soundEffects.toggleBeep();
  }, []);

  const t = useCallback((key: string): string => {
    return TRANSLATIONS[language]?.[key] || TRANSLATIONS['en']?.[key] || key;
  }, [language]);

  useEffect(() => {
    try {
      document.documentElement.lang = language;
    } catch {
      // ignore
    }
  }, [language]);

  // The native menu lives in the main process; send its labels in this language.
  useEffect(() => {
    const electronAPI = window.electronAPI;
    if (!electronAPI || typeof electronAPI.setMenuLabels !== 'function') return;
    try {
      electronAPI.setMenuLabels({
        system: t('menuSystem'),
        restart: t('menuRestart'),
        fullscreen: t('menuFullscreen'),
        quit: t('menuQuit'),
        tools: t('menuTools'),
        devTools: t('menuDevTools'),
        zoomIn: t('menuZoomIn'),
        zoomOut: t('menuZoomOut'),
        zoomReset: t('menuZoomReset'),
        help: t('menuHelp'),
        about: t('menuAbout')
      });
    } catch {
      // ignore
    }
  }, [language, t]);

  // Sound Beep state
  const [soundBeepEnabled, setSoundBeepEnabledState] = useState<boolean>(true);


  // Theme (dark/light) state (#21)
  const [theme, setThemeState] = useState<'dark' | 'light'>(() => {
    try {
      return (localStorage.getItem('nexus_theme') as 'dark' | 'light') || 'dark';
    } catch {
      return 'dark';
    }
  });

  const setTheme = useCallback((t: 'dark' | 'light') => {
    setThemeState(t);
    try {
      localStorage.setItem('nexus_theme', t);
    } catch { /* ignore */ }
    try {
      document.documentElement.setAttribute('data-theme', t);
    } catch { /* ignore */ }
  }, []);

  // Apply theme on mount
  useEffect(() => {
    try {
      document.documentElement.setAttribute('data-theme', theme);
    } catch { /* ignore */ }
  }, [theme]);



  // (exportConfig/importConfig moved below)








  const setSoundBeepEnabled = useCallback((enabled: boolean) => {
    setSoundBeepEnabledState(enabled);
    if (enabled) {
      soundEffects.toggleBeep();
    }
  }, []);

  const setActiveTab = useCallback((tab: NavigationTab) => {
    setActiveTabState(tab);
    if (soundBeepEnabled) {
      soundEffects.navClick();
    }
  }, [soundBeepEnabled]);

  // Not a reading until the host lists something to score: NaN is the "no
  // reading" marker the readHealthScore gate recognises, never a shown number.
  const [healthScore, setHealthScore] = useState<number>(Number.NaN);

  // The moment of the last run, not its text: the label is resolved per render,
  // so it follows the active language.
  const [lastOptimizationAt, setLastOptimizationAt] = useState<number | null>(() => {
    try {
      const saved = Number(localStorage.getItem(LAST_OPTIMIZATION_KEY));
      return Number.isFinite(saved) && saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });
  // The panel shows the real clock time of the run, not a phrase that reads the
  // same minutes or hours later.
  const lastOptimizationDate =
    lastOptimizationAt === null
      ? null
      : new Date(lastOptimizationAt).toLocaleString(t('rptDateLocale'), {
          dateStyle: 'short',
          timeStyle: 'short'
        });
  const [totalPurgeFreedMb, setTotalPurgeFreedMb] = useState<number>(0);
  const [totalCleanFreedMb, setTotalCleanFreedMb] = useState<number>(0);
  const [totalIssuesRepaired, setTotalIssuesRepaired] = useState<number>(0);

  // Scan state
  const [scanState, setScanState] = useState<'idle' | 'scanning' | 'scanned' | 'fixing' | 'completed'>('idle');
  const [scanProgress, setScanProgress] = useState<number>(0);
  const [currentScanningCategory, setCurrentScanningCategory] = useState<string>('');
  const [scanCategories, setScanCategories] = useState<ScanCategory[]>([]);
  const [scanFailedProbes, setScanFailedProbes] = useState<string[]>([]);
  const [optimizationOutcome, setOptimizationOutcome] = useState<{ applied: number; failed: string[]; purgeFreedMb: number | null; cleanFreedMb: number | null } | null>(null);
  // The readings the categories were built from: a language change rebuilds
  // their texts instead of freezing the scan language.
  const scanReadingsRef = useRef<ScanReadings | null>(null);

  // A run's audit entry keeps the measured outcome, so its texts follow the
  // language instead of freezing the one that was active when it ended.
  useEffect(() => {
    setAuditLogs((prev) => rebuildAuditTexts(prev, t));
  }, [t]);

  useEffect(() => {
    const readings = scanReadingsRef.current;
    if (!readings) return;
    const rebuilt = buildScanCategories(
      { ...readings, unavailable: t('measurementUnavailable') },
      scanCategoryTexts(t)
    );
    // Numbers and status come from the current cards: a rebuild only changes texts.
    setScanCategories((prev) =>
      prev.map((cat) => {
        const next = rebuilt.find((item) => item.id === cat.id);
        return next
          ? { ...next, count: cat.count, sizeMb: cat.sizeMb, status: cat.status, selected: cat.selected }
          : cat;
      })
    );
  }, [t]);

  // System validation states: strictly Windows or Linux, desktop only, real hardware detected
  const [hasCheckedSystem, setHasCheckedSystem] = useState<boolean>(false);
  const [isInventoryLoading, setIsInventoryLoading] = useState<boolean>(true);
  const [inventoryReady, setInventoryReady] = useState({
    processes: false,
    drivers: false,
    software: false,
    storeApps: false,
    services: false,
    configs: false
  });
  // The registry list is on screen but the Store packages are still coming:
  // the count is real and will grow, so the screen says so.
  const storeAppsPending = inventoryReady.software && !inventoryReady.storeApps;
  const [storeAppsUnreadable, setStoreAppsUnreadable] = useState<boolean>(false);
  const [isSupportedOS, setIsSupportedOS] = useState<boolean>(false);
  const [isRealHardwareDetected, setIsRealHardwareDetected] = useState<boolean>(false);
  const [isDesktopEnvironment, setIsDesktopEnvironment] = useState<boolean>(false);

  // Platform (Windows vs Linux) - default based on server/client
  const [driverPlatform, setDriverPlatformState] = useState<'windows' | 'linux' | null>(null);

  // Real Hardware and Software Storage - starts 100% empty, never mock
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [software, setSoftware] = useState<SoftwareItem[]>([]);
  const [registryItems, setRegistryItems] = useState<RegistryItem[]>([]);
  const [processes, setProcesses] = useState<ProcessItem[]>([]);
  const [startupItems, setStartupItems] = useState<StartupItem[]>([]);
  const [installedApps, setInstalledApps] = useState<InstalledAppItem[]>([]);

  const [isScanningDrivers, setIsScanningDrivers] = useState<boolean>(false);
  const [driverScanProgress, setDriverScanProgress] = useState<number>(0);
  const [driverScanCurrentDevice, setDriverScanCurrentDevice] = useState<string>('');
  const [driverScanResults, setDriverScanResults] = useState<{
    scannedCount: number;
    driverCount: number;
    whqlCount: number;
    softwareCount: number;
    lastScanTime: string;
  } | null>(null);
  const driverScanTimerRef = useRef<NodeJS.Timeout | null>(null);
  const driverScanRunRef = useRef(0);

  // isDefraggingRegistry state removed: defragRegistry was fake
  const [isPurgingRam, setIsPurgingRam] = useState<boolean>(false);

  // Restore points & logs
  // restorePoints state removed: no fake restore points
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Sidebar Collapsed state
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('nexus_sidebar_collapsed') ?? localStorage.getItem('aerocore_sidebar_collapsed');
      return saved === 'true';
    }
    return false;
  });

  const toggleSidebarCollapse = useCallback(() => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('nexus_sidebar_collapsed', String(next));
      }
      return next;
    });
    if (soundBeepEnabled) {
      soundEffects.navClick();
    }
  }, [soundBeepEnabled]);

  // Telemetry Overload Alerts & Desktop Notifications
  const [telemetryAlertsEnabled, setTelemetryAlertsEnabledState] = useState<boolean>(true);
  const [telemetryAlertThreshold, setTelemetryAlertThresholdState] = useState<number>(85);
  const [desktopNotifPermission, setDesktopNotifPermission] = useState<NotificationPermission>('default');

  const setTelemetryAlertsEnabled = useCallback((enabled: boolean) => {
    setTelemetryAlertsEnabledState(enabled);
  }, []);

  const setTelemetryAlertThreshold = useCallback((val: number) => {
    setTelemetryAlertThresholdState(val);
  }, []);

  const requestDesktopNotificationPermission = useCallback(async (): Promise<NotificationPermission> => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const res = await Notification.requestPermission();
        setDesktopNotifPermission(res);
        return res;
      } catch {
        return 'denied';
      }
    }
    return 'denied';
  }, []);

  const lastAlertTimeRef = useRef<number>(0);

  // Status message & Toast State
  const [toolkitStatusMessage, setToolkitStatusMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string, bringToFront = false) => {
    setToastMessage(msg);
    // An answer that comes back after a Windows prompt needs to be seen: bring
    // the window back. Background notices must not steal focus.
    if (bringToFront) {
      try {
        window.electronAPI?.focusWindow?.();
      } catch {
        // ignore
      }
    }
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 8000);
  }, []);

  // Backup/restore of configuration (#backup)
  const exportConfig = useCallback(() => {
    try {
      const config = {
        theme,
        soundBeepEnabled,
        optimizationHistory: JSON.parse(localStorage.getItem('nexus_optimization_history') || '[]'),
        exportedAt: new Date().toISOString(),
      };
      const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nexus-optimizer-config.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast(t('toastConfigExported'));
    } catch {
      showToast(t('toastConfigExportFailed'));
    }
  }, [theme, soundBeepEnabled, showToast, t]);

  const importConfig = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const config = JSON.parse(text);
      if (config.theme) setTheme(config.theme);
      if (typeof config.soundBeepEnabled === 'boolean') setSoundBeepEnabled(config.soundBeepEnabled);
      // The export carries the run history, so the import puts it back instead
      // of silently dropping a field the file brings.
      if (Array.isArray(config.optimizationHistory)) {
        localStorage.setItem('nexus_optimization_history', JSON.stringify(config.optimizationHistory));
      }
      showToast(t('toastConfigImported'));
    } catch {
      showToast(t('toastConfigImportFailed'));
    }
  }, [setTheme, setSoundBeepEnabled, showToast, t]);

  // CRT Theme Switcher
  const [crtTheme, setCrtTheme] = useState<'commander' | 'green' | 'amber' | 'cyber'>('commander');

  useEffect(() => {
    document.body.className = `theme-${crtTheme}`;
  }, [crtTheme]);

  const [realReport, setRealReport] = useState<FullSystemReport | null>(null);
  const [isProbingAudio, setIsProbingAudio] = useState(false);
  const [hostInfo, setHostInfo] = useState<RealHostInfo | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  // Ask once whether the app runs elevated; the banner depends on it.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const privileges = await fetchPrivileges();
      if (!cancelled && privileges) setIsAdmin(privileges.isAdmin);
    })();
    return () => { cancelled = true; };
  }, []);

  const [isRefreshingProcesses, setIsRefreshingProcesses] = useState<boolean>(false);

  // Telemetry state: nothing is reported until a probe answers. No 42% RAM, no
  // 0.8/1.2 MB/s and no fabricated series to fill the chart before then.
  const detectedDeviceMemGb =
    (typeof navigator !== 'undefined' && (navigator as { deviceMemory?: number }).deviceMemory) || 0;

  const [telemetry, setTelemetry] = useState<TelemetryData>({
    cpuTotal: null,
    cpuCores: [],
    cpuTemp: null,
    ramUsedGb: 0,
    ramTotalGb: detectedDeviceMemGb,
    ramPercentage: null,
    diskReadMbps: null,
    diskWriteMbps: null,
    diskPercentage: null,
    gpuUsage: 0,
    gpuTemp: null,
    gpuMemoryUsedGb: 0,
    gpuMemoryTotalGb: 0,
    netDownMbps: null,
    netUpMbps: null,
    historyTimeSeries: [],
    history: { cpu: [], ram: [], disk: [], net: [], gpuTemp: [] }
  });

  // Recompute health score from the host lists and live host readings only.
  // With nothing read there is nothing to score, so the marker stays and no
  // panel shows a number.
  useEffect(() => {
    if (registryItems.length + startupItems.length === 0) {
      setHealthScore(Number.NaN);
      return;
    }
    const unfixedRegistry = registryItems.filter((i) => !i.isFixed).length;
    const enabledStartup = startupItems.filter((i) => i.enabled).length;
    const recentCpu = telemetry.history.cpu.slice(-3);
    const cpuSustainedPercent =
      recentCpu.length > 0
        ? recentCpu.reduce((sum, value) => sum + value, 0) / recentCpu.length
        : telemetry.cpuTotal;
    const score = computeHealthScore({
      unfixedRegistry,
      enabledStartup,
      cpuSustainedPercent,
      ramPercentage: hostInfo?.memPercentage ?? telemetry.ramPercentage,
      diskBusyPercent: hostInfo?.diskStats?.diskTimePercent ?? null,
      cpuTemp: hostInfo?.cpuTemp ?? telemetry.cpuTemp
    });
    setHealthScore(score);
  }, [registryItems, startupItems, hostInfo, telemetry.history.cpu, telemetry.cpuTotal, telemetry.ramPercentage, telemetry.cpuTemp]);

  /** Maps a host software entry to the uninstaller view model (single source). */
  const toInstalledApp = (s: any): InstalledAppItem => ({
    id: s.id,
    name: s.name,
    publisher: s.publisher,
    installDate: s.installDate || t('installedOnHost'),
    sizeMb: s.sizeMb,
    version: s.currentVersion || s.version || '',
    uninstallString: s.uninstallString,
    isUwp: s.isUwp,
    packageName: s.packageName,
    // Only the host's label marks bloatware: a large install or a game category
    // is not a measurement of it.
    isBloatware: Boolean(s.isBloatware),
    residualFiles: [],
    residualRegistry: [],
    uninstallStatus: 'idle'
  });

  /**
   * Re-reads the host inventory after an uninstall, as the first load and the
   * refresh do: the registry and the Store are read separately, so a refused or
   * failed Store read updates the same warning. Returns null when the registry
   * could not be read (which is not "none left").
   */
  const readHostInventory = async (): Promise<{
    software: any[];
    apps: InstalledAppItem[];
    storeUnreadable: boolean;
  } | null> => {
    const [registered, store] = await Promise.all([
      readHostRegisteredApps(),
      readHostStoreApps()
    ]);
    setStoreAppsUnreadable(store === null);
    if (!registered) return null;
    const merged = mergeHostApps(registered, store);
    return {
      software: toSoftwareItems(merged, t('softwareSystemCategory')),
      apps: merged.map(toInstalledApp),
      storeUnreadable: store === null
    };
  };

  /**
   * Explicit retry for the user when the host inventory could not be read. Only
   * re-reads the software list, so it is cheap compared to a full rescan. It
   * reads the registry and the Store separately, as the first load does: a
   * refused or failed Store read updates the same warning instead of looking
   * like a shorter list.
   */
  const refreshInstalledApps = async (): Promise<boolean> => {
    if (soundBeepEnabled) soundEffects.scanTick();
    showToast(t('toastInventoryReloading'));
    setInventoryReady((prev) => ({ ...prev, storeApps: false }));
    try {
      const [registered, store] = await Promise.all([
        readHostRegisteredApps(),
        readHostStoreApps()
      ]);
      // null means Windows refused or failed the Store read; [] means none.
      setStoreAppsUnreadable(store === null);
      const merged = mergeHostApps(registered ?? [], store);
      // An empty answer means the read failed, not that the PC has no software:
      // keep the current list instead of blanking it.
      if (!registered || merged.length === 0) {
        showToast(t('toastInventoryEmpty'));
        return false;
      }
      const nextApps = merged.map(toInstalledApp);
      setSoftware(toSoftwareItems(merged, t('softwareSystemCategory')));
      setInstalledApps(nextApps);
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast(t('toastInventoryUpdated').replace('{count}', String(nextApps.length)));
      return true;
    } finally {
      setInventoryReady((prev) => ({ ...prev, storeApps: true }));
    }
  };

  // Audio is measured only when the user asks for it: the probe opens the
  // output device, and its result is written into the report so the monitor
  // and the exported report agree. A failed probe leaves the report as it was.
  const probeAudio = useCallback(async () => {
    setIsProbingAudio(true);
    try {
      const reading = await probeAudioOutput();
      if (isAvailable(reading)) {
        setRealReport((prev) => withAudioReading(prev, reading));
      }
      return reading;
    } finally {
      setIsProbingAudio(false);
    }
  }, []);

  // Dedicated process refresh. The full inspection also re-reads hardware,
  // drivers, services and the client report (34 s warm, 118 s cold), which is
  // far more than the list needs: this only re-reads the process table.
  const refreshProcesses = useCallback(async (showFeedback = true) => {
    setIsRefreshingProcesses(true);
    try {
      const rows = toProcessItems(await fetchRealHostProcesses());
      setProcesses(rows);
      if (!showFeedback) return;
      showToast(rows.length > 0
        ? t('toastProcessesReloaded').replace('{count}', String(rows.length))
        : t('toastProcessesEmpty'));
    } catch (err) {
      console.error('Error refreshing host processes:', err);
      showToast(t('toastProcessesFailed'));
    } finally {
      setIsRefreshingProcesses(false);
    }
  }, [showToast, t]);

  // Maps one host inspection into the UI state. The read itself, its phase and
  // the retry live in useHostInspection.
  const applyHostInspection = useCallback((inspection: HostInspection) => {
    const {
      report,
      audit,
      host,
      processes: hostProcesses,
      drivers: hostDrivers,
      software: hostSoftware,
      services: hostServices,
      configs: hostConfigs,
      pingMs
    } = inspection;

      setHostInfo(host);
      setIsInventoryLoading(!inspection.listsReady);
      if (inspection.inventoryReady) setInventoryReady(inspection.inventoryReady);
      setStoreAppsUnreadable(Boolean(inspection.storeAppsUnreadable));

      // First pass: the host answered and the client probe is still running.
      // Only what the host can tell is set here, so the app can draw instead of
      // holding the POST card until every probe finishes.
      if (!report) {
        setIsSupportedOS(host.platform === 'linux' || host.platform === 'win32');
        setIsDesktopEnvironment(true);
        // The core count comes from WMI and lands with the second poll. The CPU
        // model comes from `os`, so it is a real reading right now: without it
        // the "no real hardware" guard flashed until the WMI query returned.
        setIsRealHardwareDetected(Boolean(host.cpuModel) || host.cpuCoresCount > 0);
        setDriverPlatformState(host.platform === 'win32' ? 'windows' : 'linux');
        setHasCheckedSystem(true);
        return;
      }

      // A fresh inspection re-reads everything but audio: keep the frequency
      // and latency the user probed, instead of dropping them back to null.
      setRealReport((prev) => carryAudioReading(report, prev));

      // Verify Operating System: strictly Windows or Linux
      const hostIsSupported = host ? (host.platform === 'linux' || host.platform === 'win32') : false;
      const clientIsSupported = report.software.isSupportedOS;
      const verifiedOS = hostIsSupported || clientIsSupported;
      setIsSupportedOS(verifiedOS);

      // Verify Desktop Environment
      const verifiedDesktop = report.hardware.isDesktop && report.software.isDesktop;
      setIsDesktopEnvironment(verifiedDesktop);

      // Verify Real Hardware
      const verifiedHardware =
        report.isRealHardwareDetected ||
        (host != null && (host.cpuCoresCount > 0 || Boolean(host.cpuModel)));
      setIsRealHardwareDetected(verifiedHardware);

      setHasCheckedSystem(true);

      // Set detected platform
      if (host?.platform === 'win32' || report.software.osName.includes('Windows')) {
        setDriverPlatformState('windows');
      } else {
        setDriverPlatformState('linux');
      }

      // If OS is unsupported or no real hardware detected, SHOW NOTHING (empty lists)
      if (!verifiedOS || !verifiedHardware || !verifiedDesktop) {
        setDrivers([]);
        setSoftware([]);
        setProcesses([]);
        setStartupItems([]);
        setInstalledApps([]);
        setRegistryItems([]);
        scanReadingsRef.current = null;
        setScanCategories([]);
        return;
      }

      // Update scan categories with actual live measurements. Without the
      // storage audit there is nothing to score yet: keep the categories from
      // the previous read instead of scoring a gap as zero.
      if (audit) {
        scanReadingsRef.current = { audit, host, report, pingMs, unavailable: t('measurementUnavailable') };
        setScanCategories(buildScanCategories(scanReadingsRef.current, scanCategoryTexts(t)));
      }

      // Build 100% Real Drivers list
      const combinedDrivers: DriverItem[] = [...hostDrivers];

      // The driver list comes only from the host (Win32_PnPSignedDriver). WebGL
      // reports a renderer string, not a driver package, version or signature,
      // so it is no longer turned into a synthetic "GPU driver" entry.
      setDrivers(combinedDrivers);

      // Real Software from host
      setSoftware(toSoftwareItems(hostSoftware, t('softwareSystemCategory')));

      // Real Installed Apps (mirrors real software packages for uninstaller view)
      setInstalledApps(hostSoftware.map(toInstalledApp));

      // Real Startup Daemons
      setStartupItems(hostServices);

      // Real Registry / Sysctl Configurations
      setRegistryItems(toRegistryItems(hostConfigs));

      // Update processes with REAL running processes
      setProcesses(toProcessItems(hostProcesses));

      // Update Telemetry with REAL metrics
      setTelemetry((prev) => {
        const detectedDeviceMemoryGb = report.hardware.deviceMemoryGb;
        const ramTotalGb = host ? Math.round(host.totalMemMb / 1024) : (typeof detectedDeviceMemoryGb === 'number' ? detectedDeviceMemoryGb : 0);
        const ramUsedGb = host ? Number((host.usedMemMb / 1024).toFixed(1)) : 0;
        // Only a percentage the host reports is a reading; the deviceMemory hint
        // is rounded by the browser and does not give a real use figure.
        const ramPct = typeof host?.memPercentage === 'number' ? host.memPercentage : prev.ramPercentage;

        // No reading means no claim: carry the last measurement, never a default.
        const cpuLoad = typeof host?.cpuUsagePercent === 'number'
          ? Math.min(100, Math.max(0, host.cpuUsagePercent))
          : prev.cpuTotal;

        // Only the host reports per-core usage. Without it the array keeps the
        // last real reading: copying the total into every core drew a flat
        // "per-core" panel that was never measured.
        const coresArray = host?.cpuCoresUsage && host.cpuCoresUsage.length > 0
          ? host.cpuCoresUsage
          : prev.cpuCores;

        const realCpuTemp = host ? readTemperature(host.cpuTemp) : prev.cpuTemp;
        const realGpuTemp = host ? readTemperature(host.gpuTemp) : prev.gpuTemp;
        const realDiskRead = typeof host?.diskStats?.readMbps === 'number' ? host.diskStats.readMbps : prev.diskReadMbps;
        const realDiskWrite = typeof host?.diskStats?.writeMbps === 'number' ? host.diskStats.writeMbps : prev.diskWriteMbps;
        const realGpuMemGb = host?.gpuDetails?.vramGb ?? (host?.gpuDetails?.vramMb ? Number((host.gpuDetails.vramMb / 1024).toFixed(1)) : prev.gpuMemoryTotalGb);

        return {
          ...prev,
          cpuTotal: cpuLoad,
          cpuCores: coresArray,
          cpuTemp: realCpuTemp,
          gpuTemp: realGpuTemp,
          ramTotalGb,
          ramUsedGb,
          ramPercentage: ramPct,
          diskReadMbps: realDiskRead,
          diskWriteMbps: realDiskWrite,
          gpuMemoryTotalGb: realGpuMemGb,
          netDownMbps: host?.netStats?.downMbps ?? null,
          netUpMbps: host?.netStats?.upMbps ?? null,
          cpuDetails: host?.cpuDetails,
          ramDetails: host?.ramDetails,
          gpuDetails: host?.gpuDetails
        };
      });

  }, [t]);

  // Host layer: fetching, phase and retry. The screens read the phase, so a
  // failed read shows its own notice in place of the "computers only" guard.
  const {
    phase: hostPhase,
    error: hostError,
    reload: refreshRealHardwareReport
  } = useHostInspection(applyHostInspection);
  const isInspectingHardware = hostPhase === 'idle' || hostPhase === 'loading';

  // Live telemetry: re-reads the host over IPC inside Electron or over the local
  // API elsewhere, every TELEMETRY_POLL_MS, and pauses while the window is hidden.
  useEffect(() => {
    let isCancelled = false;

    const currentVisibility = () =>
      typeof document === 'undefined' ? undefined : document.visibilityState;

    // A sample can take longer than the poll interval when the host is busy.
    // Without this guard the interval stacked overlapping reads, which is how
    // six process/host reads ended up in flight at once.
    let sampling = false;
    /**
     * Reads the host and merges it into the UI state.
     *
     * `full` also reads the process table and the ping and records a point in
     * the series. The early retries after mount pass `false`: they only wait
     * for the WMI snapshot (temperature, disk, GPU), and adding a point every
     * 700 ms would draw a burst at the start of the chart.
     */
    const sampleHost = async (full = true): Promise<RealHostInfo | null> => {
      // A hidden window (minimized, on another desktop, in the background) is
      // not sampled: the series only holds measurements taken while visible.
      if (sampling || isCancelled || !isTelemetryVisible(currentVisibility())) {
        return null;
      }
      sampling = true;

      try {
        // The process table is not part of the poll: reading it here spawned a
        // PowerShell child every 5 s on every screen. The monitor asks for it
        // while it is open, and the first inspection brings it at boot.
        const [host, pingRes] = await Promise.all([
          fetchRealHostInfo(),
          full ? measureRealPing() : Promise.resolve(null)
        ]);

        if (isCancelled) return null;

        if (host) {
          setHostInfo(host);
          setIsRealHardwareDetected(true);
          setIsSupportedOS(true);
        }

        setTelemetry((prev) => {
          let cpuLoad: number | null;
          let ramPct: number | null;
          let ramUsed: number;
          let ramTotal = host ? Math.round(host.totalMemMb / 1024) : prev.ramTotalGb;

          if (host) {
            // Only a reported percentage is a reading; otherwise the last real
            // measurement is kept instead of falling back to a default.
            cpuLoad = typeof host.cpuUsagePercent === 'number'
              ? Math.min(100, Math.max(0, host.cpuUsagePercent))
              : prev.cpuTotal;

            ramPct = typeof host.memPercentage === 'number' ? host.memPercentage : prev.ramPercentage;
            ramUsed = Number((host.usedMemMb / 1024).toFixed(1));
          } else {
            // Client browser fallback
            let heapPct = prev.ramPercentage;
            let heapUsedGb = prev.ramUsedGb;

            if (typeof window !== 'undefined' && (performance as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit?: number } }).memory) {
              const mem = (performance as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit?: number } }).memory!;
              const heapUsedMb = Math.round(mem.usedJSHeapSize / (1024 * 1024));
              const heapLimitMb = Math.round((mem.jsHeapSizeLimit || 0) / (1024 * 1024));
              heapPct = Math.round((heapUsedMb / heapLimitMb) * 100);
              heapUsedGb = Number((heapUsedMb / 1024).toFixed(2));
            }

            ramPct = heapPct;
            ramUsed = heapUsedGb;
            cpuLoad = prev.cpuTotal;
          }

          // Boost profiles are a UI preference only; they must not alter measured CPU usage.

          // Only the host reports per-core usage. Copying the total into every
          // core drew a flat "per-core" panel that was never measured.
          const newCores: number[] =
            host?.cpuCoresUsage && host.cpuCoresUsage.length > 0
              ? host.cpuCoresUsage
              : prev.cpuCores;

          const realCpuTemp = host ? readTemperature(host.cpuTemp) : prev.cpuTemp;
          const realGpuTemp = host ? readTemperature(host.gpuTemp) : prev.gpuTemp;
          const realDiskRead = typeof host?.diskStats?.readMbps === 'number' ? host.diskStats.readMbps : prev.diskReadMbps;
          const realDiskWrite = typeof host?.diskStats?.writeMbps === 'number' ? host.diskStats.writeMbps : prev.diskWriteMbps;
          const realGpuMemGb = host?.gpuDetails?.vramGb ?? (host?.gpuDetails?.vramMb ? Number((host.gpuDetails.vramMb / 1024).toFixed(1)) : prev.gpuMemoryTotalGb);
          const diskTotalMbps =
            realDiskRead !== null && realDiskWrite !== null
              ? Number((realDiskRead + realDiskWrite).toFixed(1))
              : null;

          const nextTimeSeries = !full ? prev.historyTimeSeries : appendTelemetryPoint(prev.historyTimeSeries, {
            // A gap stays a gap: the point records null, so the series shows a
            // hole instead of a 0% reading nobody measured.
            cpu: cpuLoad,
            ram: ramPct,
            disk: diskTotalMbps === null ? null : Math.round(diskTotalMbps),
            net: pingRes?.latencyMs ?? null
          });

          const nextCpuHistory = !full || cpuLoad === null ? prev.history.cpu : appendHistoryValue(prev.history.cpu, cpuLoad);
          const nextRamHistory = !full || ramPct === null ? prev.history.ram : appendHistoryValue(prev.history.ram, ramPct);
          const nextDiskHistory =
            !full || diskTotalMbps === null ? prev.history.disk : appendHistoryValue(prev.history.disk, Math.round(diskTotalMbps));
          const nextNetHistory = full
            ? appendHistoryValue(prev.history.net, pingRes?.latencyMs ?? null)
            : prev.history.net;
          // A failed host poll is a gap, not a repeated reading.
          const nextGpuTempHistory = full
            ? appendHistoryValue(prev.history.gpuTemp ?? [], host ? realGpuTemp : null)
            : prev.history.gpuTemp ?? [];

          return {
            ...prev,
            cpuTotal: cpuLoad,
            cpuCores: newCores,
            cpuTemp: realCpuTemp,
            gpuTemp: realGpuTemp,
            ramPercentage: ramPct,
            ramUsedGb: ramUsed,
            ramTotalGb: ramTotal,
            diskReadMbps: realDiskRead,
            diskWriteMbps: realDiskWrite,
            gpuMemoryTotalGb: realGpuMemGb,
            netDownMbps: host?.netStats?.downMbps ?? null,
            netUpMbps: host?.netStats?.upMbps ?? null,
            historyTimeSeries: nextTimeSeries,
            history: {
              cpu: nextCpuHistory,
              ram: nextRamHistory,
              disk: nextDiskHistory,
              net: nextNetHistory,
              gpuTemp: nextGpuTempHistory
            },
            cpuDetails: host?.cpuDetails || prev.cpuDetails,
            ramDetails: host?.ramDetails || prev.ramDetails,
            gpuDetails: host?.gpuDetails || prev.gpuDetails
          };
        });

        // Overload alert from the fresh host reading only: the fallback above
        // can hold stale CPU or browser heap values, which are not a reading of
        // the machine. The notice names only the readings over the threshold,
        // and uses the same numbers the header shows for this sample.
        if (host && telemetryAlertsEnabled) {
          const freshCpu = typeof host.cpuUsagePercent === 'number'
            ? Math.min(100, Math.max(0, host.cpuUsagePercent))
            : null;
          const freshRam = typeof host.memPercentage === 'number' ? host.memPercentage : null;
          const alertParts = overloadAlertParts(freshCpu, freshRam, telemetryAlertThreshold);
          if (alertParts.length > 0) {
            const now = Date.now();
            if (now - lastAlertTimeRef.current > 40000) {
              lastAlertTimeRef.current = now;
              soundEffects.telemetryWarning();
              const alertText = `${t('alertOverloadToast')} ${alertParts.join(' · ')}.`;
              showToast(alertText);

              try {
                if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                  new Notification('Nexus Optimizer', {
                    body: alertText,
                    icon: '/icon.svg'
                  });
                }
              } catch {
                // ignore
              }
            }
          }
        }
        return host || null;
      } catch (err) {
        console.warn('Telemetry poll error:', err);
        return null;
      } finally {
        sampling = false;
      }
    };

    // Sample once on mount so the monitor never waits a full interval with
    // nothing measured; then on every interval, plus an immediate refresh when
    // the window becomes visible again.
    void sampleHost();
    // The mount sample runs before the WMI snapshot lands (about 2 s on a cold
    // start), so temperature, disk counters and cores are still missing. Read
    // the host again at 2 s and then every 300 ms until the snapshot answers:
    // four attempts stopped at 3.5 s, before a slow snapshot, and the reading
    // then waited for the 5 s poll.
    let earlyTimer: ReturnType<typeof setTimeout> | null = null;
    const earlySample = async (attempt: number) => {
      const host = await sampleHost(false);
      const hasSnapshot = host != null && typeof host.cpuTemp === 'number';
      if (isCancelled || hasSnapshot || attempt >= 10) return;
      earlyTimer = setTimeout(() => void earlySample(attempt + 1), 300);
    };
    earlyTimer = setTimeout(() => void earlySample(0), 2000);
    // The interval is re-anchored when the window becomes visible: restoring it
    // samples once and moves the next tick a full interval away, so the old
    // timer cannot fire 1 s later and ping twice. While hidden the interval
    // stops too, not only the sample guard.
    let interval: ReturnType<typeof setInterval> | null = null;
    const startInterval = () => {
      if (interval) clearInterval(interval);
      interval = setInterval(() => void sampleHost(), TELEMETRY_POLL_MS);
    };
    const stopInterval = () => {
      if (!interval) return;
      clearInterval(interval);
      interval = null;
    };
    startInterval();
    const onVisibilityChange = () => {
      if (isTelemetryVisible(currentVisibility())) {
        startInterval();
        void sampleHost();
      } else {
        stopInterval();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      isCancelled = true;
      if (earlyTimer) clearTimeout(earlyTimer);
      stopInterval();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [boostProfile, telemetryAlertsEnabled, telemetryAlertThreshold, showToast, t]);

  const setBoostProfile = async (profile: BoostProfile) => {
    if (soundBeepEnabled) soundEffects.navClick();
    try {
      const res = await apiFetch('/api/system/power-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || t('toastPowerRejected'));

      setBoostProfileState(profile);
      if (data.active?.name) setActivePowerPlan(data.active.name);
      const message = hostMessageRef(data.message, data.messageKey, data.messageParams);
      const run: AuditTextRecord = {
        kind: 'power',
        profile: profile.toUpperCase(),
        message
      };
      const log: AuditLog = {
        id: `log-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        category: 'Optimization',
        ...buildAuditTexts(run, t),
        run
      };
      setAuditLogs((prev) => [log, ...prev]);
      showToast(
        (message ? hostText(message, t) : '') ||
          t('toastProfileActive').replace('{profile}', profile.toUpperCase())
      );
    } catch (err) {
      // Without a real plan change the label would lie, so keep the old one.
      showToast(t('hostPowerChangeError').replace('{message}', (err as Error).message));
    }
  };

  // The header highlights one profile; it has to be the scheme Windows has
  // active, not a default. The list also tells which profiles this host can
  // actually apply (MAX needs the Ultimate Performance scheme installed).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch('/api/system/power-plan');
        const data = await res.json();
        if (cancelled || !data.success) return;
        setPowerProfiles(Array.isArray(data.profiles) ? data.profiles : []);
        setActivePowerPlan(data.active?.name ?? null);
        const current = (data.profiles || []).find((p: PowerProfileInfo) => p.plan && data.active && p.plan.guid === data.active.guid);
        if (current) setBoostProfileState(current.id);
      } catch {
        // A host that cannot report its schemes leaves the profiles unlabelled.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleScanCategory = (id: string) => {
    if (soundBeepEnabled) soundEffects.navClick();
    setScanCategories((prev) =>
      prev.map((cat) => (cat.id === id ? { ...cat, selected: !cat.selected } : cat))
    );
  };

  const startSystemScan = async () => {
    if (scanState === 'scanning') return;
    if (soundBeepEnabled) soundEffects.scanTick();

    setScanState('scanning');
    setScanProgress(0);

    // El progreso es la cantidad de sondas que terminaron, no un temporizador:
    // cada paso lee algo real del navegador o del host.
    setCurrentScanningCategory(t('scanPhaseStorage'));
    const audit = await auditRealClientStorage().catch(() => null);
    setScanProgress(33);

    setCurrentScanningCategory(t('scanPhaseHost'));
    const host = await fetchRealHostInfo();
    const report = await getFullSystemReport().catch(() => null);
    setScanProgress(66);

    setCurrentScanningCategory(t('scanPhasePing'));
    const ping = await measureRealPing();
    setScanProgress(100);

    const readings = { audit, host, report, pingMs: ping.latencyMs, unavailable: t('measurementUnavailable') };
    scanReadingsRef.current = readings;
    const summary = summarizeScan(readings, summaryTexts(t));
    // The panel shows the same failed probes as the toast until a new scan.
    setScanFailedProbes(summary.failed);
    const measured = buildScanCategories(readings, scanCategoryTexts(t));

    setScanCategories((prev) =>
      measured.map((cat) => {
        const previous = prev.find((item) => item.id === cat.id);
        // Solo se marca como hallazgo lo que la sonda contó; el resto queda idle.
        return cat.count > 0
          ? { ...cat, status: 'found' as const, selected: previous ? previous.selected : cat.selected }
          : { ...cat, selected: previous ? previous.selected : cat.selected };
      })
    );
    setCurrentScanningCategory('');
    setScanState('scanned');

    const selected = measured.filter((cat) => cat.selected);
    const foundCount = selected.reduce((acc, cat) => acc + cat.count, 0);
    const recoverableMb = selected.reduce((acc, cat) => acc + cat.sizeMb, 0);

    if (soundBeepEnabled) soundEffects.actionSuccess();
    showToast(
      summary.success
        ? t('toastDiagDone')
            .replace('{count}', String(foundCount))
            .replace('{mb}', recoverableMb.toFixed(1))
        : t('toastDiagIncomplete').replace('{message}', summary.failed.join(' '))
    );
  };

  const executeOptimization = async () => {
    if (scanState === 'fixing') return;
    if (soundBeepEnabled) soundEffects.scanTick();

    setScanState('fixing');
    setScanProgress(0);
    setCurrentScanningCategory(t('scanPhasePurge'));

    // With no reading yet, the audit line says "no disponible" instead of 0 GB.
    const beforeRamUsedGb = telemetry.ramPercentage === null ? null : telemetry.ramUsedGb;
    const beforeRamPct = telemetry.ramPercentage;

    const [purge, clean] = await Promise.all([
      executeRealPurge(),
      executeRealSystemClean(optimizationCleanTargets(driverPlatform))
    ]);
    setScanProgress(60);

    // La RAM de después se vuelve a leer del host: restarle los MB borrados era
    // una cuenta inventada que además no medía memoria liberada.
    setCurrentScanningCategory(t('scanPhaseRam'));
    const afterHost = await fetchRealHostInfo();
    setScanProgress(90);

    const summary = summarizeOptimization({
      purge,
      clean,
      categories: scanCategories,
      afterHost,
      texts: summaryTexts(t)
    });
    setScanProgress(100);
    setCurrentScanningCategory('');
    // The panel repeats the failed steps the toast names, until a new scan.
    setOptimizationOutcome({
      applied: summary.applied.length,
      failed: summary.failed,
      // With no applied step nothing was measured, so the result says so.
      purgeFreedMb: summary.purgeFreedMb,
      cleanFreedMb: summary.cleanFreedMb
    });

    if (summary.purgeFreedMb !== null) {
      setTotalPurgeFreedMb((prev) => Number((prev + summary.purgeFreedMb!).toFixed(1)));
    }
    if (summary.cleanFreedMb !== null) {
      setTotalCleanFreedMb((prev) => Number((prev + summary.cleanFreedMb!).toFixed(1)));
    }
    if (summary.applied.length > 0) {
      setTotalIssuesRepaired((prev) => prev + summary.applied.length);
    }
    const optimizedAt = Date.now();
    setLastOptimizationAt(optimizedAt);
    try {
      localStorage.setItem(LAST_OPTIMIZATION_KEY, String(optimizedAt));
    } catch {
      // ignore
    }
    setScanCategories((prev) =>
      prev.map((cat) =>
        summary.cleanedCategoryIds.includes(cat.id) ? { ...cat, status: 'clean', count: 0, sizeMb: 0 } : cat
      )
    );

    try {
      const history = JSON.parse(localStorage.getItem('nexus_optimization_history') || '[]');
      history.unshift({
        date: new Date().toISOString(),
        purgeFreedMb: summary.purgeFreedMb,
        cleanFreedMb: summary.cleanFreedMb,
        actionsCompleted: summary.applied.length,
        beforeRamUsedGb,
        afterRamUsedGb: summary.afterRamUsedGb,
        failed: summary.failed
      });
      localStorage.setItem('nexus_optimization_history', JSON.stringify(history.slice(0, 20)));
    } catch { /* ignore */ }

    const beforeText = beforeRamUsedGb === null ? t('measurementUnavailable') : String(beforeRamUsedGb);
    const beforePctText = beforeRamPct === null ? t('measurementUnavailable') : String(beforeRamPct);
    const ramLine =
      summary.afterRamUsedGb === null
        ? t('auditRamBeforeUnread')
            .replace('{before}', beforeText)
            .replace('{pct}', beforePctText)
        : t('auditRamLine')
            .replace('{before}', beforeText)
            .replace('{beforePct}', beforePctText)
            .replace('{after}', String(summary.afterRamUsedGb))
            .replace('{afterPct}', String(summary.afterRamPct));

    const run: AuditTextRecord = {
      kind: 'optimization',
      purge,
      clean,
      categories: scanCategories.map((cat) => ({ id: cat.id, selected: cat.selected })),
      afterHost,
      beforeRamUsedGb,
      beforeRamPct
    };
    const newLog: AuditLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      category: 'Optimization',
      ...buildAuditTexts(run, t),
      run
    };
    setAuditLogs((prev) => [newLog, ...prev]);
    setScanState('completed');

    if (summary.success) {
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast(
        t('toastOptDone')
          .replace('{appMb}', String(summary.purgeFreedMb ?? 0))
          .replace('{files}', String(summary.cleanFreedMb ?? 0))
          .replace(
            '{actions}',
            describeActions(summary.applied.length, { one: t('actionsOne'), many: t('actionsMany') })
          )
          .replace('{ram}', ramLine)
      );
    } else {
      showToast(
        incompleteRunMessage(t('runOptSubject'), summary.applied.length, summary.failed, {
          template: t('runIncompleteTemplate'),
          one: t('actionsOne'),
          many: t('actionsMany')
        })
      );
    }
  };

  const resetScan = () => {
    if (soundBeepEnabled) soundEffects.navClick();
    setScanState('idle');
    setScanProgress(0);
    setCurrentScanningCategory('');
    setScanFailedProbes([]);
    setOptimizationOutcome(null);
  };

  // Platform switcher: strictly Windows PC or Linux
  const setDriverPlatform = useCallback((platform: 'windows' | 'linux') => {
    setDriverPlatformState(platform);
    setDriverScanResults(null);
    if (soundBeepEnabled) soundEffects.navClick();
    showToast(
      t('toastPlatform').replace(
        '{platform}',
        platform === 'windows' ? 'Windows Desktop (Win32 / DirectX)' : 'GNU/Linux Desktop (Kernel / X11 / Wayland)'
      )
    );
  }, [soundBeepEnabled, showToast, t]);

  const cancelDriverScan = useCallback(() => {
    driverScanRunRef.current += 1;
    if (driverScanTimerRef.current) {
      clearInterval(driverScanTimerRef.current);
      driverScanTimerRef.current = null;
    }
    setIsScanningDrivers(false);
    setDriverScanProgress(0);
    setDriverScanCurrentDevice('');
    if (soundBeepEnabled) soundEffects.navClick();
    showToast(t('toastScanCancelled'));
  }, [soundBeepEnabled, showToast, t]);

  // Real Driver & Software Scanner Engine
  const startManualDriverScan = useCallback(async () => {
    setIsScanningDrivers(true);
    setDriverScanProgress(0);
    setDriverScanResults(null);
    if (soundBeepEnabled) soundEffects.scanTick();

    const runId = ++driverScanRunRef.current;
    setDriverScanProgress(15);
    setDriverScanCurrentDevice(t('scanPhaseHwBus'));

    const scan = await executeRealHardwareDriverScan();
    if (driverScanRunRef.current !== runId) return;
    if (!scan.success) showToast(scan.message || t('toastScanHwFailed'));
    else if (scan.verified === false) showToast(scan.message || t('changeNotVerified'));

    setDriverScanProgress(55);
    setDriverScanCurrentDevice(t('scanPhaseDrivers'));
    const [freshDrivers, freshSoftware] = await Promise.all([
      fetchRealHostDrivers(),
      fetchRealHostSoftware()
    ]);
    if (driverScanRunRef.current !== runId) return;

    const driverList = Array.isArray(freshDrivers) ? freshDrivers : [];
    const softwareList = Array.isArray(freshSoftware) ? freshSoftware : [];
    setDrivers(driverList);
    setSoftware(toSoftwareItems(softwareList, t('softwareSystemCategory')));

    // Ni dispositivos ni paquetes traen estado de actualización: el host solo
    // informa la versión instalada (y, en drivers, la firma del catálogo), así
    // que el resumen no puede contar "al día" ni "verificados".
    const whqlCount = driverList.filter((d) => d.signature === 'whql').length;
    const totalScanned = driverList.length + softwareList.length;

    setIsScanningDrivers(false);
    setDriverScanProgress(100);
    setDriverScanCurrentDevice('');
    setDriverScanResults({
      scannedCount: totalScanned,
      driverCount: driverList.length,
      whqlCount,
      softwareCount: softwareList.length,
      lastScanTime: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
    });
    if (soundBeepEnabled) soundEffects.actionSuccess();
    showToast(
      t('toastDriverScanDone')
        .replace('{drivers}', String(driverList.length))
        .replace('{software}', String(softwareList.length))
    );
  }, [soundBeepEnabled, showToast, t]);

  const verifySingleDriver = useCallback(async (id: string) => {
    if (soundBeepEnabled) soundEffects.scanTick();
    const driver = drivers.find((d) => d.id === id);
    if (!driver) {
      showToast(t('toastDriverNotFound'));
      return;
    }
    if (driver.signature === 'whql') {
      showToast(
        t('toastDriverWhql')
          .replace('{name}', driver.name)
          .replace('{signer}', driver.signerName || t('drvSignerUnknown'))
          .replace('{version}', driver.currentVersion)
      );
    } else if (driver.signature === 'vendor') {
      showToast(
        t('toastDriverVendor')
          .replace('{name}', driver.name)
          .replace('{signer}', driver.signerName || t('signerThirdParty'))
      );
    } else if (driver.signature === 'unsigned') {
      showToast(t('toastDriverUnsigned').replace('{name}', driver.name));
    } else {
      showToast(t('toastDriverUnverifiable').replace('{name}', driver.name));
    }
    if (soundBeepEnabled) soundEffects.actionSuccess();
  }, [soundBeepEnabled, showToast, drivers, t]);

  const verifySingleSoftware = useCallback(async (id: string) => {
    if (soundBeepEnabled) soundEffects.scanTick();
    showToast(t('toastSoftwareVerifyUnavailable'));
  }, [soundBeepEnabled, showToast, t]);

  const openExternalUrl = async (url: string) => {
    const electronAPI = window.electronAPI;
    if (electronAPI && typeof electronAPI.openExternal === 'function') {
      try { await electronAPI.openExternal(url); } catch { /* ignore */ }
    } else {
      window.open(url, '_blank');
    }
  };

  const updateSingleDriver = async (id: string) => {
    if (soundBeepEnabled) soundEffects.scanTick();
    showToast(t('toastDriverUpdateManaged'));
    await openExternalUrl('ms-settings:windowsupdate');
    if (soundBeepEnabled) soundEffects.actionSuccess();
  };

  const updateAllDrivers = async () => {
    if (soundBeepEnabled) soundEffects.scanTick();
    showToast(t('toastOpeningWinUpdate'));
    await openExternalUrl('ms-settings:windowsupdate');
    if (soundBeepEnabled) soundEffects.actionSuccess();
  };

  const updateSingleSoftware = (id: string) => {
    if (soundBeepEnabled) soundEffects.scanTick();
    showToast(t('toastSoftwareUpdateManual'));
  };

  const updateAllSoftware = () => {
    if (soundBeepEnabled) soundEffects.scanTick();
    showToast(t('toastSoftwareUpdateManualAll'));
  };

  const toggleRegistryItem = (id: string) => {
    if (soundBeepEnabled) soundEffects.navClick();
    setRegistryItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item))
    );
  };

  const toggleAllRegistryItems = (selected: boolean) => {
    if (soundBeepEnabled) soundEffects.navClick();
    setRegistryItems((prev) => prev.map((item) => ({ ...item, selected })));
  };

  const fixSelectedRegistryItems = async () => {
    const selectedItems = registryItems.filter((i) => i.selected && !i.isFixed);
    if (selectedItems.length === 0) {
      showToast(t('toastRegistryNothing'));
      return;
    }

    showToast(t('toastRegistryFixing').replace('{count}', String(selectedItems.length)));

    const results: ActionResult[] = [];
    for (const item of selectedItems) {
      results.push(
        await executeRealFixRegistry({
          key: item.keyPath,
          valueName: item.valueName,
          id: item.id
        })
      );
    }

    // Only the entries whose deletion actually succeeded are marked as fixed.
    const { succeeded, failed } = partitionByResult(selectedItems, results);
    const fixedIds = new Set(succeeded.map((item) => item.id));

    if (fixedIds.size > 0) {
      setRegistryItems((prev) =>
        prev.map((item) => (fixedIds.has(item.id) ? { ...item, isFixed: true } : item))
      );
      setTotalIssuesRepaired((prev) => prev + fixedIds.size);
    }

    if (failed.length > 0) {
      showToast(
        t('toastRegistryPartial')
          .replace('{ok}', String(succeeded.length))
          .replace('{total}', String(selectedItems.length))
          .replace('{failed}', String(failed.length))
          .replace('{message}', failed[0].message)
      );
    } else {
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast(t('toastRegistryFixed').replace('{count}', String(succeeded.length)));
    }
  };

  const openSystemRestore = async () => {
    if (soundBeepEnabled) soundEffects.scanTick();
    const electronAPI = window.electronAPI;
    if (electronAPI && typeof electronAPI.openSystemRestore === 'function') {
      try {
        const res = await electronAPI.openSystemRestore();
        if (res && res.success) {
          showToast(t('toastRestoreOpened'));
        } else if (res && 'errorKey' in res && typeof res.errorKey === 'string') {
          showToast(t(res.errorKey));
        } else {
          showToast(res?.error || t('toastRestoreFailed'));
        }
      } catch {
        showToast(t('toastRestoreFailed'));
      }
    } else {
      showToast(t('toastRestoreManual'));
    }
    if (soundBeepEnabled) soundEffects.actionSuccess();
  };

  // (defragRegistry eliminado: no existe "desfragmentar registro" en Windows moderno)
  const _defragRegistry_unused = () => {};

  const killProcess = async (pid: number) => {
    const proc = processes.find((p) => p.pid === pid);
    if (soundBeepEnabled) soundEffects.scanFound();
    showToast(t('toastKilling').replace('{pid}', String(pid)));

    const result = await executeRealKillProcess(pid);

    // Only mutate the list when the process really died.
    if (!result.success) {
      showToast(result.message || t('toastKillFailed').replace('{name}', proc?.name || 'PID ' + pid));
      return;
    }

    setProcesses((prev) => prev.filter((p) => p.pid !== pid));

    const run: AuditTextRecord = {
      kind: 'process',
      name: proc?.name || 'PID ' + pid,
      pid,
      memoryMb: proc?.memoryMb || 0,
      message: hostMessageRef(result.message, result.messageKey, result.messageParams)
    };
    const newLog: AuditLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      category: 'Optimization',
      ...buildAuditTexts(run, t),
      run
    };
    setAuditLogs((prev) => [newLog, ...prev]);
    showToast(result.message || t('toastKilled').replace('{name}', proc?.name || String(pid)));
  };

  const purgeRamNow = async () => {
    setIsPurgingRam(true);
    if (soundBeepEnabled) soundEffects.scanTick();

    const beforeHost = await fetchRealHostInfo();
    const [res, hostPurge] = await Promise.all([
      executeRealPurge(),
      executeRealHostMemoryPurge()
    ]);
    // La RAM de después se relee del host: restarle los MB purgados al número
    // que mostraba la UI era una cuenta que nadie midió.
    const afterHost = await fetchRealHostInfo();

    setIsPurgingRam(false);

    const summary = summarizeRamPurge({ purge: res, hostPurge, beforeHost, afterHost });
    const afterGb = summary.afterRamUsedGb;

    // The gauge belongs to the sampler, which re-reads the host every few
    // seconds. This run used to write its own "after" value here, and when that
    // one-off read was off (or the window was hidden, which pauses the sampler)
    // the wrong number stayed on screen until a reload. The before/after of this
    // run goes in the toast and the audit log instead.

    const ramLine =
      afterGb === null
        ? t('auditRamAfterUnread')
        : t('auditRamLine')
            .replace('{before}', summary.beforeRamUsedGb === null ? t('measurementUnavailable') : String(summary.beforeRamUsedGb))
            .replace('{beforePct}', summary.beforeRamPct === null ? t('measurementUnavailable') : String(summary.beforeRamPct))
            .replace('{after}', String(afterGb))
            .replace('{afterPct}', summary.afterRamPct === null ? t('measurementUnavailable') : String(summary.afterRamPct));

    const run: AuditTextRecord = {
      kind: 'ramPurge',
      purge: res,
      hostPurge,
      beforeHost,
      afterHost
    };
    const newLog: AuditLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      category: 'Optimization',
      ...buildAuditTexts(run, t),
      run
    };
    setAuditLogs((prev) => [newLog, ...prev]);

    if (summary.success) {
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast(
        t('toastRamPurge')
          .replace('{free}', String(summary.freedMb))
          .replace('{ram}', ramLine)
      );
    } else {
      showToast(
        incompleteRunMessage(t('runRamSubject'), summary.applied.length, summary.failed, {
          template: t('runIncompleteTemplate'),
          one: t('actionsOne'),
          many: t('actionsMany')
        })
      );
    }
  };

  const toggleStartupItem = async (id: string) => {
    if (soundBeepEnabled) soundEffects.navClick();
    const item = startupItems.find((s) => s.id === id);
    if (!item) return;

    const newEnabled = !item.enabled;
    const result = await executeRealToggleStartup({
      id: item.id,
      enabled: newEnabled,
      regKey: (item as { regKey?: string }).regKey,
      valueName: (item as { valueName?: string }).valueName
    });

    // The backend refuses some transitions (e.g. re-enabling); never show the
    // new state unless it was really applied.
    if (!result.success) {
      showToast(
        result.message ||
          t(newEnabled ? 'toastStartupFailedEnable' : 'toastStartupFailedDisable').replace('{name}', item.name)
      );
      return;
    }

    // The change ran but the state could not be read back: report that and
    // leave the list as it is, instead of showing a state nobody confirmed.
    if (result.verified === false) {
      showToast(result.message || t('changeNotVerified'));
      return;
    }

    setStartupItems((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: newEnabled } : s))
    );
    showToast(
      t(newEnabled ? 'toastStartupEnabled' : 'toastStartupDisabled').replace('{name}', item.name)
    );
  };

  // `setStartupDelay` y `autoOptimizeStartup` se eliminaron: solo mutaban estado
  // local y avisaban que el inicio quedó "optimizado". Retrasar una entrada
  // requiere escribir DelayedAutostart / StartupApproved en el registro, que no
  // está implementado; mostrar un selector que no aplica nada era otra mentira.

  const uninstallApp = async (id: string) => {
    const app = installedApps.find((a) => a.id === id);
    if (!app) return;

    if (soundBeepEnabled) soundEffects.scanFound();
    showToast(t('toastUninstallStarting').replace('{name}', app.name));

    const result = await executeRealUninstallApp({
      uninstallString: app.uninstallString,
      isUwp: app.isUwp,
      packageName: app.packageName,
      id: app.id
    });

    if (!result.success) {
      showToast(result.message || t('toastUninstallLaunchFailed').replace('{name}', app.name));
      return;
    }

    // The removal ran but Windows did not hand back the package list: say it
    // stays unverified and leave the row, instead of claiming it was removed.
    if (result.verified === false) {
      showToast(result.message || t('changeNotVerified'));
      return;
    }

    // The uninstaller ran, but that is not proof the app is gone: re-read the
    // host inventory and remove this row only if the host no longer lists it.
    const inventory = await readHostInventory();
    // A failed Store read leaves a Store app's removal unverified.
    const hostIds = uninstallHostIds(inventory, [app]);
    const { confirmedRemoved, stillInstalled } = verifyUninstallOutcome([app.id], hostIds);

    if (stillInstalled === null) {
      showToast(
        t('toastUninstallUnread')
          .replace('{message}', result.message)
          .replace('{name}', app.name)
      );
    } else if (stillInstalled.length > 0) {
      showToast(t('toastUninstallStillInstalled').replace('{name}', app.name));
    } else if (confirmedRemoved.length > 0) {
      // Only this row leaves the list; the rest comes from the host read above,
      // so an unrelated entry can never disappear because of it.
      setInstalledApps((prev) => prev.filter((item) => item.id !== app.id));
      setSoftware((prev) => prev.filter((item) => item.id !== app.id));
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast(t('toastUninstalled').replace('{name}', app.name));
    }
  };

  const batchUninstall = async (ids: string[]) => {
    if (soundBeepEnabled) soundEffects.scanFound();
    const apps = ids
      .map((id) => installedApps.find((a) => a.id === id))
      .filter((app): app is InstalledAppItem => Boolean(app));

    if (apps.length === 0) {
      showToast(t('toastUninstallNothing'));
      return;
    }

    showToast(t('toastBatchUninstallStarting').replace('{count}', String(apps.length)));

    const results: ActionResult[] = [];
    for (const app of apps) {
      results.push(
        await executeRealUninstallApp({
          uninstallString: app.uninstallString,
          isUwp: app.isUwp,
          packageName: app.packageName,
          id: app.id
        })
      );
    }

    // An uninstaller that ran is not an app that left: only the host inventory
    // decides, and apps it still lists stay in the list.
    const { succeeded, failed } = partitionByResult(apps, results);
    const attemptedIds = succeeded.map((app) => app.id);
    const inventory = attemptedIds.length > 0 ? await readHostInventory() : null;
    // A failed Store read leaves the removal of any Store package unverified.
    const hostIds = uninstallHostIds(inventory, succeeded);
    const { confirmedRemoved, stillInstalled } = verifyUninstallOutcome(attemptedIds, hostIds);

    if (confirmedRemoved.length > 0) {
      const removed = new Set(confirmedRemoved);
      setInstalledApps((prev) => prev.filter((item) => !removed.has(item.id)));
      setSoftware((prev) => prev.filter((item) => !removed.has(item.id)));
    }

    const summary: string[] = [];
    if (confirmedRemoved.length > 0) {
      summary.push(t('toastBatchRemoved').replace('{count}', String(confirmedRemoved.length)));
    }
    if (stillInstalled && stillInstalled.length > 0) {
      summary.push(t('toastBatchStill').replace('{count}', String(stillInstalled.length)));
    }
    if (failed.length > 0) {
      summary.push(
        t('toastBatchFailed')
          .replace('{count}', String(failed.length))
          .replace('{message}', failed[0].message)
      );
    }
    if (stillInstalled === null && succeeded.length > 0) {
      summary.push(t('toastBatchUnread'));
    }

    if (confirmedRemoved.length > 0 && soundBeepEnabled) soundEffects.actionSuccess();
    showToast(summary.length > 0 ? summary.join(' · ') : t('toastNoChanges'));
  };

  // (createRestorePoint/rollbackRestorePoint/deleteRestorePoint eliminados: usar openSystemRestore)

  const flushDnsCache = async () => {
    if (soundBeepEnabled) soundEffects.scanTick();
    showToast(t('toastDnsPurging'));
    const res = await executeRealFlushDns();
    if (!res.success) {
      showToast(res.message || t('hostDnsFailed'));
      return;
    }
    if (soundBeepEnabled) soundEffects.actionSuccess();
    showToast(res.message || t('hostDnsDone'));

    const run: AuditTextRecord = {
      kind: 'dns',
      message: hostMessageRef(res.message, res.messageKey, res.messageParams)
    };
    const newLog: AuditLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      category: 'Optimization',
      ...buildAuditTexts(run, t),
      run
    };
    setAuditLogs((prev) => [newLog, ...prev]);
  };

  const optimizeTcpStack = async () => {
    if (soundBeepEnabled) soundEffects.scanTick();
    showToast(t('toastTcpTuning'));
    const res = await executeRealOptimizeTcp();
    if (!res.success) {
      showToast(res.message || t('hostTcpFailed'));
      return;
    }
    if (soundBeepEnabled) soundEffects.actionSuccess();
    showToast(res.message || t('hostTcpDone'));

    const run: AuditTextRecord = {
      kind: 'tcp',
      message: hostMessageRef(res.message, res.messageKey, res.messageParams)
    };
    const newLog: AuditLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      category: 'Optimization',
      ...buildAuditTexts(run, t),
      run
    };
    setAuditLogs((prev) => [newLog, ...prev]);
  };

  return (
    <SystemContext.Provider
      value={{
        activeTab: activeTabState,
        setActiveTab,
        boostProfile,
        setBoostProfile,
        powerProfiles,
        activePowerPlan,
        telemetry,
        healthScore,
        lastOptimizationDate,
        isAdmin,
        totalPurgeFreedMb,
        totalCleanFreedMb,
        totalIssuesRepaired,
        realReport,
        hostInfo,
        refreshRealHardwareReport,
        isInspectingHardware,
        isInventoryLoading,
        inventoryReady,
        storeAppsPending,
        storeAppsUnreadable,
        refreshProcesses,
        isRefreshingProcesses,
        probeAudio,
        isProbingAudio,
        isSupportedOS,
        isRealHardwareDetected,
        isDesktopEnvironment,
        hasCheckedSystem,
        hostPhase,
        hostError,
        crtTheme,
        setCrtTheme,
        language,
        setLanguage,
        t,
        soundBeepEnabled,
        setSoundBeepEnabled,
        theme,
        setTheme,
        exportConfig,
        importConfig,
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
        drivers,
        software,
        driverPlatform,
        setDriverPlatform,
        isScanningDrivers,
        driverScanProgress,
        driverScanCurrentDevice,
        driverScanResults,
        startManualDriverScan,
        cancelDriverScan,
        verifySingleDriver,
        verifySingleSoftware,
        updateSingleDriver,
        updateAllDrivers,
        updateSingleSoftware,
        updateAllSoftware,
        registryItems,
        toggleRegistryItem,
        toggleAllRegistryItems,
        fixSelectedRegistryItems,
        openSystemRestore,
        // isDefraggingRegistry removed
        processes,
        killProcess,
        purgeRamNow,
        isPurgingRam,
        startupItems,
        toggleStartupItem,
        installedApps,
        uninstallApp,
        batchUninstall,
        refreshInstalledApps,
        // restorePoints removed
        // createRestorePoint/rollbackRestorePoint/deleteRestorePoint removed
        auditLogs,
        flushDnsCache,
        optimizeTcpStack,
        toolkitStatusMessage,
        toastMessage,
        showToast,
        isSidebarCollapsed,
        toggleSidebarCollapse,
        telemetryAlertsEnabled,
        setTelemetryAlertsEnabled,
        telemetryAlertThreshold,
        setTelemetryAlertThreshold,
        desktopNotifPermission,
        requestDesktopNotificationPermission
      }}
    >
      {children}
    </SystemContext.Provider>
  );
};

export const useSystem = (): SystemContextType => {
  const context = useContext(SystemContext);
  if (!context) {
    throw new Error('useSystem must be used within a SystemProvider');
  }
  return context;
};

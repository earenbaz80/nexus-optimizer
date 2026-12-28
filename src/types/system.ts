import type { AuditTextRecord } from '../shared/auditLog';

export interface ElectronAPI {
  isElectron?: boolean;
  minimize?: () => void;
  maximize?: () => void;
  close?: () => void;
  focusWindow?: () => void;
  getVersion?: () => Promise<string>;
  isPackaged?: () => Promise<boolean>;
  /** Base URL of the API the shell started, e.g. http://127.0.0.1:53124 */
  getApiBase?: () => Promise<string | null>;
  /** Per-process token the local API expects in the X-Nexus-Token header. */
  getApiToken?: () => Promise<string | null>;
  getElevation?: () => Promise<{ isAdmin: boolean; canElevate: boolean } | null>;
  setMenuLabels?: (labels: Record<string, string>) => void;
  getSystemInfo?: () => Promise<any>;
  getInstalledApps?: () => Promise<any[]>;
  getRegisteredApps?: () => Promise<any[]>;
  getStoreApps?: () => Promise<any[] | null>;
  getDrivers?: () => Promise<any[]>;
  getRegistryIssues?: () => Promise<any[]>;
  getStartupItems?: () => Promise<any[]>;
  getProcesses?: () => Promise<any[]>;
  getDisks?: () => Promise<any[]>;
  purgeRam?: () => Promise<any>;
  killProcess?: (pid: number) => Promise<any>;
  uninstallApp?: (data: any) => Promise<any>;
  fixRegistryItem?: (data: any) => Promise<any>;
  toggleStartupItem?: (data: any) => Promise<any>;
  runSystemClean?: (targets: string[]) => Promise<any>;
  runCommand?: (commandId: string) => Promise<any>;
  flushDns?: () => Promise<any>;
  tuneTcp?: () => Promise<any>;
  scanDriversNative?: () => Promise<any>;
  openSystemRestore?: () => Promise<any>;
  openExternal?: (url: string) => Promise<any>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export type NavigationTab = 
  | 'dashboard'
  | 'drivers'
  | 'registry'
  | 'monitor'
  | 'uninstaller'
  | 'startup'
  | 'toolkit'
  | 'settings'
  | 'tweaks'
  | 'wintools'
  | 'appinstaller'
  | 'presets'
  | 'services'
  | 'winupdate'
  | 'advanced';

export type BoostProfile = 'balanced' | 'gaming' | 'performance' | 'eco' | 'work';

export interface ScanCategory {
  id: string;
  name: string;
  description: string;
  count: number;
  sizeMb: number;
  measured: boolean;
  status: 'idle' | 'scanning' | 'found' | 'fixing' | 'clean';
  selected: boolean;
  severity: 'low' | 'medium' | 'high' | 'critical';
  details: string[];
}

/**
 * A device driver as the host reports it. Only installed facts live here: the
 * host never says which version is available, so there is no `latestVersion`,
 * no update status and no package size to show.
 */
export interface DriverItem {
  id: string;
  name: string;
  deviceCategory: 'GPU' | 'CPU' | 'Audio' | 'Network' | 'Chipset' | 'Storage' | 'Peripheral' | 'Bluetooth';
  hardwareId: string;
  /** Version of the package installed on the device. */
  currentVersion: string;
  /** Date the host reports for the installed package; not an update check. */
  releaseDate: string;
  /**
   * Signature state read from the driver catalog: `whql` only with a valid
   * catalog signed by the Windows Hardware Compatibility publisher;
   * `unverified` means no catalog could be read (it is not "unsigned").
   */
  signature: 'whql' | 'vendor' | 'unsigned' | 'unverified';
  /** Common name of the catalog signer; null when there is no signature to read. */
  signerName?: string | null;
}

/**
 * Installed software as the host lists it. The host reports the installed
 * package only: there is no available version, no update state and no
 * severity, so none of them is claimed here.
 */
export interface SoftwareItem {
  id: string;
  name: string;
  publisher: string;
  /** Host label for the package kind ("Aplicación de Escritorio", "Windows App"…). */
  category: string;
  /** Version installed on the machine. */
  currentVersion: string;
  /** Installed size in MB; null when the host does not report it. */
  sizeMb: number | null;
}

export interface RegistryItem {
  id: string;
  /** Label the host reports for this entry. */
  category: string;
  keyPath: string;
  valueName: string;
  issueDescription: string;
  /** Only the grade the host reported; null when it did not grade the item. */
  severity: 'high' | 'medium' | 'low' | null;
  selected: boolean;
  isFixed: boolean;
}

export interface ProcessItem {
  pid: number;
  name: string;
  category: 'App' | 'Background Service' | 'System';
  cpuPercentage: number | null;
  memoryMb: number | null;
  /** Measured from the host's per-process IO counters; null when unreadable. */
  diskMbps: number | null;
  /** No per-process network counter exists without ETW/eBPF: always null. */
  networkKbps: number | null;
  /** Base priority reported by the host; null when it was not reported. */
  priority: 'Realtime' | 'High' | 'Normal' | 'Low' | null;
  isSystem: boolean;
  /** Thread count reported by the host; null when it was not reported. */
  threads: number | null;
}

export interface StartupItem {
  id: string;
  name: string;
  publisher: string;
  location: string;
  category: 'Startup App' | 'Background Service' | 'Scheduled Task' | 'Browser Helper';
  enabled: boolean;
  // Sin `impact`, `bootDelayMs` ni `recommendation`: el host no informa el
  // costo de cada entrada de arranque, y el impacto que se mostraba era un
  // literal por hive (High para HKLM, Medium para HKCU), no una medición.
}

export interface InstalledAppItem {
  id: string;
  name: string;
  publisher: string;
  installDate: string;
  sizeMb: number | null;
  version: string;
  uninstallString?: string;
  isUwp?: boolean;
  packageName?: string;
  isBloatware: boolean;
  /** Usage frequency is not measured by the host, so it is absent, not "Daily". */
  frequency?: 'Frequently' | 'Rarely' | 'Never' | 'Daily';
  residualFiles: string[];
  residualRegistry: string[];
  uninstallStatus: 'idle' | 'uninstalling' | 'scanning_residuals' | 'cleaned';
}

export interface RestorePoint {
  id: string;
  title: string;
  timestamp: string;
  type: 'Automatic' | 'Manual' | 'Pre-Driver' | 'Pre-Registry' | 'Pre-Clean';
  sizeMb: number;
  status: 'active' | 'restoring' | 'restored';
}

export interface AuditLog {
  id: string;
  timestamp: string;
  category: 'Optimization' | 'Driver' | 'Registry' | 'Uninstaller' | 'Startup' | 'Security';
  action: string;
  details: string;
  purgeFreedMb?: number | null;
  cleanFreedMb?: number | null;
  freedSpaceMb?: number;
  itemsRepaired?: number;
  /** What the texts were built from, so a language change can rebuild them. */
  run?: AuditTextRecord;
}

export interface TelemetryPoint {
  timeOffset: number;
  label: string;
  /** null when no measurement had arrived for that sample: 0 would read as a fall. */
  cpu: number | null;
  /** null when no measurement had arrived for that sample. */
  ram: number | null;
  /** null when the host did not report disk throughput for that sample. */
  disk: number | null;
  net: number | null;
  diskRead?: number;
  diskWrite?: number;
  netDown?: number;
  netUp?: number;
}

export interface RealCpuDetailed {
  vendor: string | null;
  modelName: string | null;
  family: string | null;
  model: string | null;
  stepping: string | null;
  cores: number | null;
  threads: number | null;
  mhz: number | null;
  ghz: string | null;
  cacheKb: number | null;
  cacheMb: number | null;
  bogomips: number | null;
  clflushBytes: number | null;
  addressSizes: string | null;
  virtualization: string | null;
  virtualizationEnabled: boolean | null;
  keyInstructions: string[] | null;
  allFlagsCount: number | null;
  architecture: string | null;
}

export interface RealRamDetailed {
  ramType: string | null;
  channels: number | null;
  totalBytes: number;
  totalKb: number;
  totalMb: number;
  totalGb: number;
  freeMb: number;
  availableMb: number;
  usedMb: number;
  usedPercentage: number;
  /** Linux-only readings; null on Windows, where there is nothing to read. */
  cachedMb: number | null;
  buffersMb: number | null;
  activeMb: number | null;
  inactiveMb: number | null;
  sharedMb: number | null;
  swapTotalMb: number;
  swapFreeMb: number;
  /** Page size read from the OS; null when it could not be read. */
  pageSizeBytes: number | null;
  pageSizeKb: number | null;
  /** Module bus width is not read anywhere, so it stays null. */
  busWidth: string | null;
  architecture: string | null;
  allocator: string | null;
}

export interface RealGpuDetailed {
  name: string | null;
  vendor: string | null;
  driverVersion: string | null;
  vramMb: number | null;
  vramGb: number | null;
  refreshRateHz: number | null;
  clockMhz?: number | null;
}

export interface TelemetryData {
  /** null until the host reports CPU usage: 0 would be a reading, not a gap. */
  cpuTotal: number | null;
  cpuCores: number[];
  cpuTemp: number | null;
  ramUsedGb: number;
  ramTotalGb: number;
  /** null until a probe reports memory use: 0 would be a reading, not a gap. */
  ramPercentage: number | null;
  /** null until the host reports disk throughput. */
  diskReadMbps: number | null;
  diskWriteMbps: number | null;
  diskPercentage: number | null;
  gpuUsage: number;
  gpuTemp: number | null;
  gpuMemoryUsedGb: number;
  gpuMemoryTotalGb: number;
  /** Measured throughput of the host interfaces; null when it was not sampled. */
  netDownMbps: number | null;
  netUpMbps: number | null;
  historyTimeSeries: TelemetryPoint[];
  history: {
    cpu: number[];
    ram: number[];
    disk: number[];
    /** null when the ping did not answer; it is not zero milliseconds. */
    net: (number | null)[];
    /** GPU temperature in °C per sample; null when the host has no sensor. */
    gpuTemp?: (number | null)[];
  };
  cpuDetails?: RealCpuDetailed;
  ramDetails?: RealRamDetailed;
  gpuDetails?: RealGpuDetailed;
}

export interface ElectronAPI {
  isElectron?: boolean;
  minimize?: () => void;
  maximize?: () => void;
  close?: () => void;
  getVersion?: () => Promise<string>;
  isPackaged?: () => Promise<boolean>;
  /** Base URL of the API the shell started, e.g. http://127.0.0.1:53124 */
  getApiBase?: () => Promise<string | null>;
  getElevation?: () => Promise<{ isAdmin: boolean; canElevate: boolean } | null>;
  getSystemInfo?: () => Promise<any>;
  getInstalledApps?: () => Promise<any[]>;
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
  | 'winupdate';

export type BoostProfile = 'balanced' | 'gaming' | 'performance' | 'eco' | 'work';

export interface ScanCategory {
  id: string;
  name: string;
  description: string;
  count: number;
  sizeMb: number;
  status: 'idle' | 'scanning' | 'found' | 'fixing' | 'clean';
  selected: boolean;
  severity: 'low' | 'medium' | 'high' | 'critical';
  details: string[];
}

export interface DriverItem {
  id: string;
  name: string;
  deviceCategory: 'GPU' | 'CPU' | 'Audio' | 'Network' | 'Chipset' | 'Storage' | 'Peripheral' | 'Bluetooth';
  hardwareId: string;
  currentVersion: string;
  latestVersion: string;
  releaseDate: string;
  sizeMb: number;
  whqlCertified: boolean;
  severity: 'critical' | 'recommended' | 'optional';
  status: 'outdated' | 'downloading' | 'installing' | 'updated' | 'ignored';
  progress?: number;
  downloadSpeed?: string;
}

export interface SoftwareItem {
  id: string;
  name: string;
  publisher: string;
  category: 'Browser' | 'Development' | 'Utility' | 'Media' | 'Security' | 'Productivity';
  currentVersion: string;
  latestVersion: string;
  sizeMb: number;
  releaseNotes: string;
  vulnerabilitiesFixed: number;
  status: 'outdated' | 'downloading' | 'installing' | 'updated' | 'ignored';
  progress?: number;
}

export interface RegistryItem {
  id: string;
  category: 'Missing DLL' | 'ActiveX / COM' | 'Invalid File Extension' | 'Startup Reference' | 'MUI Cache' | 'Application Path' | 'Help File';
  keyPath: string;
  valueName: string;
  issueDescription: string;
  severity: 'high' | 'medium' | 'low';
  selected: boolean;
  isFixed: boolean;
}

export interface ProcessItem {
  pid: number;
  name: string;
  category: 'App' | 'Background Service' | 'System';
  cpuPercentage: number;
  memoryMb: number;
  diskMbps: number;
  networkKbps: number;
  priority: 'Realtime' | 'High' | 'Normal' | 'Low';
  isSystem: boolean;
  threads: number;
}

export interface StartupItem {
  id: string;
  name: string;
  publisher: string;
  location: string;
  category: 'Startup App' | 'Background Service' | 'Scheduled Task' | 'Browser Helper';
  impact: 'High' | 'Medium' | 'Low' | 'Negligible';
  bootDelayMs: number;
  enabled: boolean;
  isDelayed: boolean;
  delaySeconds: number;
  recommendation: 'Disable' | 'Delay' | 'Keep Enabled';
}

export interface InstalledAppItem {
  id: string;
  name: string;
  publisher: string;
  installDate: string;
  sizeMb: number;
  version: string;
  uninstallString?: string;
  isUwp?: boolean;
  packageName?: string;
  isBloatware: boolean;
  frequency: 'Frequently' | 'Rarely' | 'Never' | 'Daily';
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
  freedSpaceMb?: number;
  itemsRepaired?: number;
}

export interface TelemetryPoint {
  timeOffset: number;
  label: string;
  cpu: number;
  ram: number;
  disk: number;
  net: number | null;
  diskRead?: number;
  diskWrite?: number;
  netDown?: number;
  netUp?: number;
}

export interface RealCpuDetailed {
  vendor: string;
  modelName: string;
  family: string;
  model: string;
  stepping: string;
  cores: number;
  threads: number;
  mhz: number;
  ghz: string;
  cacheKb: number;
  cacheMb: number;
  bogomips: number;
  clflushBytes: number;
  addressSizes: string;
  virtualization: string;
  keyInstructions: string[];
  allFlagsCount: number;
  architecture: string;
}

export interface RealRamDetailed {
  ramType: string;
  totalBytes: number;
  totalKb: number;
  totalMb: number;
  totalGb: number;
  freeMb: number;
  availableMb: number;
  usedMb: number;
  usedPercentage: number;
  cachedMb: number;
  buffersMb: number;
  activeMb: number;
  inactiveMb: number;
  sharedMb: number;
  swapTotalMb: number;
  swapFreeMb: number;
  pageSizeBytes: number;
  pageSizeKb: number;
  busWidth: string;
  architecture: string;
  allocator: string;
}

export interface RealGpuDetailed {
  name: string;
  vendor: string;
  driverVersion: string;
  vramMb: number;
  vramGb: number;
  refreshRateHz: number;
  clockMhz?: number;
}

export interface TelemetryData {
  cpuTotal: number;
  cpuCores: number[];
  cpuTemp: number | null;
  ramUsedGb: number;
  ramTotalGb: number;
  ramPercentage: number;
  diskReadMbps: number;
  diskWriteMbps: number;
  diskPercentage: number;
  gpuUsage: number;
  gpuTemp: number | null;
  gpuMemoryUsedGb: number;
  gpuMemoryTotalGb: number;
  netDownMbps: number;
  netUpMbps: number;
  historyTimeSeries: TelemetryPoint[];
  history: {
    cpu: number[];
    ram: number[];
    disk: number[];
    /** null when the ping did not answer; it is not zero milliseconds. */
    net: (number | null)[];
  };
  cpuDetails?: RealCpuDetailed;
  ramDetails?: RealRamDetailed;
  gpuDetails?: RealGpuDetailed;
}

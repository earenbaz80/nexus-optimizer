/**
 * Real System Engine for Nexus Optimizer
 * 100% REAL browser, device and host telemetry.
 * Zero simulated data.
 */

import { RealCpuDetailed, RealRamDetailed, RealGpuDetailed } from '../types/system';
import { translateStored } from '../i18n/translations';
import { hostText, type HostMessage } from '../shared/hostMessages';

export interface RealStorageAudit {
  /** Null when the browser did not report navigator.storage.estimate(). */
  quotaBytes: number | null;
  usedBytes: number | null;
  quotaMb: number | null;
  /** Real bytes: the browser estimate, or the sum of the readable containers. */
  usedMb: number;
  /** Null when the quota is unknown; 0 means a measured zero. */
  percentageUsed: number | null;
  cacheStorageKeys: string[];
  cacheEntriesCount: number;
  /** Undefined when no cache response could be read: never an estimate. */
  cacheStorageBytes: number | undefined;
  localStorageKeysCount: number;
  localStorageBytes: number;
  sessionStorageKeysCount: number;
  sessionStorageBytes: number;
  resourceEntriesCount: number;
  /** Undefined when the timing entries expose no size (cross-origin without TAO). */
  resourceTransferBytes: number | undefined;
  /** True only when usedBytes is the browser figure, not a container sum. */
  usedEstimated: boolean;
}

export interface RealHostInfo {
  platform: string;
  isSupported: boolean;
  type: string;
  release: string;
  arch: string;
  distro: string;
  hostname: string;
  uptimeSec: number;
  totalMemMb: number;
  freeMemMb: number;
  usedMemMb: number;
  memPercentage: number;
  cpuModel: string;
  cpuSpeedMhz: number;
  cpuCoresCount: number;
  cpuUsagePercent?: number;
  cpuCoresUsage?: number[];
  cpuTemp?: number;
  /** GPU temperature in °C read from the host, or null without a sensor. */
  gpuTemp?: number | null;
  loadAvg: number[];
  networkInterfaces: Record<string, any[]>;
  cpuDetails?: RealCpuDetailed;
  ramDetails?: RealRamDetailed;
  gpuDetails?: RealGpuDetailed;
  diskStats?: {
    readMbps: number;
    writeMbps: number;
    diskTimePercent: number;
  };
  /** Real interface throughput between two host samples; null on the first read. */
  netStats?: {
    downMbps: number | null;
    upMbps: number | null;
    windowSec?: number | null;
  };
}

export type ActionResult = {
  success: boolean;
  message: string;
  /**
   * False when the action ran but the host could not be read back to confirm
   * it. The action is not a failure, and nothing was undone to "fix" it.
   */
  verified?: boolean;
  /** The host sent a key, not text: the audit log can rebuild it later. */
  messageKey?: string;
  messageParams?: Record<string, string | number>;
};

/** Text of a host message in the active language. */
function hostMessageText(message: HostMessage): string {
  return hostText(message, translateStored);
}

export interface RealHostProcess {
  pid: number;
  user: string;
  cpuPercentage: number | null;
  memoryPercentage: number | null;
  memoryMb: number | null;
  name: string;
  /** Host state of the process; null when the host does not report one. */
  status: string | null;
  threads: number | null;
  diskMbps?: number | null;
  networkKbps?: number | null;
  priority?: 'Realtime' | 'High' | 'Normal' | 'Low' | null;
  category?: 'App' | 'Background Service' | 'System';
  isSystem?: boolean;
}

export interface RealDiskPartition {
  mount: string;
  totalMb: number;
  usedMb: number;
  availMb: number;
  percentage: number;
}

/**
 * Perform a 100% REAL storage and cache audit of the client device
 */
export async function auditRealClientStorage(): Promise<RealStorageAudit> {
  // No fallback figure: no estimate means "not readable", not "1 GB".
  let quotaBytes: number | null = null;
  let usedBytes: number | null = null;

  if (navigator.storage && navigator.storage.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.quota === 'number' && estimate.quota > 0) quotaBytes = estimate.quota;
      if (typeof estimate.usage === 'number') usedBytes = estimate.usage;
    } catch (err) {
      console.warn('Storage estimate failed:', err);
    }
  }

  // 1. Inspect CacheStorage
  const cacheStorageKeys: string[] = [];
  let cacheEntriesCount = 0;
  let cacheStorageBytes: number | undefined;

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await caches.keys();
      cacheStorageKeys.push(...keys);
      for (const key of keys) {
        const cache = await caches.open(key);
        const requests = await cache.keys();
        cacheEntriesCount += requests.length;
        // The only readable size is the stored response body itself. A response
        // that cannot be read adds nothing; it never becomes a guessed 45 KB.
        for (const request of requests) {
          try {
            const response = await cache.match(request);
            if (!response) continue;
            const blob = await response.clone().blob();
            if (Number.isFinite(blob.size)) {
              cacheStorageBytes = (cacheStorageBytes ?? 0) + blob.size;
            }
          } catch {
            // Unreadable entry: skip it.
          }
        }
      }
    } catch (err) {
      console.warn('CacheStorage check failed:', err);
    }
  }

  // 2. Inspect LocalStorage
  let localStorageKeysCount = 0;
  let localStorageBytes = 0;
  try {
    localStorageKeysCount = localStorage.length;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) {
        const val = localStorage.getItem(k) || '';
        localStorageBytes += (k.length + val.length) * 2;
      }
    }
  } catch (err) {
    console.warn('LocalStorage check failed:', err);
  }

  // 3. Inspect SessionStorage
  let sessionStorageKeysCount = 0;
  let sessionStorageBytes = 0;
  try {
    sessionStorageKeysCount = sessionStorage.length;
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k) {
        const val = sessionStorage.getItem(k) || '';
        sessionStorageBytes += (k.length + val.length) * 2;
      }
    }
  } catch (err) {
    console.warn('SessionStorage check failed:', err);
  }

  // 4. Inspect Performance Resource Timing
  let resourceEntriesCount = 0;
  let resourceTransferBytes: number | undefined;
  try {
    if (typeof performance !== 'undefined' && performance.getEntriesByType) {
      const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      resourceEntriesCount = resources.length;
      for (const res of resources) {
        const bytes = res.transferSize || res.encodedBodySize;
        // A zero means the browser hid the size, not that the file was empty.
        if (Number.isFinite(bytes) && bytes > 0) {
          resourceTransferBytes = (resourceTransferBytes ?? 0) + bytes;
        }
      }
    }
  } catch (err) {
    console.warn('Resource timing failed:', err);
  }

  const readableBytes =
    (cacheStorageBytes ?? 0) + localStorageBytes + sessionStorageBytes + (resourceTransferBytes ?? 0);
  const usedBytesTotal = usedBytes ?? readableBytes;
  const usedMb = Number((usedBytesTotal / (1024 * 1024)).toFixed(2));
  const quotaMb = quotaBytes === null ? null : Number((quotaBytes / (1024 * 1024)).toFixed(1));
  const percentageUsed =
    quotaMb && quotaMb > 0 ? Number(Math.min(100, (usedMb / quotaMb) * 100).toFixed(1)) : null;

  return {
    quotaBytes,
    usedBytes,
    quotaMb,
    usedMb,
    percentageUsed,
    cacheStorageKeys,
    cacheEntriesCount,
    cacheStorageBytes,
    localStorageKeysCount,
    localStorageBytes,
    sessionStorageKeysCount,
    sessionStorageBytes,
    resourceEntriesCount,
    resourceTransferBytes,
    // True only when the figure was built from readable bytes: a real
    // estimate says so, and the exact quota does not.
    usedEstimated: usedBytes === null
  };
}

/**
 * Execute real cache purging and memory garbage collection cycle
 */
export async function executeRealPurge(): Promise<{
  success: boolean;
  freedMb: number;
  /** i18n key for the failure when the heap could not be measured. */
  reason?: string;
  details: HostMessage[];
}> {
  const details: HostMessage[] = [];
  const readHeapBytes = (): number | null => {
    const value = (performance as { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  };
  const initialBytes = readHeapBytes();

  // 1. Purge CacheStorage entries
  let deletedCachesCount = 0;
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await caches.keys();
      for (const key of keys) {
        if (key.includes('runtime') || key.includes('google-fonts') || key.includes('temp')) {
          await caches.delete(key);
          deletedCachesCount++;
        }
      }
      details.push({ key: 'hostPurgeCacheDetail', params: { count: deletedCachesCount } });
    } catch (err) {
      console.warn('Error clearing caches:', err);
    }
  }

  // 2. Clear SessionStorage temporary keys
  try {
    const sessionKeysToClear = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith('temp_') || k.startsWith('cache_') || k.includes('search'))) {
        sessionKeysToClear.push(k);
      }
    }
    sessionKeysToClear.forEach((k) => sessionStorage.removeItem(k));
    if (sessionKeysToClear.length > 0) {
      details.push({ key: 'hostPurgeSessionDetail', params: { count: sessionKeysToClear.length } });
    }
  } catch (err) {
    // ignore
  }

  // 3. Clear Performance buffer entries
  if (typeof performance !== 'undefined' && performance.clearResourceTimings) {
    performance.clearResourceTimings();
    details.push({ key: 'hostPurgeBufferDetail' });
  }

  await new Promise((r) => setTimeout(r, 300));

  const finalBytes = readHeapBytes();
  if (initialBytes === null || finalBytes === null) {
    details.push({ key: 'hostHeapUnmeasurable' });
    return { success: false, freedMb: 0, reason: 'hostHeapUnmeasurable', details };
  }

  // Solo cuenta como liberado lo que el heap realmente bajó; si subió, no se
  // reporta una "liberación" que no ocurrió.
  const freedMb = Number((Math.max(0, initialBytes - finalBytes) / (1024 * 1024)).toFixed(2));
  const initialMb = Number((initialBytes / (1024 * 1024)).toFixed(1));
  const finalMb = Number((finalBytes / (1024 * 1024)).toFixed(1));
  details.push({
    key: 'hostHeapLine',
    params: { initial: initialMb, final: finalMb, freed: Number(freedMb.toFixed(1)) }
  });

  return { success: true, freedMb, details };
}

let discoveredApiBase: string | null = null;
let electronApiOrigin: string | null = null;
let apiSessionToken: string | null = null;

/** Adds the Electron token only when the URL targets the Electron API origin. */
function withSessionToken(url: string, opts: RequestInit): RequestInit {
  if (!apiSessionToken || !electronApiOrigin) return opts;
  let origin = '';
  try {
    const base =
      typeof window !== 'undefined' && window.location?.href ? window.location.href : undefined;
    origin = new URL(url, base).origin;
  } catch {
    return opts;
  }
  if (origin !== electronApiOrigin) return opts;
  const headers = new Headers(opts.headers);
  headers.set('X-Nexus-Token', apiSessionToken);
  return { ...opts, headers };
}

const SESSION_RELOAD_KEY = 'nexus_session_reload';

/** The session store, or null when the browser has none or blocks it. */
function sessionStore(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/**
 * A 401 means this page has no session cookie, and the cookie comes only with
 * a navigation of the app shell. Reload once to get it. The flag in
 * sessionStorage survives that reload: if the answer is still 401, the caller
 * shows the host message instead of reloading again and again.
 */
async function handleSessionAnswer(res: Response): Promise<Response> {
  if (typeof window === 'undefined' || !res) return res;
  const store = sessionStore();
  if (res.status !== 401) {
    if (res.ok && store) {
      try {
        store.removeItem(SESSION_RELOAD_KEY);
      } catch {
        // The store refused: nothing to clear.
      }
    }
    return res;
  }

  // Only the host's own auth answer. Another app on 127.0.0.1 may also answer
  // 401 with JSON, and reloading this page for that would be wrong.
  let code = '';
  try {
    const body = (await res.clone().json()) as { code?: unknown };
    code = typeof body?.code === 'string' ? body.code : '';
  } catch {
    return res;
  }
  if (code !== 'NEXUS_AUTH_REQUIRED') return res;

  // Without a store there is no cap for the reload, so the host keeps its
  // message: reloading on every 401 would loop when cookies stay blocked.
  if (!store) return res;
  try {
    if (store.getItem(SESSION_RELOAD_KEY) === '1') return res;
    store.setItem(SESSION_RELOAD_KEY, '1');
  } catch {
    return res;
  }
  window.location.reload();
  return res;
}

async function checkJsonEndpoint(url: string, init?: RequestInit): Promise<Response | null> {
  try {
    const res = await fetch(url, init);
    const ct = res.headers.get('content-type') || '';
    // A JSON answer is this host's answer, error included: the caller shows the
    // error it carries instead of waiting for every other port to fail.
    if (ct.includes('application/json')) {
      return res;
    }
  } catch {
    // network or connection error
  }
  return null;
}

export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const normPath = path.startsWith('/') ? path : '/' + path;
  // Session cookie is required by the host API; always send it on loopback calls.
  const opts: RequestInit = { credentials: 'include', ...init };

  // 0. Inside the packaged app the shell starts the API on an ephemeral port
  //    and reports it here, so there is nothing to probe.
  if (discoveredApiBase === null && typeof window !== 'undefined' && window.electronAPI?.getApiBase) {
    try {
      const base = await window.electronAPI.getApiBase();
      if (base) {
        discoveredApiBase = base.replace(/\/$/, '');
        try {
          electronApiOrigin = new URL(discoveredApiBase).origin;
        } catch {
          electronApiOrigin = null;
        }
      }
    } catch {
      // Keep probing below: an older shell may not expose it.
    }
  }

  // The packaged shell gives the renderer a per-process token; it goes in the
  // X-Nexus-Token header and only to the Electron API origin.
  if (
    electronApiOrigin &&
    apiSessionToken === null &&
    typeof window !== 'undefined' &&
    window.electronAPI?.getApiToken
  ) {
    try {
      const token = await window.electronAPI.getApiToken();
      if (token) apiSessionToken = token;
    } catch {
      // No token: the web/server mode uses the session cookie below.
    }
  }

  // 1. If we already found the working backend base URL, use it first
  if (discoveredApiBase !== null) {
    const url = `${discoveredApiBase}${normPath}`;
    const res = await checkJsonEndpoint(url, withSessionToken(url, opts));
    if (res) return await handleSessionAnswer(res);
    discoveredApiBase = null; // reset if port changed
  }

  // 2. Try current relative origin
  const localRes = await checkJsonEndpoint(normPath, withSessionToken(normPath, opts));
  if (localRes) {
    discoveredApiBase = '';
    return await handleSessionAnswer(localRes);
  }

  // 3. Probe candidate loopback ports where server.ts could be listening
  const candidatePorts = ['3001', '3000', '3002', '3003', '3004', '8080'];
  if (typeof window !== 'undefined' && window.location.port && !candidatePorts.includes(window.location.port)) {
    candidatePorts.unshift(window.location.port);
  }

  for (const port of candidatePorts) {
    const candidateBase = `http://127.0.0.1:${port}`;
    const url = `${candidateBase}${normPath}`;
    const res = await checkJsonEndpoint(url, withSessionToken(url, opts));
    if (res) {
      discoveredApiBase = candidateBase;
      return await handleSessionAnswer(res);
    }
  }

  // Fallback to direct fetch
  return await handleSessionAnswer(await fetch(normPath, withSessionToken(normPath, opts)));
}

/**
 * Whether the process runs elevated. The server answers from its own token, so
 * this is the same answer the actions will get when they run.
 */
export async function fetchPrivileges(): Promise<{ isAdmin: boolean; canElevate: boolean } | null> {
  try {
    const res = await apiFetch('/api/system/privileges');
    if (!res.ok) return null;
    const data = await res.json();
    return { isAdmin: Boolean(data.isAdmin), canElevate: Boolean(data.canElevate) };
  } catch {
    return null;
  }
}

/**
 * Fetch real host info from electronAPI or server endpoint /api/system/info
 */
export async function fetchRealHostInfo(): Promise<RealHostInfo | null> {
  if (typeof window !== 'undefined' && window.electronAPI?.getSystemInfo) {
    try {
      const info = await window.electronAPI.getSystemInfo();
      if (info) return info;
    } catch (err) {
      console.warn('Electron getSystemInfo error:', err);
    }
  }

  try {
    const res = await apiFetch('/api/system/info');
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.warn('Host info endpoint unreachable:', err);
    return null;
  }
}

/**
 * Fetch real running processes from electronAPI or server endpoint /api/system/processes
 */
export async function fetchRealHostProcesses(): Promise<RealHostProcess[]> {
  if (typeof window !== 'undefined' && window.electronAPI?.getProcesses) {
    try {
      const procs = await window.electronAPI.getProcesses();
      // An empty list is an answer. Falling back to the HTTP API after it read
      // "none" spawned the same PowerShell query a second time.
      if (Array.isArray(procs)) return procs;
    } catch (err) {
      console.warn('Electron getProcesses error:', err);
    }
  }

  try {
    const res = await apiFetch('/api/system/processes');
    if (!res.ok) return [];
    const data = await res.json();
    return data.processes || [];
  } catch (err) {
    console.warn('Processes endpoint unreachable:', err);
    return [];
  }
}

/**
 * Fetch real drivers and hardware controllers
 */
export async function fetchRealHostDrivers(): Promise<any[]> {
  if (typeof window !== 'undefined' && window.electronAPI?.getDrivers) {
    try {
      const drvs = await window.electronAPI.getDrivers();
      if (Array.isArray(drvs)) return drvs;
    } catch (err) {
      console.warn('Electron getDrivers error:', err);
    }
  }

  try {
    const res = await apiFetch('/api/system/drivers');
    if (!res.ok) return [];
    const data = await res.json();
    return data.drivers || [];
  } catch (err) {
    console.warn('Drivers endpoint unreachable:', err);
    return [];
  }
}

/**
 * Reads the host software inventory, telling "the host reports nothing" (`[]`)
 * apart from "the host could not be read" (`null`). Uninstall confirmation
 * needs that difference: an unreadable host must never look like "app removed".
 */
export async function readHostSoftware(): Promise<any[] | null> {
  if (typeof window !== 'undefined' && window.electronAPI?.getInstalledApps) {
    try {
      const apps = await window.electronAPI.getInstalledApps();
      if (Array.isArray(apps)) return localizeEntries(apps);
    } catch (err) {
      console.warn('Electron getInstalledApps error:', err);
    }
  }

  try {
    const res = await apiFetch('/api/system/software');
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data.software) ? localizeEntries(data.software) : null;
  } catch (err) {
    console.warn('Software endpoint unreachable:', err);
    return null;
  }
}

/**
 * Fetch real installed software
 */
export async function fetchRealHostSoftware(): Promise<any[]> {
  return (await readHostSoftware()) ?? [];
}

/**
 * The registry half of the software list. It answers in about 1,5 s, so the
 * screen shows programs while the Store packages are still being read.
 */
export async function readHostRegisteredApps(): Promise<any[] | null> {
  if (typeof window !== 'undefined' && window.electronAPI?.getRegisteredApps) {
    try {
      const apps = await window.electronAPI.getRegisteredApps();
      if (Array.isArray(apps)) return localizeEntries(apps);
    } catch (err) {
      console.warn('Electron getRegisteredApps error:', err);
    }
  }

  // Web/server mode: the registry half has its own endpoint, so the Store
  // packages can fail on their own and still show the warning. Null means
  // the host could not be read (not "none installed").
  try {
    const res = await apiFetch('/api/system/registered-apps');
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data.apps) ? localizeEntries(data.apps) : null;
  } catch (err) {
    console.warn('Registered apps endpoint unreachable:', err);
    return null;
  }
}

/**
 * The Store packages, appended to the registry list when they arrive. `null`
 * means the read was refused or failed: the screen says "could not read"
 * instead of showing zero Store apps.
 */
export async function readHostStoreApps(): Promise<any[] | null> {
  if (typeof window !== 'undefined' && window.electronAPI?.getStoreApps) {
    try {
      const apps = await window.electronAPI.getStoreApps();
      if (Array.isArray(apps)) return localizeEntries(apps);
      if (apps === null) return null;
    } catch (err) {
      console.warn('Electron getStoreApps error:', err);
    }
    return null;
  }
  // Web/server mode: the Store packages have their own endpoint. `unreadable`
  // means Windows refused or failed the read, which stays null so the screen
  // shows "could not read" instead of zero Store apps.
  try {
    const res = await apiFetch('/api/system/store-apps');
    if (!res.ok) return null;
    const data = await res.json();
    if (data.unreadable === true) return null;
    return Array.isArray(data.apps) ? localizeEntries(data.apps) : null;
  } catch (err) {
    console.warn('Store apps endpoint unreachable:', err);
    return null;
  }
}

/**
 * Merges the registry list with the Store packages. A package the registry
 * also lists is one program (the registry entry wins because it carries the
 * uninstall command). Two Store packages with the same visible name but
 * different packages are both real, so Store rows are deduped by package.
 */
export function mergeHostApps(registered: any[], store: any[] | null): any[] {
  const registryNames = new Set(registered.map((app: any) => String(app?.name || '').toLowerCase()));
  const seenPackages = new Set<string>();
  const extra = (store ?? []).filter((app: any) => {
    const name = String(app?.name || '').toLowerCase();
    if (!name || registryNames.has(name)) return false;
    const pkg = String(app?.packageName || app?.id || name).toLowerCase();
    if (seenPackages.has(pkg)) return false;
    seenPackages.add(pkg);
    return true;
  });
  return [...registered, ...extra];
}

export async function fetchRealHostRegisteredApps(): Promise<any[]> {
  return (await readHostRegisteredApps()) ?? [];
}

export async function fetchRealHostStoreApps(): Promise<any[] | null> {
  return readHostStoreApps();
}

/**
 * Fetch real system startup items & services
 */
export async function fetchRealHostServices(): Promise<any[]> {
  if (typeof window !== 'undefined' && window.electronAPI?.getStartupItems) {
    try {
      const items = await window.electronAPI.getStartupItems();
      if (Array.isArray(items)) return localizeEntries(items);
    } catch (err) {
      console.warn('Electron getStartupItems error:', err);
    }
  }

  try {
    const res = await apiFetch('/api/system/services');
    if (!res.ok) return [];
    const data = await res.json();
    return localizeEntries(data.services || []);
  } catch (err) {
    console.warn('Services endpoint unreachable:', err);
    return [];
  }
}

/**
 * Fetch real system configuration / registry issues
 */
export async function fetchRealHostConfiguration(): Promise<any[]> {
  if (typeof window !== 'undefined' && window.electronAPI?.getRegistryIssues) {
    try {
      const issues = await window.electronAPI.getRegistryIssues();
      if (Array.isArray(issues)) return localizeEntries(issues);
    } catch (err) {
      console.warn('Electron getRegistryIssues error:', err);
    }
  }

  try {
    const res = await apiFetch('/api/system/configuration');
    if (!res.ok) return [];
    const data = await res.json();
    return localizeEntries(data.configurations || []);
  } catch (err) {
    console.warn('Configuration endpoint unreachable:', err);
    return [];
  }
}

/**
 * Turns category and description keys the scanner sends into text in the
 * active language. Items without keys keep the text they came with.
 */
function localizeEntries<T extends Record<string, any>>(items: T[]): T[] {
  return items.map((item) => {
    if (!item || (typeof item.categoryKey !== 'string' && typeof item.descriptionKey !== 'string')) return item;
    return {
      ...item,
      ...(typeof item.categoryKey === 'string' ? { category: translateStored(item.categoryKey) } : {}),
      ...(typeof item.descriptionKey === 'string'
        ? { description: hostText({ key: item.descriptionKey, params: item.descriptionParams }, translateStored) }
        : {})
    };
  });
}

/**
 * Turns a host result with a message key into text in the active language.
 * The scanner cannot translate: it does not know the active language.
 */
function localizeHostResult(raw: unknown): { success: boolean; message: string; verified?: boolean } {
  const value = raw as {
    success?: unknown;
    verified?: unknown;
    messageKey?: unknown;
    messageParams?: unknown;
    message?: unknown;
  } | null;
  const success = value?.success === true;
  const unverified = value?.verified === false ? { verified: false } : {};
  if (typeof value?.messageKey === 'string' && value.messageKey) {
    return {
      success,
      ...unverified,
      message: hostMessageText({
        key: value.messageKey,
        params: value.messageParams as Record<string, string | number> | undefined
      })
    };
  }
  return { success, ...unverified, message: typeof value?.message === 'string' ? value.message : '' };
}

/**
 * Trigger real software uninstaller
 */
export async function executeRealUninstallApp(appData: unknown): Promise<ActionResult> {
  if (typeof window !== 'undefined' && window.electronAPI?.uninstallApp) {
    try {
      return localizeHostResult(await window.electronAPI.uninstallApp(appData));
    } catch (err) {
      return { success: false, message: (err as Error).message };
    }
  }

  try {
    const res = await apiFetch('/api/system/uninstall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(appData)
    });
    return localizeHostResult(await res.json());
  } catch (err) {
    return { success: false, message: hostMessageText({ key: 'hostConnectionError', params: { message: (err as Error).message } }) };
  }
}

/**
 * Trigger real registry item fix
 */
export async function executeRealFixRegistry(registryData: unknown): Promise<{ success: boolean; message: string }> {
  if (typeof window !== 'undefined' && window.electronAPI?.fixRegistryItem) {
    try {
      return localizeHostResult(await window.electronAPI.fixRegistryItem(registryData));
    } catch (err) {
      return { success: false, message: (err as Error).message };
    }
  }

  try {
    const res = await apiFetch('/api/system/registry/fix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(registryData)
    });
    return localizeHostResult(await res.json());
  } catch (err) {
    return { success: false, message: hostMessageText({ key: 'hostConnectionError', params: { message: (err as Error).message } }) };
  }
}

/**
 * Trigger real startup item toggle
 */
export async function executeRealToggleStartup(
  startupData: unknown
): Promise<{ success: boolean; message: string; verified?: boolean }> {
  if (typeof window !== 'undefined' && window.electronAPI?.toggleStartupItem) {
    try {
      return localizeHostResult(await window.electronAPI.toggleStartupItem(startupData));
    } catch (err) {
      return { success: false, message: (err as Error).message };
    }
  }

  try {
    const res = await apiFetch('/api/system/startup/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(startupData)
    });
    return localizeHostResult(await res.json());
  } catch (err) {
    return { success: false, message: hostMessageText({ key: 'hostConnectionError', params: { message: (err as Error).message } }) };
  }
}

/**
 * Trigger real deep system clean
 */
export async function executeRealSystemClean(targets: string[] = []): Promise<{ success: boolean; freedMb: number; details: string[] }> {
  if (typeof window !== 'undefined' && window.electronAPI?.runSystemClean) {
    try {
      return await window.electronAPI.runSystemClean(targets);
    } catch (err) {
      return { success: false, freedMb: 0, details: [(err as Error).message] };
    }
  }

  try {
    const res = await apiFetch('/api/system/clean', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targets })
    });
    return await res.json();
  } catch (err) {
    return { success: false, freedMb: 0, details: [`Error: ${(err as Error).message}`] };
  }
}

/**
 * Fetch real disks from /api/system/disk
 *
 * The disk panel asked again when the client report landed, by remounting, and
 * each ask spawned another PowerShell child. The answer is kept for 30 s and
 * the asks share the read in flight: an empty answer is not kept, so a host
 * that was not ready is asked again.
 */
let disksCache: { at: number; value: RealDiskPartition[] } | null = null;
let disksInFlight: Promise<RealDiskPartition[]> | null = null;

export async function fetchRealHostDisks(): Promise<RealDiskPartition[]> {
  if (disksCache && Date.now() - disksCache.at < 30000) return disksCache.value;
  if (disksInFlight) return disksInFlight;
  disksInFlight = readDisks().finally(() => {
    disksInFlight = null;
  });
  const value = await disksInFlight;
  if (value.length > 0) disksCache = { at: Date.now(), value };
  return value;
}

async function readDisks(): Promise<RealDiskPartition[]> {
  if (typeof window !== 'undefined' && window.electronAPI?.getDisks) {
    try {
      const disks = await window.electronAPI.getDisks();
      if (Array.isArray(disks)) return disks;
    } catch (err) {
      console.warn('Electron getDisks error:', err);
    }
  }
  try {
    const res = await apiFetch('/api/system/disk');
    if (!res.ok) return [];
    const data = await res.json();
    return data.disks || [];
  } catch (err) {
    console.warn('Disks endpoint unreachable:', err);
    return [];
  }
}

/**
 * Execute real ping latency test against backend endpoint
 */
export async function measureRealPing(): Promise<{ latencyMs: number | null; jitterMs: number }> {
  const t0 = performance.now();
  try {
    await apiFetch('/api/system/ping?t=' + Date.now(), { cache: 'no-store' });
    const t1 = performance.now();
    const latencyMs = Math.round(t1 - t0);
    return { latencyMs, jitterMs: 0 };
  } catch {
    // No fake 15ms; report null so UI can show "sin conexion"
    return { latencyMs: null, jitterMs: 0 };
  }
}

/**
 * Execute real download speed test (measures 1 MB binary payload transfer)
 */
export async function measureRealSpeedMbps(): Promise<number | null> {
  const t0 = performance.now();
  try {
    const res = await apiFetch('/api/system/speed-test?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const t1 = performance.now();
    const elapsedSec = (t1 - t0) / 1000;
    if (elapsedSec <= 0 || blob.size <= 0) return null;
    const bitsLoaded = blob.size * 8;
    const speedBps = bitsLoaded / elapsedSec;
    const speedMbps = Number((speedBps / (1024 * 1024)).toFixed(1));
    // A measurement below 1 Mbps is still a measurement: report it as it is.
    return Number.isFinite(speedMbps) && speedMbps > 0 ? speedMbps : null;
  } catch {
    // No opening speed when the host does not answer: the UI shows "not tested".
    return null;
  }
}

/**
 * Execute a whitelisted diagnostic command (see src/shared/commandCatalog.js).
 * The argument is a command id, never a free-form shell string.
 */
export async function executeRealCommand(commandId: string): Promise<string> {
  if (typeof window !== 'undefined' && window.electronAPI?.runCommand) {
    try {
      const output = await window.electronAPI.runCommand(commandId);
      return output || hostMessageText({ key: 'hostCommandNoOutput' });
    } catch (err) {
      const raw = (err as Error).message;
      // The shell sends a key, not text: it does not know the language.
      if (/^host[A-Za-z]+$/.test(raw)) return hostMessageText({ key: raw });
      return `Error: ${raw}`;
    }
  }

  try {
    const res = await apiFetch('/api/system/exec', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commandId })
    });
    const data = await res.json();
    return (
      data.output ||
      (typeof data.messageKey === 'string' && data.messageKey
        ? hostMessageText({ key: data.messageKey, params: data.messageParams })
        : '') ||
      (typeof data.errorKey === 'string' && data.errorKey
        ? hostMessageText({ key: data.errorKey, params: data.errorParams })
        : '') ||
      data.error ||
      hostMessageText({ key: 'hostNoResponse' })
    );
  } catch (err) {
    return hostMessageText({ key: 'hostConnectionError', params: { message: (err as Error).message } });
  }
}

/**
 * Normalizes what an execution layer returned into a real result.
 *
 * Electron handlers used to return bare booleans and the HTTP API returns
 * `{ success, message }`. Nothing here may upgrade a failure into a success:
 * an unknown or missing result is reported as a failure.
 */
export function coerceActionResult(raw: unknown, successFallback: string, failureFallback: string): ActionResult {
  if (typeof raw === 'boolean') {
    return raw
      ? { success: true, message: successFallback }
      : { success: false, message: failureFallback };
  }
  if (raw && typeof raw === 'object') {
    const value = raw as {
      success?: unknown;
      verified?: unknown;
      message?: unknown;
      messageKey?: unknown;
      messageParams?: unknown;
    };
    // A missing re-read travels with the result: callers must not claim the
    // change as confirmed.
    const unverified = value.verified === false ? { verified: false } : {};
    if (typeof value.success === 'boolean') {
      if (typeof value.messageKey === 'string' && value.messageKey) {
        const params =
          value.messageParams && typeof value.messageParams === 'object'
            ? (value.messageParams as Record<string, string | number>)
            : undefined;
        return {
          success: value.success,
          ...unverified,
          message: hostMessageText({ key: value.messageKey, params }),
          messageKey: value.messageKey,
          messageParams: params
        };
      }
      const message = typeof value.message === 'string' ? value.message : '';
      if (message) return { success: value.success, ...unverified, message };
      return {
        success: value.success,
        ...unverified,
        message: value.success ? successFallback : failureFallback
      };
    }
  }
  return { success: false, message: failureFallback };
}

/**
 * Splits the items a bulk action ran over into the ones that really succeeded
 * and the ones that did not, keeping the failure message for each.
 *
 * Results are index-aligned with items. A missing result counts as a failure:
 * an item is never treated as done just because no answer came back.
 */
export function partitionByResult<T>(
  items: T[],
  results: ActionResult[]
): { succeeded: T[]; failed: { item: T; message: string }[] } {
  const succeeded: T[] = [];
  const failed: { item: T; message: string }[] = [];

  items.forEach((item, index) => {
    const result = results[index];
    if (result && result.success) {
      succeeded.push(item);
    } else {
      failed.push({ item, message: result?.message || hostMessageText({ key: 'hostNoResult' }) });
    }
  });

  return { succeeded, failed };
}

/** Reads the message the backend sent with an error response, when there is one. */
async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as {
      message?: unknown;
      error?: unknown;
      messageKey?: unknown;
      messageParams?: unknown;
      errorKey?: unknown;
      errorParams?: unknown;
    };
    if (typeof body?.errorKey === 'string' && body.errorKey) {
      const params =
        body.errorParams && typeof body.errorParams === 'object'
          ? (body.errorParams as Record<string, string | number>)
          : undefined;
      return hostMessageText({ key: body.errorKey, params });
    }
    if (typeof body?.messageKey === 'string' && body.messageKey) {
      const params =
        body.messageParams && typeof body.messageParams === 'object'
          ? (body.messageParams as Record<string, string | number>)
          : undefined;
      return hostMessageText({ key: body.messageKey, params });
    }
    if (typeof body?.message === 'string' && body.message) return body.message;
    if (typeof body?.error === 'string' && body.error) return body.error;
  } catch {
    // Not a JSON body: fall through to the generic message.
  }
  return hostMessageText({ key: 'hostHttpError', params: { message: fallback, status: res.status } });
}

/**
 * Execute real process kill via Electron or Express backend.
 */
export async function executeRealKillProcess(pid: number): Promise<ActionResult> {
  const successMessage = hostMessageText({ key: 'hostKillDone', params: { pid } });
  const failureMessage = hostMessageText({ key: 'hostKillFailed', params: { pid } });

  if (typeof window !== 'undefined' && window.electronAPI?.killProcess) {
    try {
      return coerceActionResult(await window.electronAPI.killProcess(pid), successMessage, failureMessage);
    } catch (err) {
      return {
        success: false,
        message: hostMessageText({ key: 'hostKillIpcError', params: { message: (err as Error).message } })
      };
    }
  }

  try {
    const res = await apiFetch('/api/system/process/kill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid })
    });
    if (res.ok) {
      return coerceActionResult(await res.json(), successMessage, failureMessage);
    }
    return { success: false, message: await readErrorMessage(res, failureMessage) };
  } catch (err) {
    return {
      success: false,
      message: hostMessageText({ key: 'hostBackendUnreachable', params: { message: (err as Error).message } })
    };
  }
}

/**
 * Execute real DNS flush via Electron or Express backend.
 */
export async function executeRealFlushDns(): Promise<ActionResult> {
  const successMessage = hostMessageText({ key: 'hostDnsDone' });
  const failureMessage = hostMessageText({ key: 'hostDnsFailed' });

  if (typeof window !== 'undefined' && window.electronAPI?.flushDns) {
    try {
      return coerceActionResult(await window.electronAPI.flushDns(), successMessage, failureMessage);
    } catch (err) {
      return {
        success: false,
        message: hostMessageText({ key: 'hostDnsIpcError', params: { message: (err as Error).message } })
      };
    }
  }

  try {
    const res = await apiFetch('/api/system/dns/flush', { method: 'POST' });
    if (res.ok) {
      return coerceActionResult(await res.json(), successMessage, failureMessage);
    }
    return { success: false, message: await readErrorMessage(res, failureMessage) };
  } catch (err) {
    return {
      success: false,
      message: hostMessageText({ key: 'hostBackendUnreachable', params: { message: (err as Error).message } })
    };
  }
}

/**
 * Execute real TCP stack optimization via Electron or Express backend.
 */
export async function executeRealOptimizeTcp(): Promise<ActionResult> {
  const successMessage = hostMessageText({ key: 'hostTcpDone' });
  const failureMessage = hostMessageText({ key: 'hostTcpFailed' });

  if (typeof window !== 'undefined' && window.electronAPI?.tuneTcp) {
    try {
      return coerceActionResult(await window.electronAPI.tuneTcp(), successMessage, failureMessage);
    } catch (err) {
      return {
        success: false,
        message: hostMessageText({ key: 'hostTcpIpcError', params: { message: (err as Error).message } })
      };
    }
  }

  try {
    const res = await apiFetch('/api/system/network/tcp-tune', { method: 'POST' });
    if (res.ok) {
      return coerceActionResult(await res.json(), successMessage, failureMessage);
    }
    return { success: false, message: await readErrorMessage(res, failureMessage) };
  } catch (err) {
    return {
      success: false,
      message: hostMessageText({ key: 'hostBackendUnreachable', params: { message: (err as Error).message } })
    };
  }
}

/**
 * Trigger real hardware PnP driver scan via Electron or Express backend.
 */
export async function executeRealHardwareDriverScan(): Promise<ActionResult> {
  const successMessage = hostMessageText({ key: 'hostScanDone' });
  const failureMessage = hostMessageText({ key: 'hostScanFailed' });

  if (typeof window !== 'undefined' && window.electronAPI?.scanDriversNative) {
    try {
      return coerceActionResult(await window.electronAPI.scanDriversNative(), successMessage, failureMessage);
    } catch (err) {
      return {
        success: false,
        message: hostMessageText({ key: 'hostScanIpcError', params: { message: (err as Error).message } })
      };
    }
  }

  try {
    const res = await apiFetch('/api/system/drivers/scan', { method: 'POST' });
    if (res.ok) {
      return coerceActionResult(await res.json(), successMessage, failureMessage);
    }
    return { success: false, message: await readErrorMessage(res, failureMessage) };
  } catch (err) {
    return {
      success: false,
      message: hostMessageText({ key: 'hostBackendUnreachable', params: { message: (err as Error).message } })
    };
  }
}

export interface HostMemoryPurgeResult {
  success: boolean;
  freedMb: number;
  message: string;
  /** Whether `freedMb` is a real measurement; false means nothing was measured. */
  measured: boolean;
  /** What was measured: the app's own processes (IPC) or the whole host. */
  scope: 'app' | 'host' | null;
  /** The channel that reported the result, so the log never guesses it. */
  transport?: 'ipc' | 'http';
  /** Channels that were tried and failed before this result. */
  warnings?: string[];
  /** Key of the host explanation, kept so the log follows the language. */
  messageKey?: string;
  messageParams?: Record<string, string | number>;
}

/**
 * Purge host OS memory via Electron or backend.
 *
 * A purge the host never confirmed is a failure: it used to return
 * `success: true, freedMb: 0` when both transports broke, so the UI reported a
 * successful purge that nobody measured.
 */
export async function executeRealHostMemoryPurge(): Promise<HostMemoryPurgeResult> {
  const problems: string[] = [];

  const normalize = (raw: unknown): HostMemoryPurgeResult | null => {
    if (!raw || typeof raw !== 'object') return null;
    const value = raw as {
      success?: unknown;
      freedMb?: unknown;
      message?: unknown;
      messageKey?: unknown;
      messageParams?: unknown;
      measured?: unknown;
      scope?: unknown;
    };
    const messageKey = typeof value.messageKey === 'string' && value.messageKey ? value.messageKey : undefined;
    const messageParams =
      value.messageParams && typeof value.messageParams === 'object'
        ? (value.messageParams as Record<string, string | number>)
        : undefined;
    return {
      success: value.success === true,
      freedMb: typeof value.freedMb === 'number' && Number.isFinite(value.freedMb) ? value.freedMb : 0,
      message: messageKey
        ? hostMessageText({ key: messageKey, params: messageParams })
        : typeof value.message === 'string'
          ? value.message
          : '',
      messageKey,
      messageParams,
      // An older channel that does not report a measurement is not upgraded
      // into one: its megabytes would be a guess.
      measured: value.measured === true,
      scope: value.scope === 'app' ? 'app' : value.scope === 'host' ? 'host' : null
    };
  };

  if (typeof window !== 'undefined' && window.electronAPI?.purgeRam) {
    try {
      const res = normalize(await window.electronAPI.purgeRam());
      if (res) return { ...res, transport: 'ipc', warnings: [] };
      problems.push(hostMessageText({ key: 'hostBridgeEmpty' }));
    } catch (err) {
      problems.push(hostMessageText({ key: 'hostIpcProblem', params: { message: (err as Error).message } }));
    }
  }

  try {
    const res = await apiFetch('/api/system/ram/purge', { method: 'POST' });
    if (res.ok) {
      const normalized = normalize(await res.json());
      // Si se llegó acá es porque el IPC falló (o no existe): sus problemas
      // viajan con el resultado HTTP para que el log los mencione.
      if (normalized) return { ...normalized, transport: 'http', warnings: [...problems] };
      problems.push(hostMessageText({ key: 'hostBackendEmpty' }));
    } else {
      problems.push(hostMessageText({ key: 'hostBackendStatus', params: { status: res.status } }));
    }
  } catch (err) {
    problems.push(hostMessageText({ key: 'hostBackendProblem', params: { message: (err as Error).message } }));
  }

  return {
    success: false,
    freedMb: 0,
    message: hostMessageText(
      problems.length > 0
        ? { key: 'hostRamUnread', params: { problems: problems.join('; ') } }
        : { key: 'hostRamUnreadPlain' }
    ),
    measured: false,
    scope: null
  };
}

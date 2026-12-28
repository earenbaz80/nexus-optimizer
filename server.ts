import express from 'express';
import http from 'http';
import os from 'os';
import { isIP } from 'net';
import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import type { HostMessage } from './src/shared/hostMessages';
import crypto from 'crypto';
import {
  getRealInstalledApps,
  getRegisteredApps,
  getStoreApps,
  getRealDrivers,
  getRealRegistryIssues,
  getRealStartupItems,
  executeRealUninstall,
  executeFixRegistryItem,
  executeToggleStartupItem,
  executeDeepSystemClean
} from './src/shared/systemScanner.js';
import {
  COMMAND_CATALOG,
  COMMAND_IDS,
  getCommandById
} from './src/shared/commandCatalog.js';
import { getRealProcesses } from './src/shared/processes.js';
import { getRealDisks } from './src/shared/disks.js';
import { readNetworkThroughput } from './src/shared/networkStats.js';
import { getWindowsHardwareCached, getRealCpuDetails, getRealRamDetails, getRealGpuDetails, getRealGpuTemp, getLiveCpuMetrics, cachedWinHw, CPU_SAMPLE_WINDOW_MS } from './src/shared/hardwareEngine.js';
import { TWEAKS, getTweakById } from './src/shared/tweaks.js';

/** Last network sample; the counters are refreshed behind each answer. */
let lastNetStats: Awaited<ReturnType<typeof readNetworkThroughput>> | null = null;
import { normalizeRegistryType } from './src/shared/registryType.js';
import {
  runPrivileged,
  detectAdmin,
  permissionDetail,
  isPermissionError,
  psQuote
} from './src/shared/privileges.js';
import { wrapPowerShellScript, writePowerShellScript } from './src/shared/powerShellScript.js';
import { defaultTweakStateFile, loadTweakState, saveTweakState } from './src/shared/tweakJournal.js';
import {
  POWER_PROFILE_IDS,
  PROFILE_SCHEME_LABEL,
  parsePowerSchemeList,
  matchProfilePlan,
  describeProfiles
} from './src/shared/powerPlan.js';
import { APP_CATALOG, getAppsByCategory } from './src/shared/appCatalog.js';
import { PRESETS } from './src/shared/presets.js';
import {
  isValidTaskName,
  isValidTaskPath,
  buildDisableScheduledTaskScript
} from './src/shared/scheduledTask.js';
import { PROTECTED_PROCESSES, readProcessName } from './src/shared/processKill.js';
import {
  LOOPBACK_HOSTNAMES,
  isSameRequestOrigin,
  isMutationAllowed,
  shouldIssueSessionCookie
} from './src/shared/requestOrigin.js';
import { registerAdvancedRoutes } from './server/advancedTools.js';
import { registerUpdaterRoutes } from './server/updater.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// The packaged app runs this file from dist-server/, so the shell passes the
// real build directory explicitly instead of relying on a relative guess.
const DIST_DIR = process.env.NEXUS_DIST_DIR || path.resolve(__dirname, 'dist');
const execAsync = promisify(exec);
/**
 * Every command goes through this helper: it runs unelevated first and, only
 * when the failure is a permission error, retries once behind a UAC prompt so
 * HKLM / sc / netsh / Appx actions stop failing with "Access is denied".
 */
const execAdmin = (file: string, args: string[], options: Record<string, unknown> = {}) =>
  runPrivileged(file, args, options);

/**
 * The data Windows had before a tweak overwrote it. `null` means the read could
 * not be made, so undo refuses instead of writing the applied value again.
 */
type RegistryOriginal = { kind: string; value: string } | { absent: true };

const REG_KIND_TO_TYPE: Record<string, string> = {
  String: 'REG_SZ',
  ExpandString: 'REG_EXPAND_SZ',
  DWord: 'REG_DWORD',
  QWord: 'REG_QWORD'
};

/** Previous values captured per tweak, so undo restores what was there. */
const registryOriginals = new Map<string, RegistryOriginal | null>();
const serviceOriginals = new Map<string, string | null>();
/** Tweaks that are applied on this machine, kept across restarts. */
const appliedTweaks = new Set<string>();

/** File that keeps the originals and the applied set when the app closes. */
const tweakStateFile = defaultTweakStateFile();
let tweakStateLoaded = false;

/** Reads the journal once; a missing or damaged file leaves the maps empty. */
function loadTweakStateOnce(): void {
  if (tweakStateLoaded) return;
  tweakStateLoaded = true;
  const saved = loadTweakState(tweakStateFile);
  for (const [key, value] of Object.entries(saved.registry)) {
    registryOriginals.set(key, value as RegistryOriginal | null);
  }
  for (const [key, value] of Object.entries(saved.services)) serviceOriginals.set(key, value);
  for (const id of saved.applied) appliedTweaks.add(id);
}

function persistTweakState(): void {
  saveTweakState(tweakStateFile, {
    registry: Object.fromEntries(registryOriginals),
    services: Object.fromEntries(serviceOriginals),
    applied: [...appliedTweaks]
  });
}

/** Drops the saved originals of one tweak: its undo already ran. */
function forgetTweakOriginals(tweakId: string): void {
  const prefix = `${tweakId}\u0000`;
  for (const key of [...registryOriginals.keys()]) {
    if (key.startsWith(prefix)) registryOriginals.delete(key);
  }
  for (const key of [...serviceOriginals.keys()]) {
    if (key.startsWith(prefix)) serviceOriginals.delete(key);
  }
  appliedTweaks.delete(tweakId);
}

/**
 * Key of one saved original. Both /tweaks/apply and /presets/apply build it
 * here, so a change in the parts cannot leave undo reading another slot.
 * The path is the tweak's own (`HKLM:` form), not the expanded registry path.
 */
const originalKeyOf = (tweakId: string, ...parts: string[]) => [tweakId, ...parts].join('\u0000');

/** Captures the previous value once; a later apply of the same tweak keeps it. */
async function rememberRegistryOriginal(key: string, regPath: string, name: string): Promise<void> {
  if (registryOriginals.has(key)) return;
  registryOriginals.set(key, await readRegistryOriginal(regPath, name));
  persistTweakState();
}

async function rememberServiceOriginal(key: string, name: string): Promise<void> {
  if (serviceOriginals.has(key)) return;
  serviceOriginals.set(key, await readServiceStartType(name));
  persistTweakState();
}

/** Reads one value through .NET: the answer does not depend on the OS language. */
async function readRegistryOriginal(regPath: string, name: string): Promise<RegistryOriginal | null> {
  const key = regPath.replace('HKLM:', 'HKEY_LOCAL_MACHINE').replace('HKCU:', 'HKEY_CURRENT_USER');
  const script = [
    `$p = 'Registry::' + ${psQuote(key)}`,
    `$n = ${psQuote(name)}`,
    "if (-not (Test-Path -LiteralPath $p)) { Write-Output 'NOKEY'; exit }",
    '$k = Get-Item -LiteralPath $p -ErrorAction Stop',
    "try { $kind = [string]$k.GetValueKind($n) } catch { Write-Output 'MISSING'; exit }",
    "Write-Output ('PRESENT|' + $kind + '|' + [string]$k.GetValue($n))"
  ].join('\r\n');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  try {
    const { stdout } = await execAdmin(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { timeout: 15000, windowsHide: true, elevate: false }
    );
    const out = stdout.trim();
    if (out === 'MISSING') return { absent: true };
    if (out.startsWith('PRESENT|')) {
      const [, kind, ...rest] = out.split('|');
      // Binary and multi-string data cannot be written back verbatim by `reg add`.
      if (!REG_KIND_TO_TYPE[kind]) return null;
      return { kind, value: rest.join('|') };
    }
    return null;
  } catch {
    return null;
  }
}

/** Previous startup type from `sc qc`; its START_TYPE tokens are locale-free. */
async function readServiceStartType(name: string): Promise<string | null> {
  try {
    const { stdout } = await execAdmin('sc.exe', ['qc', name], {
      timeout: 10000,
      windowsHide: true,
      elevate: false
    });
    const match = stdout.match(/START_TYPE\s*:\s*\d+\s+([A-Z_]+)/);
    if (!match) return null;
    return ({ AUTO_START: 'Automatic', DEMAND_START: 'Manual', DISABLED: 'Disabled' } as Record<string, string>)[match[1]] ?? null;
  } catch {
    return null;
  }
}

/**
 * Runs a list query that reports its own error. `-ErrorAction SilentlyContinue`
 * used to turn a Windows denial into an empty list, which read as "there is
 * nothing here"; now the route can say the list was not readable.
 */
async function readHostList(psScript: string): Promise<{ list: unknown[]; error: string }> {
  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
  const { stdout } = await execAdmin(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { timeout: 30000, windowsHide: true, maxBuffer: 1024 * 1024 * 10, elevate: false }
  );
  const parsed = stdout.trim() ? (JSON.parse(stdout.trim()) as Record<string, unknown>) : {};
  const raw = parsed.list;
  return {
    list: Array.isArray(raw) ? raw.filter(Boolean) : raw ? [raw] : [],
    error: typeof parsed.error === 'string' ? parsed.error : ''
  };
}

/**
 * Reads a host list back after a change. A read that failed, or a list that
 * came back empty when the caller needs items, means the change could not be
 * confirmed; that is not a failed change.
 */
async function readBack(psScript: string, requireItems = false): Promise<unknown[] | null> {
  const { list, error } = await readHostList(psScript);
  if (error || (requireItems && list.length === 0)) return null;
  return list;
}

/** The answer for a change the host ran but could not be read back. */
function unverified(messageKey: string) {
  return { success: true, verified: false, messageKey };
}

/** Wraps a query so the script itself reports the first error it hit. */
function hostListScript(command: string): string {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `$list = @(${command})`,
    "$err = if ($Error.Count -gt 0) { [string]$Error[0].Exception.Message } else { '' }",
    '@{ list = $list; error = $err } | ConvertTo-Json -Compress -Depth 5'
  ].join('\r\n');
}

function listErrorKey(error: string): string {
  return isPermissionError(error) ? 'hostPermissionDenied' : 'hostListUnreadable';
}

/** PowerShell single-quoted literal: it expands nothing inside. */
function psLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** True for an IPv4 or IPv6 address: the only values `netsh` may set. */
function isDnsAddress(value: string): boolean {
  return isIP(value) !== 0;
}

/**
 * UI start type -> the word `sc config` accepts. It rejects "manual" and
 * "automatic": those must go as demand and auto, or the call fails with
 * `ERROR: Invalid start= field`.
 */
function scStartArg(startupType: string): string {
  const words: Record<string, string> = { automatic: 'auto', manual: 'demand', disabled: 'disabled' };
  const key = startupType.trim().toLowerCase();
  return words[key] ?? key;
}

/**
 * Per-process session token. Every /api/* call must present it as a cookie.
 * The cookie is handed out only when this server itself serves the app HTML
 * (dev server or packaged static build), so a remote client can never obtain
 * it without already rendering the page from 127.0.0.1.
 */
const ENV_SESSION_TOKEN = process.env.NEXUS_API_TOKEN;
// The token is not inherited by child processes: read it once and clear it.
if (ENV_SESSION_TOKEN) delete process.env.NEXUS_API_TOKEN;
let SESSION_TOKEN = ENV_SESSION_TOKEN || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE = 'nexus_session';
// Electron passes the token in code and the renderer sends it as a header; in
// that mode no session cookie is issued and /api/* requires the header.
let headerTokenRequired = false;

/** Routes that change or delete system state get an extra per-route limit. */
const DESTRUCTIVE_PATHS = new Set([
  '/api/system/uninstall',
  '/api/system/appx/remove',
  '/api/system/clean',
  '/api/system/space/shred',
  '/api/system/registry/fix',
  '/api/system/startup/toggle',
  '/api/system/tweaks/apply',
  '/api/system/presets/apply',
  '/api/system/win-services/set',
  '/api/system/scheduled-tasks/disable',
  '/api/system/features/toggle',
  '/api/system/apps/install',
  '/api/system/apps/leftovers/delete',
  '/api/system/apps/leftovers/backup/delete',
  '/api/system/apps/leftovers/restore',
  '/api/system/drivers/backup/export',
  '/api/system/drivers/backup/delete',
  '/api/system/drivers/backup/restore',
  '/api/system/software/updates/install',
  '/api/system/process/kill',
  '/api/system/processes/start',
  '/api/system/power/shutdown',
  '/api/system/power/shutdown/cancel',
  '/api/system/dns/set',
  '/api/system/network/tcp-tune',
  '/api/system/power-plan',
  '/api/system/ram/purge',
  '/api/system/exec',
  '/api/system/drivers/scan'
]);
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_ACTIONS = 60;
const RATE_MAX_PER_DESTRUCTIVE = 10;
const rateBuckets = new Map<string, number[]>();

/** Sliding-window limiter per key; returns false when the limit is reached. */
function allowRate(key: string, max: number): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(key) ?? []).filter((at) => now - at < RATE_WINDOW_MS);
  if (recent.length >= max) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 2000) {
    for (const [bucketKey, hits] of rateBuckets) {
      if (hits.every((at) => now - at >= RATE_WINDOW_MS)) rateBuckets.delete(bucketKey);
    }
  }
  return true;
}

/** Compares a client token with the session token in constant time. */
function tokenMatches(value: unknown): boolean {
  if (typeof value !== 'string' || !value) return false;
  const given = Buffer.from(value, 'utf8');
  const expected = Buffer.from(SESSION_TOKEN, 'utf8');
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

// Helper to determine Linux distribution name
function getLinuxDistroName(): string {
  try {
    if (fs.existsSync('/etc/os-release')) {
      const content = fs.readFileSync('/etc/os-release', 'utf8');
      const prettyMatch = content.match(/PRETTY_NAME="?([^"\n]+)"?/);
      if (prettyMatch) return prettyMatch[1];
    }
  } catch {
    // ignore
  }
  return 'GNU/Linux';
}

/**
 * Builds the Express app without listening. Exported so the integration tests can
 * mount the real gate and the real routes on an ephemeral port.
 */
/** A step of a tweak or preset run, with the reason it failed. */
type FailedStep = HostMessage & { error: string; errorKey?: string; errorParams?: Record<string, string | number> };

/**
 * A failed step keeps a key when the failure can be translated: an elevation
 * error, or a Windows denial, whose text comes in the language of the machine.
 */
async function failedStep(step: HostMessage, err: unknown): Promise<FailedStep> {
  const detail = await permissionDetail(err);
  return typeof detail === 'string'
    ? { ...step, error: detail }
    : { ...step, error: '', errorKey: detail.key, errorParams: detail.params };
}

/**
 * Same as `actionError`, but a Windows permission denial sends a key instead of
 * the OS text, which comes in the language of the machine.
 */
async function actionFailure(err: unknown): Promise<{
  errorKey?: string;
  errorParams?: Record<string, string | number>;
  error?: string;
}> {
  const detail = await permissionDetail(err);
  return typeof detail === 'string' ? { error: detail } : { errorKey: detail.key, errorParams: detail.params };
}

/**
 * Plain text for the reason of a failed read. `permissionDetail` already turns a
 * child-process failure into what the tool printed instead of `Command failed:
 * ...`; a denial or an unanswered run has no text, so it gets a short phrase.
 */
async function failureDetailText(err: unknown): Promise<string> {
  const detail = await permissionDetail(err);
  return typeof detail === 'string' && detail ? detail : 'the system did not report a reason';
}

export async function createApp(options: { onUpdaterQuit?: () => void } = {}) {
  loadTweakStateOnce();
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  const platform = os.platform(); // 'linux', 'win32', etc.
  const isLinux = platform === 'linux';
  const isWindows = platform === 'win32';
  const isSupported = isLinux || isWindows;

  app.use(express.json({ limit: '256kb' }));

  // --- Security gate -------------------------------------------------------
  // 1. Reject requests whose Host header is not loopback (defeats DNS rebinding).
  // 2. Reject every mutating request that does not come from this exact origin.
  //    A cookie alone is not enough: any other page on 127.0.0.1 is `same-site`
  //    and would carry it, so the origin is checked per request.
  // 3. Hand the session cookie only to a top-level navigation of the app shell.
  // 4. Require that cookie on every /api/* call (no anonymous API access).
  // 5. Echo CORS only for the requesting origin itself, never another port.
  app.use((req, res, next) => {
    const hostHeader = req.headers.host || '';
    const hostname = hostHeader.replace(/:\d+$/, '').toLowerCase();
    if (!LOOPBACK_HOSTNAMES.has(hostname)) {
      return res.status(403).json({
        errorKey: 'hostHostNotAllowed',
        error: 'Host not allowed. This server accepts local connections only.'
      });
    }

    const origin = req.headers.origin;
    const secFetchSite = req.headers['sec-fetch-site'];
    // Same origin means same scheme+host+port as this very request. Another port
    // on 127.0.0.1 is `same-site`, not same-origin, and is treated as foreign.
    const sameOrigin = isSameRequestOrigin(origin, hostHeader);

    if (sameOrigin) {
      res.header('Access-Control-Allow-Origin', origin as string);
      res.header('Vary', 'Origin');
      res.header('Access-Control-Allow-Credentials', 'true');
      res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Content-Type, Accept, X-Nexus-Token');
    }

    if (req.method === 'OPTIONS') {
      if (origin && !sameOrigin) {
        return res.status(403).json({
          errorKey: 'hostOriginNotAllowed',
          error: 'Origin not allowed.',
          code: 'NEXUS_ORIGIN_REQUIRED'
        });
      }
      return res.sendStatus(204);
    }

    // CSRF gate: every mutating verb must come from this exact origin.
    const isReadOnly = req.method === 'GET' || req.method === 'HEAD';
    if (!isReadOnly && !isMutationAllowed({ origin, host: hostHeader, secFetchSite })) {
      return res.status(403).json({
        errorKey: 'hostOriginActionsOnly',
        error: 'Origin not allowed. Actions are accepted only from the app itself.',
        code: 'NEXUS_ORIGIN_REQUIRED'
      });
    }

    // The session cookie goes only to a top-level navigation of the app shell:
    // never to a subresource fetch, and never to another local port. In
    // Electron the token travels in a header instead, so no cookie is issued.
    if (
      !headerTokenRequired &&
      !req.path.startsWith('/api/') &&
      shouldIssueSessionCookie({
        method: req.method,
        accept: req.headers.accept,
        origin,
        host: hostHeader,
        secFetchMode: req.headers['sec-fetch-mode'],
        secFetchSite
      })
    ) {
      res.cookie(SESSION_COOKIE, SESSION_TOKEN, {
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
        secure: false
      });
    }

    if (req.path.startsWith('/api/')) {
      const headerToken = req.headers['x-nexus-token'];
      const cookieToken = parseCookies(req.headers.cookie)[SESSION_COOKIE];
      const authorized =
        tokenMatches(headerToken) || (!headerTokenRequired && tokenMatches(cookieToken));
      if (!authorized) {
        return res.status(401).json({
          errorKey: 'hostUnauthorized',
          error: 'Not authorized. Reload the app on this computer to get a valid session.',
          code: 'NEXUS_AUTH_REQUIRED'
        });
      }
    }

    // Basic rate limit for state-changing calls; destructive routes have a
    // tighter bucket so a loop cannot wipe or shut down the machine.
    if (!isReadOnly) {
      const client = req.socket.remoteAddress || 'local';
      const allowedByAll = allowRate(`all:${client}`, RATE_MAX_ACTIONS);
      const allowedByRoute =
        !DESTRUCTIVE_PATHS.has(req.path) ||
        allowRate(`destructive:${client}:${req.path}`, RATE_MAX_PER_DESTRUCTIVE);
      if (!allowedByAll || !allowedByRoute) {
        res.setHeader('Retry-After', String(Math.ceil(RATE_WINDOW_MS / 1000)));
        return res.status(429).json({
          errorKey: 'hostRateLimited',
          error: 'Too many actions in a row. Wait a minute and try again.',
          code: 'NEXUS_RATE_LIMITED'
        });
      }
    }

    next();
  });
  // --- End security gate ---------------------------------------------------

  // Lets the UI warn that the next system action will ask for elevation.
  app.get('/api/system/privileges', async (_req, res) => {
    const isAdmin = await detectAdmin();
    res.json({
      isAdmin,
      platform: process.platform,
      canElevate: process.platform === 'win32' && !isAdmin,
    });
  });

  // 1. Real System Hardware & OS Info
  app.get('/api/system/info', async (req, res) => {
    // The WMI snapshot is not awaited: RAM and CPU come from `os`, so the first
    // request answers at once and the snapshot fills temperature, disk counters
    // and GPU behind it. The cache keeps its 45 s TTL and refetches only when it
    // is asked, so the query is started on every request.
    if (isWindows) getWindowsHardwareCached().catch(() => null);
    const winHw = isWindows ? cachedWinHw : null;

    const cpus = os.cpus();
    const distro = isLinux ? getLinuxDistroName() : isWindows ? `Microsoft Windows NT ${os.release()}` : os.type();
    const cpuDetails = getRealCpuDetails();
    const ramDetails = getRealRamDetails();
    const gpuDetails = getRealGpuDetails();
    const gpuTemp = getRealGpuTemp();
    let cpuMetrics = getLiveCpuMetrics();
    if (!cpuMetrics) {
      // No previous sample on the first call: a full sample window measures load.
      await new Promise((resolve) => setTimeout(resolve, CPU_SAMPLE_WINDOW_MS));
      cpuMetrics = getLiveCpuMetrics();
    }

    let cpuTemp: number | null = null;
    if (typeof winHw?.temp === 'number' && winHw.temp > 0) {
      const t = Math.round(winHw.temp - 273.15);
      if (Number.isFinite(t)) cpuTemp = t;
    }

    // 0 bytes/s is a real idle reading; only a missing number is null.
    const perSecondToMbps = (value: unknown): number | null => {
      const bytes = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(bytes) && bytes >= 0 ? Number((bytes / (1024 * 1024)).toFixed(1)) : null;
    };
    const diskStats = {
      readMbps: perSecondToMbps(winHw?.disk?.DiskReadBytesPerSec),
      writeMbps: perSecondToMbps(winHw?.disk?.DiskWriteBytesPerSec),
      diskTimePercent:
        typeof winHw?.disk?.PercentDiskTime === 'number' ? winHw.disk.PercentDiskTime : null
    };
    // Counters come from a PowerShell query: serve the last sample and let the
    // next request use the fresh one.
    const netStats = lastNetStats ?? { downMbps: null, upMbps: null, windowSec: null };
    readNetworkThroughput()
      .then((sample) => {
        lastNetStats = sample;
      })
      .catch(() => {});

    res.json({
      platform,
      isSupported,
      type: os.type(),
      release: os.release(),
      arch: os.arch(),
      distro,
      hostname: os.hostname(),
      uptimeSec: os.uptime(),
      totalMemMb: ramDetails.totalMb,
      freeMemMb: ramDetails.freeMb,
      usedMemMb: ramDetails.usedMb,
      memPercentage: ramDetails.usedPercentage,
      cpuModel: cpuDetails.modelName,
      cpuSpeedMhz: cpuDetails.mhz,
      cpuCoresCount: cpuDetails.cores,
      cpuUsagePercent: cpuMetrics ? cpuMetrics.cpuTotal : null,
      cpuCoresUsage: cpuMetrics ? cpuMetrics.cpuCores : null,
      cpuTemp,
      gpuTemp,
      // Node reports [0, 0, 0] on Windows, which reads as a real load of zero.
      loadAvg: process.platform === 'linux' ? os.loadavg() : null,
      networkInterfaces: os.networkInterfaces(),
      cpuDetails,
      ramDetails,
      gpuDetails,
      diskStats,
      netStats
    });
  });

  // 2. Real Host Hardware Device Inventory
  app.get('/api/system/hardware', async (req, res) => {
    if (!isSupported) {
      return res.status(400).json({
        errorKey: 'hostOsUnsupported',
        error: 'Unsupported operating system. Windows or Linux only.',
        hardware: null
      });
    }

    try {
      if (isWindows) {
        await getWindowsHardwareCached().catch(() => {});
      }

      const interfaces = os.networkInterfaces();
      const cpuDetails = getRealCpuDetails();
      const ramDetails = getRealRamDetails();
      const gpuDetails = getRealGpuDetails();

      res.json({
        cpu: {
          vendor: cpuDetails.vendor,
          model: cpuDetails.modelName,
          cores: cpuDetails.cores,
          speedMhz: cpuDetails.mhz,
          arch: os.arch(),
          details: cpuDetails
        },
        memory: {
          totalMb: ramDetails.totalMb,
          freeMb: ramDetails.freeMb,
          usedMb: ramDetails.usedMb,
          percentage: ramDetails.usedPercentage,
          details: ramDetails
        },
        gpu: gpuDetails,
        os: {
          platform,
          type: os.type(),
          release: os.release(),
          distro: isLinux ? getLinuxDistroName() : `Microsoft Windows ${os.release()}`
        },
        // An adapter without an address is omitted: a zero MAC or the loopback
        // address would be invented hardware data.
        interfaces: Object.keys(interfaces)
          .map((name) => ({ name, details: interfaces[name] || [] }))
          .filter(({ details }) => details.length > 0 && Boolean(details[0]?.address))
          .map(({ name, details }) => ({
            name,
            mac: details[0].mac,
            family: details[0].family,
            address: details[0].address,
            internal: details[0].internal
          }))
      });
    } catch (err: any) {
      res.status(500).json({ error: await failureDetailText(err), hardware: null });
    }
  });

  // 3. Real Drivers & Hardware Controllers from Host
  app.get('/api/system/drivers', async (req, res) => {
    if (!isSupported) {
      // An empty list reads as "this host has none"; the platform is the reason.
      return res.status(400).json({ errorKey: 'hostOsUnsupported', drivers: [] });
    }
    const drivers = await getRealDrivers();
    res.json({ drivers });
  });

  // 4. Real Installed Software on Host (Windows Registry / UWP & Linux packages)
  app.get('/api/system/software', async (req, res) => {
    if (!isSupported) {
      return res.status(400).json({ errorKey: 'hostOsUnsupported', software: [] });
    }
    const softwareList = await getRealInstalledApps();
    res.json({ software: softwareList });
  });

  // 4b. Split reads for the uninstaller: the registry half and the Store
  // packages answer separately, so a refused or failed Store read keeps the
  // registry list and reports the failure instead of looking like fewer apps.
  app.get('/api/system/registered-apps', async (req, res) => {
    if (!isSupported) {
      return res.status(400).json({ errorKey: 'hostOsUnsupported', apps: [] });
    }
    const apps = await getRegisteredApps();
    res.json({ apps });
  });

  app.get('/api/system/store-apps', async (req, res) => {
    if (!isSupported) {
      return res.status(400).json({ errorKey: 'hostOsUnsupported', apps: [], unreadable: false });
    }
    const apps = await getStoreApps();
    // null means Windows refused or failed the read; [] means none installed.
    res.json({ apps: apps ?? [], unreadable: apps === null });
  });

  // 5. Real Host Services & Startup Items
  app.get('/api/system/services', async (req, res) => {
    if (!isSupported) {
      return res.status(400).json({ errorKey: 'hostOsUnsupported', services: [] });
    }
    const services = await getRealStartupItems();
    res.json({ services });
  });

  // 6. Real Host System Configuration & Registry Issues
  app.get('/api/system/configuration', async (req, res) => {
    if (!isSupported) {
      return res.status(400).json({ errorKey: 'hostOsUnsupported', configurations: [] });
    }
    const issues = await getRealRegistryIssues();
    res.json({ configurations: issues });
  });

  // 7. Real Action Triggers: Uninstall
  app.post('/api/system/uninstall', async (req, res) => {
    const result = await executeRealUninstall(req.body);
    res.json(result);
  });

  // 8. Real Action Triggers: Fix Registry Item
  app.post('/api/system/registry/fix', async (req, res) => {
    const result = await executeFixRegistryItem(req.body);
    res.json(result);
  });

  // 9. Real Action Triggers: Toggle Startup Item
  app.post('/api/system/startup/toggle', async (req, res) => {
    const result = await executeToggleStartupItem(req.body);
    res.json(result);
  });

  // 10. Real Action Triggers: System Deep Clean
  app.post('/api/system/clean', async (req, res) => {
    const raw = req.body?.targets;
    const targets = Array.isArray(raw) ? raw.filter((t: unknown) => typeof t === 'string') : undefined;
    const result = await executeDeepSystemClean(targets);
    res.json(result);
  });

  // 10b. Advanced tools: disk searches, shredder, boot time, leftovers, driver
  // backups, winget updates, process detail and the power timer.
  registerAdvancedRoutes(app);

  // 10c. Built-in updater for the unsigned Windows build.
  registerUpdaterRoutes(app, { onBeforeQuit: options.onUpdaterQuit });

  // 11. Kill Real Host Process (validated: real PID, real owner, no critical process)
  // The list and the name read are shared with the packaged app
  // (electron/killProcessIpc.js); `execAdmin` keeps the server's elevation path.
  app.post('/api/system/process/kill', async (req, res) => {
    const pid = Number(req.body?.pid);
    if (!Number.isInteger(pid) || pid <= 4) {
      return res.status(400).json({ success: false, messageKey: 'hostInvalidPidPlain' });
    }

    const name = await readProcessName(pid, { run: execAdmin });
    if (!name) {
      return res.status(404).json({ success: false, messageKey: 'hostNoProcess', messageParams: { pid } });
    }
    if (PROTECTED_PROCESSES.has(name.toLowerCase())) {
      return res
        .status(403)
        .json({ success: false, messageKey: 'hostCriticalProcess', messageParams: { name } });
    }

    try {
      if (isWindows) {
        await execAdmin('taskkill.exe', ['/PID', String(pid), '/F'], { timeout: 10000, windowsHide: true });
      } else {
        await execAdmin('kill', ['-9', String(pid)], { timeout: 10000 });
      }
      res.json({ success: true, messageKey: 'hostKillServerDone', messageParams: { name, pid } });
    } catch (err: any) {
      res
        .status(500)
        .json({ success: false, messageKey: 'hostKillError', messageParams: { message: await permissionDetail(err) } });
    }
  });

  // 12. Flush Real DNS Cache
  app.post('/api/system/dns/flush', async (req, res) => {
    try {
      if (isWindows) {
        const { stdout } = await execAsync('ipconfig /flushdns');
        const output = stdout.trim();
        res.json(
          output
            ? { success: true, message: output }
            : { success: true, messageKey: 'hostDnsWindowsDone' }
        );
      } else if (isLinux) {
        // No `|| true`: if neither tool exists, nothing was flushed.
        try {
          await execAdmin('resolvectl', ['flush-caches'], { timeout: 10000 });
        } catch {
          await execAdmin('systemd-resolve', ['--flush-caches'], { timeout: 10000 });
        }
        res.json({ success: true, messageKey: 'hostDnsLinuxDone' });
      } else {
        return res.status(400).json({ success: false, messageKey: 'hostPlatformUnsupported' });
      }
    } catch (err: any) {
      res
        .status(500)
        .json({ success: false, messageKey: 'hostDnsError', messageParams: { message: await permissionDetail(err) } });
    }
  });

  // 13. Optimize Real TCP/IP Stack
  app.post('/api/system/network/tcp-tune', async (req, res) => {
    try {
      if (isWindows) {
        await execAdmin('netsh.exe', ['int', 'tcp', 'set', 'global', 'autotuninglevel=normal'], {
          timeout: 20000,
          windowsHide: true
        });
        // netsh exits 0 even when it changes nothing, so read the setting back.
        const { stdout } = await execAdmin(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', '(Get-NetTCPSetting -SettingName Internet).AutoTuningLevelLocal'],
          { timeout: 20000, windowsHide: true, elevate: false }
        );
        const level = stdout.trim().split(/\r?\n/).pop() || '';
        if (level.toLowerCase() !== 'normal') {
          return res.status(500).json({ success: false, messageKey: 'hostTcpNotApplied', messageParams: { level } });
        }
        res.json({ success: true, messageKey: 'hostTcpWindowsDone' });
      } else if (isLinux) {
        await execAdmin('sysctl', ['-w', 'net.ipv4.tcp_fastopen=3'], { timeout: 10000 });
        const { stdout } = await execAdmin('sysctl', ['-n', 'net.ipv4.tcp_fastopen'], { timeout: 10000 });
        const level = stdout.trim();
        if (level !== '3') {
          return res.status(500).json({ success: false, messageKey: 'hostTcpNotApplied', messageParams: { level } });
        }
        res.json({ success: true, messageKey: 'hostTcpLinuxDone' });
      } else {
        return res.status(400).json({ success: false, messageKey: 'hostPlatformUnsupported' });
      }
    } catch (err: any) {
      res
        .status(500)
        .json({ success: false, messageKey: 'hostTcpError', messageParams: { message: await permissionDetail(err) } });
    }
  });

  // 14. Scan Real Plug and Play Hardware Drivers
  app.post('/api/system/drivers/scan', async (req, res) => {
    try {
      if (isWindows) {
        await execAdmin('pnputil.exe', ['/scan-devices'], { timeout: 120000, windowsHide: true });
        // Exit 0 only says pnputil ran. Read the present-device list back: a
        // scan Windows cannot enumerate is not a completed scan. pnputil
        // already ran, so a missing list is a missing confirmation, not a
        // failed scan: say so and leave the machine as it is.
        const devices = await readBack(
          hostListScript('Get-PnpDevice -PresentOnly | Select-Object -ExpandProperty InstanceId'),
          true
        );
        if (devices === null) {
          return res.json(unverified('hostScanNotVerified'));
        }
        res.json({ success: true, messageKey: 'hostScanPnpDone' });
      } else if (isLinux) {
        // No `|| true`: a missing udevadm must not report a scan that never ran.
        await execAdmin('udevadm', ['trigger'], { timeout: 60000 });
        res.json({ success: true, messageKey: 'hostScanUdevDone' });
      } else {
        return res.status(400).json({ success: false, messageKey: 'hostPlatformUnsupported' });
      }
    } catch (err: any) {
      res
        .status(500)
        .json({ success: false, messageKey: 'hostScanError', messageParams: { message: await permissionDetail(err) } });
    }
  });

  // 15. Purge host memory — the backend cannot perform or measure it.
  //     A GC in a separate PowerShell process frees nothing in the app, and
  //     `os.freemem()` around it only reflects what other processes did. The
  //     desktop app does the real (measured) purge over Electron IPC.
  app.post('/api/system/ram/purge', (_req, res) => {
    res.json({
      success: false,
      measured: false,
      scope: null,
      freedMb: 0,
      messageKey: 'hostRamNotMeasured'
    });
  });

  // 7. Real Host Running Processes
  app.get('/api/system/processes', async (req, res) => {
    try {
      const processes = await getRealProcesses();
      res.json({ processes });
    } catch (err: any) {
      res.status(500).json({ error: await failureDetailText(err), processes: [] });
    }
  });

  // 8. Real Host Storage & Disks (shared implementation)
  app.get('/api/system/disk', async (req, res) => {
    try {
      const disks = await getRealDisks();
      res.json({ disks });
    } catch (err: any) {
      res.status(500).json({ error: await failureDetailText(err), disks: [] });
    }
  });

  // 9. Real Ping / Latency Endpoint
  app.get('/api/system/ping', (req, res) => {
    res.json({
      timestamp: Date.now(),
      uptime: os.uptime()
    });
  });

  // 10. Real Speed Test Payload (1 MB)
  app.get('/api/system/speed-test', (req, res) => {
    const size = 1024 * 1024; // 1 MB
    const buffer = Buffer.alloc(size, 'X');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', size);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.send(buffer);
  });

  // 11. Whitelisted diagnostic commands for the CLI terminal
  //     The client sends a command id; nothing from the request body ever
  //     reaches a shell. Unknown ids are rejected without executing anything.
  app.get('/api/system/commands', (req, res) => {
    res.json({
      commands: COMMAND_CATALOG.filter((c) => !c.exec || c.exec[platform as 'win32' | 'linux']).map((c) => ({
        id: c.id,
        label: c.label,
        aliases: c.aliases
      }))
    });
  });

  app.post('/api/system/exec', async (req, res) => {
    const commandId = typeof req.body?.commandId === 'string' ? req.body.commandId : '';
    const definition = getCommandById(commandId);
    if (!definition) {
      return res.status(400).json({
        errorKey: 'hostCommandNotAllowed',
        error: 'Command not allowed.',
        availableCommands: COMMAND_IDS
      });
    }

    try {
      if (definition.inProcess) {
        const userInfo = os.userInfo();
        const output = definition.inProcess({
          platform,
          type: os.type(),
          release: os.release(),
          arch: os.arch(),
          hostname: os.hostname(),
          username: userInfo.username,
          uptimeSec: os.uptime(),
          cpuCount: os.cpus().length
        });
        return res.json({ output: output.trim() });
      }

      const spec = definition.exec?.[platform as 'win32' | 'linux'];
      if (!spec) {
        return res.status(400).json({
          errorKey: 'hostExecUnavailable',
          errorParams: { id: definition.id, platform },
          error: `${definition.id} is not available on ${platform}.`
        });
      }

      const { stdout, stderr } = await execAdmin(spec.bin, spec.args, {
        timeout: 10000,
        maxBuffer: 1024 * 1024,
        windowsHide: true
      });
      const rawOutput = (stdout || stderr || '').trim();
      const lines = rawOutput.split('\n').slice(0, 60).join('\n');
      return res.json({ output: lines });
    } catch (err: any) {
      return res.status(500).json({
        messageKey: 'hostCommandError',
        messageParams: { id: commandId, message: await permissionDetail(err) }
      });
    }
  });

  // Tweaks: list available tweaks
  app.get('/api/system/tweaks', (req, res) => {
    // `applied` comes from the journal: the panel shows the real state after a
    // restart instead of starting every tweak as not applied.
    res.json({ tweaks: TWEAKS, applied: [...appliedTweaks] });
  });

  // Tweaks: apply or undo a tweak
  app.post('/api/system/tweaks/apply', async (req, res) => {
    const { tweakId, action } = req.body || {};
    const tweak = getTweakById(tweakId);
    if (!tweak) {
      return res.status(400).json({
        success: false,
        messageKey: 'hostTweakMissing',
        messageParams: { id: tweakId },
        message: 'Tweak not found.'
      });
    }
    const isUndo = action === 'undo';
    // Same contract as /presets/apply: a tweak is only "applied" when every
    // step really ran, and each failure names the step that broke.
    const appliedKeys: HostMessage[] = [];
    const failedKeys: FailedStep[] = [];

    const attempt = async (step: HostMessage, run: () => Promise<unknown>): Promise<void> => {
      try {
        await run();
        appliedKeys.push(step);
      } catch (err) {
        failedKeys.push(await failedStep(step, err));
      }
    };

    try {
      // Registry entries. Apply remembers what Windows had; undo puts it back.
      if (tweak.entries) {
        for (const entry of tweak.entries) {
          const regPath = entry.path;
          const regName = entry.name;
          const target = regPath.replace('HKLM:', 'HKEY_LOCAL_MACHINE').replace('HKCU:', 'HKEY_CURRENT_USER');
          const originalKey = originalKeyOf(tweak.id, regPath, regName);
          const step: HostMessage = { key: 'hostRegistrySet', params: { name: regName } };

          if (!isUndo) {
            await rememberRegistryOriginal(originalKey, regPath, regName);
            await attempt(step, () =>
              execAdmin(
                'reg.exe',
                ['add', target, '/v', regName, '/t', normalizeRegistryType(entry.type), '/d', entry.value, '/f'],
                { timeout: 10000, windowsHide: true }
              )
            );
            continue;
          }

          const original = registryOriginals.get(originalKey);
          if (!original) {
            // Without the previous data, "undo" would write the applied value again.
            failedKeys.push({ ...step, error: '', errorKey: 'hostTweakNoOriginal' });
            continue;
          }
          if ('absent' in original) {
            // The tweak created this value: undo removes it.
            await attempt(step, () =>
              execAdmin('reg.exe', ['delete', target, '/v', regName, '/f'], { timeout: 10000, windowsHide: true })
            );
            continue;
          }
          await attempt(step, () =>
            execAdmin(
              'reg.exe',
              ['add', target, '/v', regName, '/t', REG_KIND_TO_TYPE[original.kind], '/d', original.value, '/f'],
              { timeout: 10000, windowsHide: true }
            )
          );
        }
      }

      // Services: the same rule, the previous start type is read before the change.
      if (tweak.services) {
        for (const svc of tweak.services) {
          const originalKey = originalKeyOf(tweak.id, svc.name);
          const step: HostMessage = { key: 'hostServiceStep', params: { name: svc.name } };

          if (!isUndo) {
            await rememberServiceOriginal(originalKey, svc.name);
            await attempt(step, () =>
              execAdmin('sc.exe', ['config', svc.name, `start=${scStartArg(svc.startupType)}`], {
                timeout: 10000,
                windowsHide: true
              })
            );
            continue;
          }

          const original = serviceOriginals.get(originalKey);
          if (!original) {
            failedKeys.push({ ...step, error: '', errorKey: 'hostTweakNoOriginal' });
            continue;
          }
          await attempt(step, () =>
            execAdmin('sc.exe', ['config', svc.name, `start=${scStartArg(original)}`], {
              timeout: 10000,
              windowsHide: true
            })
          );
        }
      }

      // Scripts
      const script = isUndo ? tweak.undoScript : tweak.applyScript;
      if (script) {
        const scripts = Array.isArray(script) ? script : [script];
        for (const s of scripts) {
          await attempt({ key: 'hostScriptStep' }, async () => {
            const psScript = wrapPowerShellScript(s);
            // An empty wrap means nothing would run. Counting it as applied
            // made the tweak report success without a single step.
            if (!psScript) throw new Error('El paso no tiene comando que ejecutar.');
            const tmpFile = path.join(os.tmpdir(), `nexus-tweak-${Date.now()}.ps1`);
            writePowerShellScript(tmpFile, psScript);
            try {
              await execAdmin('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpFile], { timeout: 60000, windowsHide: true, maxBuffer: 1024 * 1024 * 10 });
            } finally {
              try { fs.unlinkSync(tmpFile); } catch {}
            }
          });
        }
      }

      // Invoke script (apply only)
      if (!isUndo && tweak.invokeScript) {
        const scripts = Array.isArray(tweak.invokeScript) ? tweak.invokeScript : [tweak.invokeScript];
        for (const s of scripts) {
          await attempt({ key: 'tweakStepInvokedScript' }, async () => {
            const tmpFile = path.join(os.tmpdir(), `nexus-tweak-${Date.now()}.ps1`);
            writePowerShellScript(tmpFile, wrapPowerShellScript(s));
            try {
              await execAdmin('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpFile], { timeout: 60000, windowsHide: true, maxBuffer: 1024 * 1024 * 10 });
            } finally {
              try { fs.unlinkSync(tmpFile); } catch {}
            }
          });
        }
      }

      const success = failedKeys.length === 0 && appliedKeys.length > 0;
      if (success) {
        // A finished undo no longer needs its originals; an apply records itself.
        if (isUndo) forgetTweakOriginals(tweak.id);
        else appliedTweaks.add(tweak.id);
      }
      persistTweakState();
      res.json({
        success,
        messageKey: success ? (isUndo ? 'hostTweakUndone' : 'hostTweakApplied') : 'hostTweakFailed',
        messageParams: { name: tweak.name, applied: appliedKeys.length, failed: failedKeys.length },
        appliedKeys,
        failedKeys
      });
    } catch (err) {
      res.status(500).json({ success: false, ...(await actionFailure(err)) });
    }
  });

  // Power plan: the boost profiles used to be a UI label only. These are the
  // built-in Windows schemes; changing one is a real system change.
  /**
   * The performance profiles are Windows power schemes, and the list comes from
   * the host (`powercfg /list`). No GUID is assumed: MAX used to point at a
   * scheme this machine does not have, so it failed while the button stayed
   * highlighted. Now a profile without a scheme reports itself as unavailable.
   */
  const readPowerSchemes = async () => {
    const { stdout } = await execAdmin('powercfg.exe', ['/list'], { timeout: 10000, windowsHide: true });
    return parsePowerSchemeList(stdout);
  };

  app.get('/api/system/power-plan', async (_req, res) => {
    if (!isWindows) {
      return res.status(400).json({ success: false, messageKey: 'hostWindowsOnly' });
    }
    try {
      const { schemes, active } = await readPowerSchemes();
      res.json({ success: true, active, profiles: describeProfiles(schemes) });
    } catch (err) {
      res
        .status(500)
        .json({ success: false, messageKey: 'hostPowerReadError', messageParams: { message: await permissionDetail(err) } });
    }
  });

  app.post('/api/system/power-plan', async (req, res) => {
    const profile = String(req.body?.profile || '');
    if (!POWER_PROFILE_IDS.includes(profile)) {
      return res
        .status(400)
        .json({ success: false, messageKey: 'hostPowerUnknown', messageParams: { profile } });
    }
    if (!isWindows) {
      return res.status(400).json({ success: false, messageKey: 'hostWindowsOnly' });
    }
    try {
      const { schemes } = await readPowerSchemes();
      const plan = matchProfilePlan(schemes, profile);
      if (!plan) {
        return res.status(409).json({
          success: false,
          profile,
          messageKey: 'hostPowerMissing',
          messageParams: { name: PROFILE_SCHEME_LABEL[profile as keyof typeof PROFILE_SCHEME_LABEL] }
        });
      }
      await execAdmin('powercfg.exe', ['/setactive', plan.guid], { timeout: 10000, windowsHide: true });
      // Read the active scheme back: the label only moves when Windows agrees.
      const after = await readPowerSchemes();
      if (!after.active || after.active.guid !== plan.guid) {
        return res.status(500).json(
          after.active
            ? {
                success: false,
                profile,
                messageKey: 'hostPowerNotConfirmed',
                messageParams: { name: `"${after.active.name}"` }
              }
            : { success: false, profile, messageKey: 'hostPowerNotConfirmedNoName' }
        );
      }
      res.json({
        success: true,
        profile,
        plan,
        active: after.active,
        messageKey: 'hostPowerActive',
        messageParams: { name: after.active.name }
      });
    } catch (err) {
      res
        .status(500)
        .json({
          success: false,
          messageKey: 'hostPowerChangeError',
          messageParams: { message: await permissionDetail(err) }
        });
    }
  });

  // DNS: list presets
  app.get('/api/system/dns/presets', (req, res) => {
    res.json({
      presets: [
        { id: 'cloudflare', name: 'Cloudflare (1.1.1.1)', primary: '1.1.1.1', secondary: '1.0.0.1' },
        { id: 'google', name: 'Google (8.8.8.8)', primary: '8.8.8.8', secondary: '8.8.4.4' },
        { id: 'quad9', name: 'Quad9 (9.9.9.9)', primary: '9.9.9.9', secondary: '149.112.112.112' },
        { id: 'opendns', name: 'OpenDNS (208.67.222.222)', primary: '208.67.222.222', secondary: '208.67.220.220' },
        { id: 'adguard', name: 'AdGuard (94.140.14.14)', primary: '94.140.14.14', secondary: '94.140.15.15' },
        { id: 'default', name: 'DHCP (Automatic)', primary: '', secondary: '' },
      ]
    });
  });

  // DNS: set DNS servers
  app.post('/api/system/dns/set', async (req, res) => {
    const { primary, secondary } = req.body || {};
    if (process.platform !== 'win32') {
      return res.status(400).json({
        success: false,
        messageKey: 'hostWindowsOnly',
        message: 'Available on Windows only.'
      });
    }

    // Check the address before anything runs: `netsh` takes the string as it
    // comes, and a bad value must not reach the interface. Empty means DHCP.
    for (const value of [primary, secondary]) {
      if (value === undefined || value === null || value === '') continue;
      if (typeof value !== 'string' || !isDnsAddress(value.trim())) {
        return res.status(400).json({
          success: false,
          messageKey: 'hostDnsInvalidAddress',
          messageParams: { address: String(value) },
          message: `Invalid DNS address: ${String(value)}. Use an IPv4 or IPv6 address.`
        });
      }
    }
    const primaryAddress = typeof primary === 'string' ? primary.trim() : '';
    const secondaryAddress = typeof secondary === 'string' ? secondary.trim() : '';
    try {
      // Get active interface
      const { stdout: iface } = await execAdmin('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-NetAdapter | Where-Object { $_.Status -eq \"Up\" } | Select-Object -First 1).Name'], { timeout: 10000, windowsHide: true });
      const ifaceName = iface.trim();
      if (!ifaceName) {
        return res.status(400).json({
          success: false,
          messageKey: 'hostNoNetworkInterface',
          message: 'No active network interface found.'
        });
      }
      // netsh exits 0 even when Windows refuses the change, so both branches
      // read the interface back and only a match counts as done.
      const notApplied = () =>
        res.status(500).json({
          success: false,
          messageKey: 'hostDnsNotApplied',
          messageParams: { iface: ifaceName }
        });

      if (!primaryAddress) {
        await execAdmin('netsh', ['interface', 'ip', 'set', 'dns', `name=${ifaceName}`, 'source=dhcp'], { timeout: 10000, windowsHide: true });
        const { stdout: dhcp } = await execAdmin('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-NetIPInterface -InterfaceAlias ${psLiteral(ifaceName)} -AddressFamily IPv4).Dhcp`], { timeout: 10000, windowsHide: true });
        if (dhcp.trim() !== 'Enabled') return notApplied();
        return res.json({
          success: true,
          messageKey: 'dnsResetDone',
          messageParams: { iface: ifaceName }
        });
      }
      await execAdmin('netsh', ['interface', 'ip', 'set', 'dns', `name=${ifaceName}`, 'static', primaryAddress], { timeout: 10000, windowsHide: true });
      if (secondaryAddress) {
        await execAdmin('netsh', ['interface', 'ip', 'add', 'dns', `name=${ifaceName}`, secondaryAddress, 'index=2'], { timeout: 10000, windowsHide: true });
      }
      const { stdout: servers } = await execAdmin('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-DnsClientServerAddress -InterfaceAlias ${psLiteral(ifaceName)} -AddressFamily IPv4).ServerAddresses -join ','`], { timeout: 10000, windowsHide: true });
      const reported = servers.trim();
      const actual = reported ? reported.split(',').map((ip) => ip.trim()).filter(Boolean) : [];
      const expected = [primaryAddress, secondaryAddress].filter((ip): ip is string => Boolean(ip));
      const same = expected.length === actual.length && expected.every((ip, index) => actual[index] === ip);
      if (!same) return notApplied();
      return res.json({
        success: true,
        messageKey: 'dnsSetDone',
        messageParams: { servers: `${primaryAddress}${secondaryAddress ? ', ' + secondaryAddress : ''}`, iface: ifaceName }
      });
    } catch (err) {
      return res.status(500).json({ success: false, ...(await actionFailure(err)) });
    }
  });

  // AppX: list removable UWP apps
  app.get('/api/system/appx', async (req, res) => {
    if (process.platform !== 'win32') {
      return res.json({ apps: [] });
    }
    try {
      const { list, error } = await readHostList(
        hostListScript(
          "Get-AppxPackage -AllUsers | Where-Object { -not $_.IsFramework -and $_.Name -notmatch 'Windows|Microsoft.Windows' } | Select-Object Name, PackageFullName, Publisher, Version"
        )
      );
      res.json({ apps: list, ...(error ? { errorKey: listErrorKey(error) } : {}) });
    } catch (err) {
      res.status(500).json({ ...(await actionFailure(err)), apps: [] });
    }
  });

  // AppX: remove a package
  app.post('/api/system/appx/remove', async (req, res) => {
    const { packageFullName } = req.body || {};
    if (!packageFullName || typeof packageFullName !== 'string') {
      return res.status(400).json({
        success: false,
        messageKey: 'hostInvalidPackage',
        message: 'Invalid PackageFullName.'
      });
    }
    if (!/^[A-Za-z0-9._-]+$/.test(packageFullName)) {
      return res.status(400).json({
        success: false,
        messageKey: 'hostInvalidPackageName',
        message: 'Invalid package name.'
      });
    }
    if (process.platform !== 'win32') {
      return res.status(400).json({
        success: false,
        messageKey: 'hostWindowsOnly',
        message: 'Available on Windows only.'
      });
    }
    try {
      // A missing package used to print "Removed" from an empty pipeline. The
      // script now names the outcome, and the route trusts only that.
      // PowerShell exits 0 on non-terminating errors even with -ErrorAction Stop
      // on some DISM/AppX cmdlets, so failures are caught and exit 1. That lets
      // execAdmin detect the permission error and open the UAC prompt.
      const psScript = [
        "$ErrorActionPreference = 'Stop'",
        'try {',
        `  $pkg = Get-AppxPackage -AllUsers -Name ${psQuote(packageFullName)}`,
        "  if (-not $pkg) { Write-Output 'NOTINSTALLED'; exit 0 }",
        '  $pkg | Remove-AppxPackage -AllUsers -ErrorAction Stop',
        `  if (Get-AppxPackage -AllUsers -Name ${psQuote(packageFullName)}) { Write-Output 'STILL' } else { Write-Output 'REMOVED' }`,
        '} catch {',
        '  [Console]::Error.WriteLine($_.Exception.Message)',
        '  exit 1',
        '}'
      ].join('\r\n');
      const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
      const { stdout } = await execAdmin(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        { timeout: 60000, windowsHide: true, maxBuffer: 1024 * 1024 * 10 }
      );
      const outcome = stdout.trim().split(/\r?\n/).pop() || '';
      if (outcome === 'NOTINSTALLED') {
        return res.status(404).json({
          success: false,
          messageKey: 'hostAppxNotInstalled',
          messageParams: { name: packageFullName }
        });
      }
      if (outcome !== 'REMOVED') {
        return res.status(500).json({
          success: false,
          messageKey: 'hostAppxStillInstalled',
          messageParams: { name: packageFullName }
        });
      }
      res.json({ success: true, messageKey: 'hostAppxRemoved' });
    } catch (err) {
      res.status(500).json({ success: false, ...(await actionFailure(err)) });
    }
  });

  // Windows Features: list optional features
  app.get('/api/system/features', async (req, res) => {
    if (process.platform !== 'win32') {
      return res.json({ features: [] });
    }
    try {
      const { list, error } = await readHostList(
        hostListScript('Get-WindowsOptionalFeature -Online | Select-Object FeatureName, State')
      );
      res.json({ features: list, ...(error ? { errorKey: listErrorKey(error) } : {}) });
    } catch (err) {
      res.status(500).json({ ...(await actionFailure(err)), features: [] });
    }
  });

  // Windows Features: enable/disable
  app.post('/api/system/features/toggle', async (req, res) => {
    const { featureName, enable } = req.body || {};
    if (!featureName || typeof featureName !== 'string') {
      return res.status(400).json({
        success: false,
        messageKey: 'hostInvalidFeature',
        message: 'Invalid FeatureName.'
      });
    }
    if (!/^[A-Za-z0-9._-]+$/.test(featureName)) {
      return res.status(400).json({
        success: false,
        messageKey: 'hostInvalidFeatureName',
        message: 'Invalid feature name.'
      });
    }
    // `enable` picks the cmdlet. A truthy string such as "false" used to turn
    // the feature ON, so the type is checked here, not the truthiness.
    if (typeof enable !== 'boolean') {
      return res.status(400).json({
        success: false,
        messageKey: 'hostInvalidFeatureState',
        message: 'Invalid enable value: it must be true or false.'
      });
    }
    if (process.platform !== 'win32') {
      return res.status(400).json({
        success: false,
        messageKey: 'hostWindowsOnly',
        message: 'Available on Windows only.'
      });
    }
    try {
      const cmd = enable ? 'Enable-WindowsOptionalFeature' : 'Disable-WindowsOptionalFeature';
      // The old reply echoed the requested state. Read it back instead.
      // The DISM cmdlet prints "requires elevation" but PowerShell still exits
      // 0, so the route never saw the permission error and never opened UAC.
      // Catch it and exit 1 so execAdmin retries elevated.
      const psScript = [
        "$ErrorActionPreference = 'Stop'",
        'try {',
        `  ${cmd} -FeatureName ${psQuote(featureName)} -Online -NoRestart -ErrorAction Stop | Out-Null`,
        `  $state = (Get-WindowsOptionalFeature -Online -FeatureName ${psQuote(featureName)} -ErrorAction Stop).State`,
        '  Write-Output ([string]$state)',
        '} catch {',
        '  [Console]::Error.WriteLine($_.Exception.Message)',
        '  exit 1',
        '}'
      ].join('\r\n');
      const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
      const { stdout } = await execAdmin(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        { timeout: 120000, windowsHide: true, maxBuffer: 1024 * 1024 * 10 }
      );
      const state = stdout.trim().split(/\r?\n/).pop() || '';
      const wanted = enable ? 'Enabled' : 'Disabled';
      const pending = enable ? 'EnablePending' : 'DisablePending';
      if (state === wanted || state === pending) {
        return res.json({
          success: true,
          // Pending means Windows will finish only after a restart: do not
          // claim the feature is already on or off.
          messageKey: state === pending ? 'hostFeaturePendingRestart' : enable ? 'hostFeatureEnabled' : 'hostFeatureDisabled',
          messageParams: { name: featureName }
        });
      }
      return res.status(500).json({
        success: false,
        messageKey: 'hostFeatureStateUnchanged',
        messageParams: { name: featureName, state }
      });
    } catch (err) {
      res.status(500).json({ success: false, ...(await actionFailure(err)) });
    }
  });

  // Apps: list catalog
  app.get('/api/system/apps/catalog', (req, res) => {
    res.json({ apps: APP_CATALOG });
  });

  // Apps: install via winget
  app.post('/api/system/apps/install', async (req, res) => {
    const { wingetId } = req.body || {};
    if (!wingetId || typeof wingetId !== 'string' || !/^[A-Za-z0-9._+-]+$/.test(wingetId)) {
      return res.status(400).json({
        success: false,
        messageKey: 'hostInvalidWinget',
        message: 'Invalid WingetId.'
      });
    }
    if (process.platform !== 'win32') {
      return res.status(400).json({
        success: false,
        messageKey: 'hostWindowsOnly',
        message: 'Available on Windows only.'
      });
    }
    try {
      await execAdmin('winget', ['install', '--id', wingetId, '--silent', '--accept-package-agreements', '--accept-source-agreements'], { timeout: 300000, windowsHide: true, maxBuffer: 1024 * 1024 * 10 });
      // Exit 0 is winget's own report. Read the installed list back and look for
      // the package id, which is ASCII and stays the same in every language.
      let listed = '';
      try {
        ({ stdout: listed } = await execAdmin(
          'winget',
          ['list', '--id', wingetId, '--exact', '--accept-source-agreements'],
          { timeout: 120000, windowsHide: true, maxBuffer: 1024 * 1024 * 10, elevate: false }
        ));
      } catch {
        // The install command ended. Without the list there is nothing to read,
        // so the result is unverified, not a failure.
        return res.json(unverified('hostWingetNotVerified'));
      }
      if (!listed.toLowerCase().includes(wingetId.toLowerCase())) {
        return res.status(500).json({
          success: false,
          messageKey: 'hostWingetNotInstalled',
          messageParams: { id: wingetId }
        });
      }
      res.json({ success: true, messageKey: 'hostWingetInstalled', messageParams: { id: wingetId } });
    } catch (err) {
      res.status(500).json({ success: false, ...(await actionFailure(err)) });
    }
  });

  // Presets: list
  app.get('/api/system/presets', (req, res) => {
    res.json({ presets: PRESETS });
  });

  // Presets: apply
  app.post('/api/system/presets/apply', async (req, res) => {
    const { presetId } = req.body || {};
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      return res.status(400).json({
        success: false,
        messageKey: 'hostPresetNotFound',
        message: 'Preset not found.'
      });
    }
    // A preset is only "applied" when every tweak in it really applied. Each
    // sub-step reports its own failure instead of being swallowed, and the
    // response carries per-tweak detail so the UI does not have to guess.
    const appliedKeys: HostMessage[] = [];
    const failedKeys: FailedStep[] = [];

    for (const tweakId of preset.tweakIds) {
      const tweak = getTweakById(tweakId);
      if (!tweak) {
        failedKeys.push({ key: 'hostTweakMissing', params: { id: tweakId }, error: '' });
        continue;
      }

      const problems: FailedStep[] = [];
      const attempt = async (step: HostMessage, run: () => Promise<unknown>) => {
        try {
          await run();
        } catch (err) {
          problems.push(await failedStep(step, err));
        }
      };

      if (tweak.entries) {
        for (const entry of tweak.entries) {
          const regPath = entry.path.replace('HKLM:', 'HKEY_LOCAL_MACHINE').replace('HKCU:', 'HKEY_CURRENT_USER');
          // Same key and same memory as /tweaks/apply, so undo finds the values
          // this route changed and puts back the previous ones.
          const originalKey = originalKeyOf(tweak.id, entry.path, entry.name);
          await rememberRegistryOriginal(originalKey, entry.path, entry.name);
          await attempt({ text: entry.name }, () => execAdmin('reg.exe', ['add', regPath, '/v', entry.name, '/t', normalizeRegistryType(entry.type), '/d', entry.value, '/f'], { timeout: 10000, windowsHide: true }));
        }
      }

      if (tweak.services) {
        for (const svc of tweak.services) {
          const originalKey = originalKeyOf(tweak.id, svc.name);
          await rememberServiceOriginal(originalKey, svc.name);
          await attempt({ key: 'hostServiceStep', params: { name: svc.name } }, () => execAdmin('sc.exe', ['config', svc.name, `start=${scStartArg(svc.startupType)}`], { timeout: 10000, windowsHide: true }));
        }
      }

      if (tweak.applyScript) {
        const scripts = Array.isArray(tweak.applyScript) ? tweak.applyScript : [tweak.applyScript];
        for (const s of scripts) {
          await attempt({ key: 'hostScriptStep' }, async () => {
            const tmpFile = path.join(os.tmpdir(), `nexus-preset-${Date.now()}.ps1`);
            writePowerShellScript(tmpFile, wrapPowerShellScript(s));
            try {
              await execAdmin('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpFile], { timeout: 60000, windowsHide: true, maxBuffer: 1024 * 1024 * 10 });
            } finally {
              try { fs.unlinkSync(tmpFile); } catch {}
            }
          });
        }
      }

      if (problems.length > 0) {
        for (const problem of problems) {
          failedKeys.push({
            text: tweak.name,
            error: problem.error,
            errorKey: problem.errorKey,
            errorParams: problem.errorParams
          });
        }
      } else {
        appliedTweaks.add(tweak.id);
        appliedKeys.push({ text: tweak.name });
      }
    }

    persistTweakState();
    const success = failedKeys.length === 0 && appliedKeys.length > 0;
    res.json({
      success,
      messageKey: success ? 'hostPresetApplied' : 'hostPresetFailed',
      messageParams: { name: preset.name, applied: appliedKeys.length, failed: failedKeys.length },
      appliedKeys,
      failedKeys
    });
  });

  // Scheduled Tasks: list telemetry-related tasks
  app.get('/api/system/scheduled-tasks', async (req, res) => {
    if (process.platform !== 'win32') {
      return res.json({ tasks: [] });
    }
    try {
      const { list, error } = await readHostList(
        hostListScript(
          "Get-ScheduledTask | Where-Object { $_.TaskName -match 'Telemetry|CEIP|SQM|CompatTel|ProgramDataUpdater|Consolidator' } | Select-Object TaskName, TaskPath, State"
        )
      );
      res.json({ tasks: list, ...(error ? { errorKey: listErrorKey(error) } : {}) });
    } catch (err) {
      res.status(500).json({ ...(await actionFailure(err)), tasks: [] });
    }
  });

  // Scheduled Tasks: disable
  app.post('/api/system/scheduled-tasks/disable', async (req, res) => {
    const { taskPath, taskName } = req.body || {};
    // Both values end up inside a .ps1 executed with -ExecutionPolicy Bypass:
    // validate before anything else, exactly like /appx/remove and /features/toggle.
    if (!isValidTaskName(taskName)) {
      return res.status(400).json({
        success: false,
        messageKey: 'hostTaskNameInvalid',
        message: 'Invalid TaskName.'
      });
    }
    const resolvedTaskPath = taskPath === undefined || taskPath === null || taskPath === '' ? '\\' : taskPath;
    if (!isValidTaskPath(resolvedTaskPath)) {
      return res.status(400).json({
        success: false,
        messageKey: 'hostTaskPathInvalid',
        message: 'Invalid TaskPath.'
      });
    }
    if (process.platform !== 'win32') {
      return res.status(400).json({
        success: false,
        messageKey: 'hostWindowsOnly',
        message: 'Available on Windows only.'
      });
    }
    try {
      const psScript = buildDisableScheduledTaskScript(taskName, resolvedTaskPath);
      const tmpFile = path.join(os.tmpdir(), `nexus-taskdis-${Date.now()}.ps1`);
      writePowerShellScript(tmpFile, psScript);
      try {
        await execAdmin('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpFile], { timeout: 30000, windowsHide: true, maxBuffer: 1024 * 1024 * 10 });
      } finally {
        try { fs.unlinkSync(tmpFile); } catch {}
      }
      // The script prints "Done" before the state is read. Ask Windows for the
      // task state, worded by Windows itself so no language is assumed.
      // A read error is not a failed change: Windows took the request, and the
      // state is simply unknown.
      const list = await readBack(
        hostListScript(
          `(Get-ScheduledTask -TaskPath ${psLiteral(resolvedTaskPath)} -TaskName ${psLiteral(taskName)}).State`
        )
      );
      if (list === null) {
        return res.json(unverified('hostTaskNotVerified'));
      }
      const taskState = String(list[0] ?? '').trim();
      if (taskState !== 'Disabled') {
        return res.status(500).json({
          success: false,
          messageKey: 'hostTaskStateUnchanged',
          messageParams: { name: taskName, state: taskState || '—' }
        });
      }
      res.json({ success: true, messageKey: 'hostTaskDisabled', messageParams: { name: taskName } });
    } catch (err) {
      res.status(500).json({ success: false, ...(await actionFailure(err)) });
    }
  });

  // Windows Services: list
  app.get('/api/system/win-services', async (req, res) => {
    if (process.platform !== 'win32') {
      return res.json({ services: [] });
    }
    try {
      const { list, error } = await readHostList(
        hostListScript('Get-Service | Select-Object Name, DisplayName, Status, StartType')
      );
      res.json({ services: list, ...(error ? { errorKey: listErrorKey(error) } : {}) });
    } catch (err) {
      res.status(500).json({ ...(await actionFailure(err)), services: [] });
    }
  });

  // Windows Services: change startup type
  app.post('/api/system/win-services/set', async (req, res) => {
    const { name, startupType } = req.body || {};
    if (!name || typeof name !== 'string' || !/^[A-Za-z0-9._-]+$/.test(name)) {
      return res.status(400).json({
        success: false,
        messageKey: 'hostServiceNameInvalid',
        message: 'Invalid service name.'
      });
    }
    const validTypes = ['Automatic', 'Manual', 'Disabled'];
    if (!validTypes.includes(startupType)) {
      return res.status(400).json({
        success: false,
        messageKey: 'hostServiceStartupInvalid',
        message: 'Invalid startup type.'
      });
    }
    if (process.platform !== 'win32') {
      return res.status(400).json({
        success: false,
        messageKey: 'hostWindowsOnly',
        message: 'Available on Windows only.'
      });
    }
    try {
      await execAdmin('sc.exe', ['config', name, `start=${scStartArg(startupType)}`], { timeout: 10000, windowsHide: true });
      // sc.exe exits 0 even on a refused change: ask Windows for the start type
      // it kept, and report an error when it is not the one requested.
      const { stdout: appliedType } = await execAdmin('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Service -Name ${psLiteral(name)}).StartType`], { timeout: 10000, windowsHide: true });
      // A delayed automatic service is still automatic: Windows reports
      // AutomaticDelayedStart for the same start type the request asked for.
      const reported = appliedType.trim().toLowerCase();
      const applied = reported === 'automaticdelayedstart' ? 'automatic' : reported;
      if (applied !== startupType.toLowerCase()) {
        return res.status(500).json({
          success: false,
          messageKey: 'hostServiceStartNotApplied',
          messageParams: { name }
        });
      }
      res.json({
        success: true,
        messageKey: 'hostServiceUpdated',
        messageParams: { name, startupType }
      });
    } catch (err) {
      res.status(500).json({ success: false, ...(await actionFailure(err)) });
    }
  });

  // Vite integration
  if (!isProd) {
    // Imported lazily so the packaged server does not carry the dev server.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      logLevel: 'silent',
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  return app;
}

function listenOnPort(app: express.Express, port: number, attemptsLeft = 10) {
  const platform = os.platform();
  const serverInstance = app.listen(port, '127.0.0.1', () => {
    console.log(`[Nexus Optimizer] Server running at http://127.0.0.1:${port} on ${platform} (${platform === 'linux' ? getLinuxDistroName() : 'Windows'})`);
    console.log('[Nexus Optimizer] API protegida: solo loopback + cookie de sesión obligatoria.');
  });

  serverInstance.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      console.warn(`[Nexus Optimizer] Port ${port} busy, trying next port ${port + 1}...`);
      listenOnPort(app, port + 1, attemptsLeft - 1);
    } else {
      console.error('[Nexus Optimizer] Server error:', err);
    }
  });
}

async function startServer() {
  const app = await createApp();
  listenOnPort(app, Number(process.env.PORT) || 3000);
}

/**
 * Starts the real API on loopback and resolves once it is listening.
 *
 * The Electron shell uses port 0 so two copies of the app can run at once
 * without fighting over 3000; the renderer only ever learns the actual port
 * through the preload bridge.
 */
export interface ApiServerHandle {
  port: number;
  close: () => Promise<void>;
}

export async function startApiServer(
  port = 0,
  options: { sessionToken?: string; onUpdaterQuit?: () => void } = {}
): Promise<ApiServerHandle> {
  if (options.sessionToken !== undefined) {
    if (typeof options.sessionToken !== 'string' || options.sessionToken.length < 32) {
      throw new Error('Invalid session token');
    }
    SESSION_TOKEN = options.sessionToken;
    headerTokenRequired = true;
  }
  const app = await createApp({ onUpdaterQuit: options.onUpdaterQuit });

  return new Promise<ApiServerHandle>((resolve, reject) => {
    const server: http.Server = app.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const boundPort = typeof address === 'object' && address ? address.port : port;
      console.log(`[Nexus Optimizer] API en http://127.0.0.1:${boundPort}`);
      resolve({
        port: boundPort,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
    server.on('error', reject);
  });
}

// Only a real entry point (`npm run dev` / `npm start`) brings the server up on
// import: the integration tests mount it themselves and the Electron shell
// starts it explicitly with startApiServer().
const isEntryPoint = Boolean(process.argv[1]) &&
  path.resolve(process.argv[1] as string) === __filename;

if (!process.env.VITEST && isEntryPoint) {
  startServer();
}

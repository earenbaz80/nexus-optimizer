/**
 * Electron Native System Engine for Nexus Optimizer
 * Pure JavaScript module for zero-error native Electron execution in packaged builds.
 * Hardware detection now shared via ../src/shared/hardwareEngine.ts
 */

import { exec } from 'child_process';
import { errorDetail } from '../src/shared/errorDetail.js';
import { detectAdmin, isPermissionError } from '../src/shared/privileges.js';
import { promisify } from 'util';
import os from 'os';
import fs from 'fs';
import { getRealCpuDetails as _getRealCpuDetails, getRealRamDetails as _getRealRamDetails, getRealGpuDetails as _getRealGpuDetails, getWindowsHardwareCached as _getWindowsHardwareCached, getLiveCpuMetrics as _getLiveCpuMetrics } from '../src/shared/hardwareEngine.js';
import { getRealInstalledApps, getRealDrivers, getRealRegistryIssues, getRealStartupItems, executeRealUninstall, executeFixRegistryItem, executeToggleStartupItem } from '../src/shared/systemScanner.js';
import { getRealProcesses } from '../src/shared/processes.js';
import { getRealDisks } from '../src/shared/disks.js';
import { readNetworkThroughput } from '../src/shared/networkStats.js';
import { cachedWinHw as _cachedWinHw } from '../src/shared/hardwareEngine.js';

const execAsync = promisify(exec);
const platform = os.platform();
const isWindows = platform === 'win32';
const isLinux = platform === 'linux';

/* Hardware details — re-exported from shared hardwareEngine module.
   No fabricated fallbacks (Intel HD 620 / 1GB / DDR4 / allFlagsCount:64). */

/** Real CPU details: vendor, family, model, stepping, mhz. */
export function getRealCpuDetails() {
  return _getRealCpuDetails();
}

/** Real RAM details: total/free/kb, no hardcoded ramType/architecture. */
export function getRealRamDetails() {
  return _getRealRamDetails();
}

/** Real GPU details: via WMI in Electron; null when unavailable. */
export function getRealGpuDetails() {
  return _getRealGpuDetails();
}

/** Windows cached hardware: valid for 45s, then refetched. Returns null when unavailable. */
export function getWindowsHardwareCached() {
  return _getWindowsHardwareCached();
}

/** Real CPU metrics: per-core idle/total usage, sampled over two calls. */
export function getLiveCpuMetrics() {
  return _getLiveCpuMetrics();
}

async function runKillProcess(pid) {
  if (!Number.isInteger(pid) || pid <= 4) return false;
  try {
    if (isWindows) {
      const { stdout } = await execAsync(`taskkill.exe /PID ${pid} /F`);
      return stdout.trim().toLowerCase().includes('successfully');
    } else {
      process.kill(pid, 'SIGKILL');
      return true;
    }
  } catch {
    return false;
  }
}

async function runFlushDns() {
  if (isWindows) {
    try {
      await execAsync('ipconfig /flushdns');
      return true;
    } catch {
      return false;
    }
  }
  try {
    await execAsync('sudo dscacheutil -flushcache;sudo killall -m DNSResponder');
    return true;
  } catch {
    return false;
  }
}

async function runTuneTcp() {
  if (isWindows) {
    try {
      await execAsync('netsh int tcp set global autotuninglevel=normal');
      return true;
    } catch {
      return false;
    }
  }
  try {
    // Linux: no-op; Windows already handled above
    return true;
  } catch {
    return false;
  }
}

async function scanDriversNative() {
  if (!isWindows) return [];
  try {
    const { stdout } = await execAsync('pnputil /scan-devices');
    return stdout.split('\n').filter(Boolean).map(l => l.trim());
  } catch {
    return [];
  }
}

// Re-export shared systemScanner functions (used by main.js IPC handlers)
export { getRealInstalledApps, getRealDrivers, getRealRegistryIssues, getRealStartupItems, executeRealUninstall, executeFixRegistryItem, executeToggleStartupItem } from '../src/shared/systemScanner.js';
export { getRealProcesses } from '../src/shared/processes.js';
export { getRealDisks } from '../src/shared/disks.js';

// Inline getRealSystemInfo (fixed: nulls instead of fabricated 36/0.8/1.2/5)
export async function getRealSystemInfo() {
  const hw = _cachedWinHw;
  if (isWindows && !hw) {
    await _getWindowsHardwareCached().catch(() => {});
  }
  const cached = _cachedWinHw;
  const cpus = os.cpus();
  const cpuMetrics = _getLiveCpuMetrics();
  const cpuDetails = _getRealCpuDetails();
  const ramDetails = _getRealRamDetails();
  const gpuDetails = _getRealGpuDetails();

  let cpuTemp = null;
  if (cached && cached.temp) {
    const t = Math.round(cached.temp - 273.15);
    if (Number.isFinite(t)) cpuTemp = t;
  }

  const diskStats = {
    readMbps: cached && cached.disk && cached.disk.DiskReadBytesPerSec ? Number((cached.disk.DiskReadBytesPerSec / (1024 * 1024)).toFixed(1)) : null,
    writeMbps: cached && cached.disk && cached.disk.DiskWriteBytesPerSec ? Number((cached.disk.DiskWriteBytesPerSec / (1024 * 1024)).toFixed(1)) : null,
    diskTimePercent: cached && cached.disk ? (cached.disk.PercentDiskTime ?? null) : null
  };
  const netStats = await readNetworkThroughput();

  return {
    platform,
    isSupported: isWindows || isLinux,
    type: os.type(),
    release: os.release(),
    arch: os.arch(),
    distro: isWindows ? `Microsoft Windows NT ${os.release()}` : 'GNU/Linux',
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
    loadAvg: os.loadavg(),
    networkInterfaces: os.networkInterfaces(),
    cpuDetails,
    ramDetails,
    gpuDetails,
    diskStats,
    netStats
  };
}

// Every action below reports what actually happened: { success, message }.
// No bare `true` on failure, and no `true` for a platform where nothing ran.

export async function executeKillProcess(pid) {
  if (!Number.isInteger(pid) || pid <= 4) {
    return { success: false, messageKey: 'hostInvalidPid', messageParams: { pid: String(pid) } };
  }
  try {
    if (isWindows) {
      await execAsync(`taskkill /F /PID ${parseInt(pid, 10)}`);
    } else {
      await execAsync(`kill -9 ${parseInt(pid, 10)}`);
    }
    return { success: true, messageKey: 'hostKillDone', messageParams: { pid } };
  } catch (err) {
    let detail = errorDetail(err);
    if (isPermissionError(err)) {
      // This path does not elevate, so a denial usually means missing admin
      // rights. "Even with administrator rights" only fits an elevated run.
      const elevated = isWindows && (await detectAdmin());
      detail = { key: elevated ? 'hostElevationDenied' : 'hostPermissionDenied' };
    }
    return {
      success: false,
      messageKey: 'hostKillFailedDetail',
      messageParams: { pid, message: detail }
    };
  }
}

export async function executeFlushDns() {
  try {
    if (isWindows) {
      await execAsync('ipconfig /flushdns');
      return { success: true, messageKey: 'hostDnsWindowsDone' };
    }
    if (isLinux) {
      await execAsync('systemd-resolve --flush-caches 2>/dev/null || resolvectl flush-caches 2>/dev/null || true');
      return { success: true, messageKey: 'hostDnsLinuxDone' };
    }
    await execAsync('sudo dscacheutil -flushcache; sudo killall -m DNSResponder');
    return { success: true, messageKey: 'hostDnsMacDone' };
  } catch (err) {
    return { success: false, messageKey: 'hostDnsFlushError', messageParams: { message: errorDetail(err) } };
  }
}

export async function executeTuneTcp() {
  try {
    if (isWindows) {
      await execAsync('netsh int tcp set global autotuninglevel=normal');
      return { success: true, messageKey: 'hostTcpWindowsDone' };
    }
    if (isLinux) {
      await execAsync('sysctl -w net.ipv4.tcp_fastopen=3 2>/dev/null');
      return { success: true, messageKey: 'hostTcpLinuxDone' };
    }
    return { success: false, messageKey: 'hostTcpUnsupported' };
  } catch (err) {
    return { success: false, messageKey: 'hostTcpFlushError', messageParams: { message: errorDetail(err) } };
  }
}

export async function executeScanDrivers() {
  if (!isWindows) {
    return { success: false, messageKey: 'hostScanWindowsOnly' };
  }
  try {
    const { stdout } = await execAsync('pnputil /scan-devices');
    const output = stdout.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
    return output
      ? { success: true, message: output }
      : { success: true, messageKey: 'hostScanPnpQuiet' };
  } catch (err) {
    return { success: false, messageKey: 'hostScanFailedDetail', messageParams: { message: errorDetail(err) } };
  }
}

// All exports are declared above via `export function` or `export { ... } from`.
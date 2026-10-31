/**
 * Electron Native System Engine for Nexus Optimizer
 * Pure JavaScript module for zero-error native Electron execution in packaged builds.
 * Hardware detection now shared via ../src/shared/hardwareEngine.ts
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import fs from 'fs';
import { getRealCpuDetails as _getRealCpuDetails, getRealRamDetails as _getRealRamDetails, getRealGpuDetails as _getRealGpuDetails, getWindowsHardwareCached as _getWindowsHardwareCached, getLiveCpuMetrics as _getLiveCpuMetrics } from '../src/shared/hardwareEngine.js';
import { getRealInstalledApps, getRealDrivers, getRealRegistryIssues, getRealStartupItems, executeRealUninstall, executeFixRegistryItem, executeToggleStartupItem } from '../src/server/systemScanner.js';
import { getRealProcesses } from '../src/shared/processes.js';
import { getRealDisks } from '../src/shared/disks.js';
import { cachedWinHw as _cachedWinHw } from '../src/shared/hardwareEngine.js';

const execAsync = promisify(exec);
const platform = os.platform();
const isWindows = platform === 'win32';
const isLinux = platform === 'linux';

async function runPowerShell(command) {
  if (!isWindows) return '';
  try {
    const encodedCommand = Buffer.from(command, 'utf16le').toString('base64');
    const { stdout } = await execAsync(`powershell.exe -NoProfile -NonInteractive -EncodedCommand ${encodedCommand}`, {
      maxBuffer: 1024 * 1024 * 10,
      timeout: 15000
    });
    return stdout.trim();
  } catch (err) {
    console.warn('PowerShell execution warning:', err.message || err);
    return err.stdout || '';
  }
}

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
export { getRealInstalledApps, getRealDrivers, getRealRegistryIssues, getRealStartupItems, executeRealUninstall, executeFixRegistryItem, executeToggleStartupItem } from '../src/server/systemScanner.js';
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
    diskStats
  };
}

export async function executeKillProcess(pid) {
  if (!Number.isInteger(pid) || pid <= 4) return false;
  try {
    if (isWindows) {
      await execAsync(`taskkill /F /PID ${parseInt(pid, 10)}`);
    } else {
      await execAsync(`kill -9 ${parseInt(pid, 10)}`);
    }
    return true;
  } catch {
    return false;
  }
}

export async function executeFlushDns() {
  if (isWindows) {
    try {
      await execAsync('ipconfig /flushdns');
      return true;
    } catch {
      return false;
    }
  }
  try {
    await execAsync('sudo dscacheutil -flushcache; sudo killall -m DNSResponder');
    return true;
  } catch {
    return false;
  }
}

export async function executeTuneTcp() {
  if (isWindows) {
    try {
      await execAsync('netsh int tcp set global autotuninglevel=normal');
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

export async function executeScanDrivers() {
  if (!isWindows) return [];
  try {
    const { stdout } = await execAsync('pnputil /scan-devices');
    return stdout.split('\n').filter(Boolean).map(l => l.trim());
  } catch {
    return [];
  }
}

// All exports are declared above via `export function` or `export { ... } from`.
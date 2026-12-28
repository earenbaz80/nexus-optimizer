/**
 * Electron Native System Engine for Nexus Optimizer
 * Pure JavaScript module for zero-error native Electron execution in packaged builds.
 * Hardware detection now shared via ../src/shared/hardwareEngine.ts
 */

import { exec } from 'child_process';
import { permissionDetail } from '../src/shared/privileges.js';
import { promisify } from 'util';
import os from 'os';
import fs from 'fs';
import { getRealCpuDetails as _getRealCpuDetails, getRealRamDetails as _getRealRamDetails, getRealGpuDetails as _getRealGpuDetails, getRealGpuTemp as _getRealGpuTemp, getWindowsHardwareCached as _getWindowsHardwareCached, getLiveCpuMetrics as _getLiveCpuMetrics, CPU_SAMPLE_WINDOW_MS } from '../src/shared/hardwareEngine.js';
import { getRealInstalledApps, getRegisteredApps, getStoreApps, getRealDrivers, getRealRegistryIssues, getRealStartupItems, executeRealUninstall, executeFixRegistryItem, executeToggleStartupItem } from '../src/shared/systemScanner.js';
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

/** Real GPU temperature in °C, or null when no sensor answered. */
export function getRealGpuTemp() {
  return _getRealGpuTemp();
}

/** Windows cached hardware: valid for 45s, then refetched. Returns null when unavailable. */
export function getWindowsHardwareCached() {
  return _getWindowsHardwareCached();
}

/** Real CPU metrics: per-core idle/total usage, sampled over two calls. */
export function getLiveCpuMetrics() {
  return _getLiveCpuMetrics();
}

/* The old runKillProcess, runFlushDns, runTuneTcp and scanDriversNative helpers
   are gone: nothing called them, and runTuneTcp returned true without doing
   anything. The execute* functions below are the only entry points. */

// Re-export shared systemScanner functions (used by main.js IPC handlers)
export { getRealInstalledApps, getRegisteredApps, getStoreApps, getRealDrivers, getRealRegistryIssues, getRealStartupItems, executeRealUninstall, executeFixRegistryItem, executeToggleStartupItem } from '../src/shared/systemScanner.js';
export { getRealProcesses } from '../src/shared/processes.js';
export { getRealDisks } from '../src/shared/disks.js';

/** The distribution name from /etc/os-release, or null when it cannot be read. */
function linuxDistro() {
  try {
    const raw = fs.readFileSync('/etc/os-release', 'utf8');
    const line = raw.split('\n').find((item) => item.startsWith('PRETTY_NAME='));
    return line ? line.slice('PRETTY_NAME='.length).replace(/^"|"$/g, '') : null;
  } catch {
    return null;
  }
}

/* Last network sample. The counters come from a PowerShell query; the answer
   does not wait for it, so the previous sample is served and the fresh one is
   used by the next poll. */
let lastNetStats = null;

// Inline getRealSystemInfo (fixed: nulls instead of fabricated 36/0.8/1.2/5)
export async function getRealSystemInfo() {
  // The WMI snapshot takes seconds on a cold start (temperature, disk counters,
  // physical memory type, GPU). RAM, CPU usage, cores and the CPU model come
  // from `os`, so the first snapshot answers now and the snapshot fills the
  // rest behind it: the next poll reads the cache this query fills.
  if (isWindows) _getWindowsHardwareCached().catch(() => {});
  const cached = _cachedWinHw;
  const cpus = os.cpus();
  let cpuMetrics = _getLiveCpuMetrics();
  if (!cpuMetrics) {
    // The first call has no previous sample to compare with. A full sample
    // window measures the load instead of leaving the header empty until the
    // next poll.
    await new Promise((resolve) => setTimeout(resolve, CPU_SAMPLE_WINDOW_MS));
    cpuMetrics = _getLiveCpuMetrics();
  }
  const cpuDetails = _getRealCpuDetails();
  const ramDetails = _getRealRamDetails();
  const gpuDetails = _getRealGpuDetails();
  const gpuTemp = _getRealGpuTemp();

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
  const netStats = lastNetStats ?? { downMbps: null, upMbps: null, windowSec: null };
  readNetworkThroughput()
    .then((sample) => {
      lastNetStats = sample;
    })
    .catch(() => {});

  return {
    platform,
    isSupported: isWindows || isLinux,
    type: os.type(),
    release: os.release(),
    arch: os.arch(),
    distro: isWindows ? `Microsoft Windows NT ${os.release()}` : linuxDistro(),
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
    // Node reports [0, 0, 0] on Windows, which reads as a real load.
    loadAvg: isLinux ? os.loadavg() : null,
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
    // This path does not elevate, so a denial usually means missing admin
    // rights. "Even with administrator rights" only fits an elevated run.
    return {
      success: false,
      messageKey: 'hostKillFailedDetail',
      messageParams: { pid, message: await permissionDetail(err) }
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
      // Each tool is tried on its own: `|| true` used to hide the case where
      // neither exists and the app reported a flush that never happened.
      const attempts = [
        ['resolvectl', ['flush-caches']],
        ['systemd-resolve', ['--flush-caches']]
      ];
      const errors = [];
      for (const [binary, args] of attempts) {
        try {
          await execAsync([binary, ...args].join(' '));
          return { success: true, messageKey: 'hostDnsLinuxDone' };
        } catch (err) {
          // `err.message` starts with `Command failed: <command line>`, which
          // says nothing about the cause: send what the tool printed instead.
          const detail = await permissionDetail(err);
          const reason =
            typeof detail === 'string' && detail && !/^command failed:/i.test(detail)
              ? detail
              : 'the system denied the action';
          errors.push(`${binary}: ${reason}`);
        }
      }
      return {
        success: false,
        messageKey: 'hostDnsFlushError',
        messageParams: { message: errors.join(' | ') }
      };
    }
    await execAsync('sudo dscacheutil -flushcache; sudo killall -m DNSResponder');
    return { success: true, messageKey: 'hostDnsMacDone' };
  } catch (err) {
    return { success: false, messageKey: 'hostDnsFlushError', messageParams: { message: await permissionDetail(err) } };
  }
}

export async function executeTuneTcp() {
  try {
    if (isWindows) {
      await execAsync('netsh int tcp set global autotuninglevel=normal');
      return { success: true, messageKey: 'hostTcpWindowsDone' };
    }
    if (isLinux) {
      // No `2>/dev/null`: a failure must reach the caller, not end in 0.
      await execAsync('sysctl -w net.ipv4.tcp_fastopen=3');
      return { success: true, messageKey: 'hostTcpLinuxDone' };
    }
    return { success: false, messageKey: 'hostTcpUnsupported' };
  } catch (err) {
    return { success: false, messageKey: 'hostTcpFlushError', messageParams: { message: await permissionDetail(err) } };
  }
}

export async function executeScanDrivers() {
  if (!isWindows) {
    return { success: false, messageKey: 'hostScanWindowsOnly' };
  }
  try {
    await execAsync('pnputil /scan-devices', { timeout: 120000 });
  } catch (err) {
    return { success: false, messageKey: 'hostScanFailedDetail', messageParams: { message: await permissionDetail(err) } };
  }
  // Exit 0 only says pnputil ran. Read the present devices back, as the local
  // API does: a scan the host cannot enumerate is not a completed scan, and a
  // failed read is a missing confirmation, not a failed scan.
  try {
    const { stdout } = await execAsync(
      'powershell.exe -NoProfile -NonInteractive -Command "(Get-PnpDevice -PresentOnly | Measure-Object).Count"'
    );
    const devices = Number.parseInt(stdout.trim(), 10);
    if (!Number.isFinite(devices) || devices === 0) {
      return { success: true, verified: false, messageKey: 'hostScanNotVerified' };
    }
  } catch {
    return { success: true, verified: false, messageKey: 'hostScanNotVerified' };
  }
  return { success: true, messageKey: 'hostScanPnpDone' };
}

// All exports are declared above via `export function` or `export { ... } from`.
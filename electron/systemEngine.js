/**
 * Electron Native System Engine for Nexus Optimizer
 * Pure JavaScript module for zero-error native Electron execution in packaged builds.
 * Hardware detection now shared via ../src/shared/hardwareEngine.ts
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import fs from 'fs';
import { getRealCpuDetails, getRealRamDetails, getRealGpuDetails, getWindowsHardwareCached, getLiveCpuMetrics } from '../src/shared/hardwareEngine';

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
  return getRealCpuDetails();
}

/** Real RAM details: total/free/kb, no hardcoded ramType/architecture. */
export function getRealRamDetails() {
  return getRealRamDetails();
}

/** Real GPU details: via WMI in Electron; null when unavailable. */
export function getRealGpuDetails() {
  return getRealGpuDetails();
}

/** Windows cached hardware: valid for 45s, then refetched. Returns null when unavailable. */
export function getWindowsHardwareCached() {
  return getWindowsHardwareCached();
}

/** Real CPU metrics: per-core idle/total usage, sampled over two calls. */
export function getLiveCpuMetrics() {
  return getLiveCpuMetrics();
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

module.exports = {
  getRealCpuDetails,
  getRealRamDetails,
  getRealGpuDetails,
  getWindowsHardwareCached,
  getLiveCpuMetrics,
  runKillProcess,
  runFlushDns,
  runTuneTcp,
  scanDriversNative,
};
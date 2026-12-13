/**
 * Real network throughput, shared by the Express server (`server.ts`) and the
 * Electron main process (`electron/systemEngine.js`).
 *
 * It reads the cumulative byte counters of the host interfaces and turns the
 * difference between two reads into Mbps. Nothing is derived from
 * `navigator.connection.downlink`: that number is the browser's estimate of the
 * link capacity, not what the machine is moving right now.
 *
 * The first call has no previous sample, so it reports `null` (no reading)
 * instead of inventing a rate. Counters that go backwards (adapter reset or
 * reconnect) are clamped to zero for that window.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import { readFile } from 'fs/promises';
import { runPowerShellSlot, POWER_SHELL_PRIORITY } from './powerShellGate.js';

const execFileAsync = promisify(execFile);
const isWindows = process.platform === 'win32';
const isLinux = process.platform === 'linux';

/** @type {{ at: number, rxBytes: number, txBytes: number } | null} */
let previousSample = null;

const NO_READING = () => ({ downMbps: null, upMbps: null, windowSec: null });

async function runPowerShell(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout } = await runPowerShellSlot(
    () =>
      execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
        { timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true }
      ),
    POWER_SHELL_PRIORITY.INTERACTIVE
  );
  return stdout.trim();
}

/**
 * Sums the cumulative bytes of every non-loopback adapter. `Get-NetAdapterStatistics`
 * is the cheap path; `Win32_PerfRawData_Tcpip_NetworkInterface` is the fallback for
 * hosts where the NetAdapter module is not available.
 */
async function readWindowsCounters() {
  const primary = `
$ErrorActionPreference = 'SilentlyContinue'
$adapters = @(Get-NetAdapterStatistics | Where-Object { $_.InterfaceDescription -notmatch 'Loopback' })
if ($adapters.Count -eq 0) { '' } else {
  $rx = ($adapters | Measure-Object -Property ReceivedBytes -Sum).Sum
  $tx = ($adapters | Measure-Object -Property SentBytes -Sum).Sum
  "$rx $tx"
}
`;
  const fallback = `
$ErrorActionPreference = 'SilentlyContinue'
$rows = @(Get-CimInstance Win32_PerfRawData_Tcpip_NetworkInterface | Where-Object { $_.Name -notmatch 'Loopback' })
if ($rows.Count -eq 0) { '' } else {
  $rx = ($rows | Measure-Object -Property BytesReceivedPersec -Sum).Sum
  $tx = ($rows | Measure-Object -Property BytesSentPersec -Sum).Sum
  "$rx $tx"
}
`;

  for (const script of [primary, fallback]) {
    try {
      const output = await runPowerShell(script);
      const [rx, tx] = output.split(/\s+/).map(Number);
      if (Number.isFinite(rx) && Number.isFinite(tx)) return { rxBytes: rx, txBytes: tx };
    } catch {
      // Try the next source.
    }
  }
  return null;
}

async function readLinuxCounters() {
  try {
    const raw = await readFile('/proc/net/dev', 'utf8');
    let rx = 0;
    let tx = 0;
    for (const line of raw.split('\n')) {
      const [namePart, numbersPart] = line.split(':');
      if (!numbersPart) continue;
      const name = namePart.trim();
      if (!name || name === 'lo') continue;
      const fields = numbersPart.trim().split(/\s+/).map(Number);
      if (fields.length < 9) continue;
      rx += fields[0];
      tx += fields[8];
    }
    return { rxBytes: rx, txBytes: tx };
  } catch {
    return null;
  }
}

async function readCounters() {
  if (isWindows) return readWindowsCounters();
  if (isLinux) return readLinuxCounters();
  return null;
}

/**
 * The telemetry poll asks every 5 s, and each ask used to spawn a new
 * `powershell.exe` (two when the primary source failed). During the boot those
 * children took the slots the inventories needed. One sample every
 * `MIN_SAMPLE_MS` is enough for a rate: the callers share the read in flight
 * and get the last rate in between.
 */
export const MIN_SAMPLE_MS = 4500;

let inFlightSample = null;
let lastSampleAt = 0;
let lastReading = null;

/**
 * @returns {Promise<{ downMbps: number|null, upMbps: number|null, windowSec: number|null }>}
 */
export async function readNetworkThroughput() {
  if (inFlightSample) return inFlightSample;
  if (lastReading && Date.now() - lastSampleAt < MIN_SAMPLE_MS) return lastReading;
  inFlightSample = sampleThroughput().finally(() => {
    inFlightSample = null;
  });
  return inFlightSample;
}

async function sampleThroughput() {
  lastSampleAt = Date.now();
  const counters = await readCounters();
  const now = Date.now();
  if (!counters) {
    previousSample = null;
    return NO_READING();
  }

  const previous = previousSample;
  previousSample = { at: now, ...counters };
  if (!previous) {
    lastReading = NO_READING();
    return lastReading;
  }

  const seconds = (now - previous.at) / 1000;
  if (!Number.isFinite(seconds) || seconds < 0.2) {
    lastReading = NO_READING();
    return lastReading;
  }

  const downBytes = Math.max(0, counters.rxBytes - previous.rxBytes);
  const upBytes = Math.max(0, counters.txBytes - previous.txBytes);
  lastReading = {
    downMbps: Number(((downBytes * 8) / 1e6 / seconds).toFixed(2)),
    upMbps: Number(((upBytes * 8) / 1e6 / seconds).toFixed(2)),
    windowSec: Number(seconds.toFixed(1))
  };
  return lastReading;
}

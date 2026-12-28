/**
 * Shared, real process listing used by BOTH the Express server
 * (`server.ts`) and the Electron main process (`electron/systemEngine.js`).
 *
 * Windows: one `Win32_PerfFormattedData_PerfProc_Process` query gives CPU%,
 * disk bytes/s, memory, threads and base priority in a single pass, so there is
 * no second snapshot and no one-second wait between them. The
 * `Win32_Service` process list classifies services. The owner lookup is gone:
 * it cost 3,67 s, a CIM call per returned process, and no column showed it.
 * Every process is returned, so killing one shows the list shrink by one.
 *
 * Linux: `ps` for CPU/memory/nice, and two reads of `/proc/<pid>/io` for disk.
 * Every process is returned here too.
 *
 * No fabricated values: a field that cannot be measured is `null` and the UI is
 * expected to render "no disponible". There is no per-process network counter
 * available without ETW or eBPF, so `networkKbps` is always `null`.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import { readFile } from 'fs/promises';
import os from 'os';
import { runPowerShellSlot, POWER_SHELL_PRIORITY } from './powerShellGate.js';

const execFileAsync = promisify(execFile);
const isWindows = process.platform === 'win32';
const isLinux = process.platform === 'linux';

/**
 * @typedef {Object} ProcessInfo
 * @property {number} pid
 * @property {string} name
 * @property {string|null} user
 * @property {number|null} cpuPercentage
 * @property {number|null} memoryPercentage
 * @property {number|null} memoryMb
 * @property {string|null} status
 * @property {number|null} threads
 * @property {number|null} diskMbps
 * @property {number|null} networkKbps
 * @property {'App'|'Background Service'|'System'} category
 * @property {'Realtime'|'High'|'Normal'|'Low'|null} priority
 * @property {boolean} isSystem
 */

function toInt(v, fallback = null) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}
function toNum(v, fallback = null) {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * `Win32_Process.Priority` is the base priority: 24 realtime, 13 high,
 * 8 normal, below that low/idle. `null` stays `null` (not "Normal").
 */
function mapBasePriority(basePriority) {
  if (!Number.isFinite(basePriority)) return null;
  if (basePriority >= 24) return 'Realtime';
  if (basePriority >= 13) return 'High';
  if (basePriority >= 8) return 'Normal';
  return 'Low';
}

/** Session 0 and Windows services are not interactive apps. */
function classifyCategory({ isService, sessionId, user }) {
  if (isService) return 'Background Service';
  if (sessionId === 0) return 'System';
  // The owner is only a signal on Linux, where the account name is the read
  // value. On Windows an unreadable owner stays null instead of becoming
  // "SYSTEM" and turning the entry into a System process.
  if (sessionId === null && user === 'root') return 'System';
  return 'App';
}

/**
 * Telemetry and the monitor ask for the process list on their own schedules.
 * While one read is in flight the callers share it instead of spawning another
 * `powershell.exe` for the same snapshot.
 * @type {Promise<ProcessInfo[]> | null}
 */
let inFlightRead = null;

/**
 * @returns {Promise<ProcessInfo[]>}
 */
export async function getRealProcesses() {
  if (inFlightRead) return inFlightRead;
  inFlightRead = readRealProcesses().finally(() => {
    inFlightRead = null;
  });
  return inFlightRead;
}

async function readRealProcesses() {
  if (isWindows) return getWindowsProcesses();
  if (isLinux) return getLinuxProcesses();
  return [];
}

async function runPowerShell(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout } = await runPowerShellSlot(
    () =>
      execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
        { timeout: 30000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }
      ),
    POWER_SHELL_PRIORITY.INTERACTIVE
  );
  return stdout.trim();
}

async function getWindowsProcesses() {
  const totalMb = os.totalmem() / (1024 * 1024);
  const logicalCores = os.cpus().length || 1;
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$totalMb = [math]::Round(${totalMb.toFixed(2)}, 2)
$cores = ${logicalCores}

# Which pids are Windows services: real classification, not a CPU threshold.
$services = @{}
foreach ($s in Get-CimInstance Win32_Service -Property ProcessId) {
  if ($null -ne $s.ProcessId) { $services[[int]$s.ProcessId] = $true }
}

# One formatted-performance query reports CPU, disk, memory, threads and base
# priority at once: no second snapshot and no one-second window in between.
$result = foreach ($p in Get-CimInstance Win32_PerfFormattedData_PerfProc_Process) {
  $procId = [int]$p.IDProcess
  # The idle "process" (pid 0) reports the machine's idle time as CPU, and
  # _Total is an aggregate: neither is a process reading.
  if ($procId -le 0 -or $p.Name -eq '_Total' -or $p.Name -eq 'Idle') { continue }

  # PercentProcessorTime is summed over all cores, so it is divided by them to
  # keep the 0-100 machine scale the rest of the app uses.
  $cpuPct = if ($null -ne $p.PercentProcessorTime) { [math]::Round(([double]$p.PercentProcessorTime / $cores), 1) } else { $null }
  $diskMbps = if ($null -ne $p.IODataBytesPersec) { [math]::Round([double]$p.IODataBytesPersec / 1MB, 2) } else { $null }

  $memMb = if ($null -ne $p.WorkingSetPrivate) { [math]::Round([double]$p.WorkingSetPrivate / 1MB, 1) } else { $null }
  $memPct = if ($null -ne $memMb -and $totalMb -gt 0) { [math]::Round(($memMb / $totalMb) * 100.0, 1) } else { $null }

  [PSCustomObject]@{
    pid = $procId
    name = ([string]$p.Name) -replace '#\\d+$', ''
    user = $null
    cpuPercentage = $cpuPct
    memoryPercentage = $memPct
    memoryMb = $memMb
    threads = if ($null -ne $p.ThreadCount) { [int]$p.ThreadCount } else { $null }
    sessionId = $null
    basePriority = if ($null -ne $p.PriorityBase) { [int]$p.PriorityBase } else { $null }
    isService = $services.ContainsKey($procId)
    diskMbps = $diskMbps
  }
}

$result | Sort-Object -Property @{Expression={ if ($null -eq $_.cpuPercentage) { -1 } else { $_.cpuPercentage } };Descending=$true}, @{Expression={ if ($null -eq $_.memoryMb) { -1 } else { $_.memoryMb } };Descending=$true} | ConvertTo-Json -Compress -Depth 3
`;

  let output;
  try {
    output = await runPowerShell(script);
  } catch (err) {
    return [];
  }
  if (!output) return [];
  let parsed;
  try {
    parsed = JSON.parse(output);
  } catch {
    return [];
  }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list
    .filter((p) => p && p.name)
    .map((p) => {
      const user = p.user ? String(p.user) : null;
      const sessionId = toInt(p.sessionId);
      const isService = p.isService === true;
      return {
        pid: toInt(p.pid, 0),
        name: String(p.name),
        user,
        cpuPercentage: toNum(p.cpuPercentage),
        memoryPercentage: toNum(p.memoryPercentage),
        memoryMb: toNum(p.memoryMb),
        // Win32_Process has no reliable run state: null, not 'running'.
        status: p.status ? String(p.status) : null,
        threads: toInt(p.threads),
        diskMbps: toNum(p.diskMbps),
        networkKbps: null,
        priority: mapBasePriority(toInt(p.basePriority)),
        category: classifyCategory({ isService, sessionId, user }),
        isSystem: isService || sessionId === 0
      };
    });
}

/** Cumulative read+write bytes of one Linux process, or null without permission. */
async function readLinuxIoBytes(pid) {
  try {
    const raw = await readFile(`/proc/${pid}/io`, 'utf8');
    const read = /read_bytes:\s*(\d+)/.exec(raw);
    const write = /write_bytes:\s*(\d+)/.exec(raw);
    if (!read || !write) return null;
    return Number(read[1]) + Number(write[1]);
  } catch {
    return null;
  }
}

/** ps STAT code -> the state it actually reports; no guess from CPU use. */
function linuxState(stat) {
  switch (String(stat || '').charAt(0)) {
    case 'R': return 'running';
    case 'S': return 'sleeping';
    case 'D': return 'waiting';
    case 'T': return 'stopped';
    case 'Z': return 'zombie';
    case 'I': return 'idle';
    default: return null;
  }
}

async function getLinuxProcesses() {
  const totalMb = os.totalmem() / (1024 * 1024);
  let stdout = '';
  try {
    const r = await execFileAsync('ps', ['-eo', 'pid,user,%cpu,%mem,nlwp,ni,stat,comm', '--sort=-%cpu'], {
      timeout: 10000,
      maxBuffer: 4 * 1024 * 1024
    });
    stdout = r.stdout;
  } catch {
    return [];
  }
  const lines = stdout.trim().split('\n');
  const rows = [];
  for (const line of lines.slice(1)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 8) continue;
    const pid = toInt(parts[0]);
    if (pid === null) continue;
    // A process with no name from `ps` is not shown: an empty row tells nothing.
    const comm = parts.slice(7).join(' ').trim();
    if (!comm) continue;
    rows.push({
      pid,
      // `ps` prints the account name; an unreadable one stays null, not 'root'.
      user: parts[1] || null,
      cpu: toNum(parts[2]),
      mem: toNum(parts[3]),
      threads: toInt(parts[4]),
      nice: toInt(parts[5]),
      // ps STAT: R running, S/D sleeping, T stopped, Z zombie, I idle.
      state: linuxState(parts[6]),
      comm
    });
  }

  // Two /proc/<pid>/io reads around a short window give real per-process disk.
  const firstPass = new Map();
  await Promise.all(rows.map(async (row) => firstPass.set(row.pid, await readLinuxIoBytes(row.pid))));
  const startedAt = Date.now();
  await new Promise((resolve) => setTimeout(resolve, 400));
  const secondPass = new Map();
  await Promise.all(rows.map(async (row) => secondPass.set(row.pid, await readLinuxIoBytes(row.pid))));
  const seconds = Math.max(0.1, (Date.now() - startedAt) / 1000);

  return rows.map((row) => {
    const before = firstPass.get(row.pid);
    const after = secondPass.get(row.pid);
    const diskMbps = before !== null && after !== null && after >= before
      ? Number((((after - before) / seconds) / (1024 * 1024)).toFixed(2))
      : null;
    return {
      pid: row.pid,
      name: row.comm,
      user: row.user,
      cpuPercentage: row.cpu,
      memoryPercentage: row.mem,
      memoryMb: row.mem !== null ? Number(((row.mem / 100) * totalMb).toFixed(1)) : null,
      status: row.state,
      threads: row.threads,
      diskMbps,
      networkKbps: null,
      // nice is a scheduling weight, not a Windows base priority: no
      // "High/Normal/Low" is deduced from it, the field stays null.
      priority: null,
      category: classifyCategory({ isService: false, sessionId: null, user: row.user }),
      isSystem: row.user === 'root'
    };
  });
}

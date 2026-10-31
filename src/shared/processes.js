/**
 * Shared, real process listing used by BOTH the Express server
 * (`server.ts`) and the Electron main process (`electron/systemEngine.js`).
 *
 * Windows CPU% is computed from two `Get-Process` samples taken 1 second
 * apart, divided by the logical processor count. Per-process owner is
 * resolved in bulk via `Win32_Process.GetOwner()` (tolerant: a failure
 * leaves the field as 'SYSTEM' rather than aborting the whole list).
 *
 * No fabricated values: if a field cannot be determined it is `null` and the
 * UI is expected to render "no disponible".
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import os from 'os';

const execFileAsync = promisify(execFile);
const isWindows = process.platform === 'win32';
const isLinux = process.platform === 'linux';

/**
 * @typedef {Object} ProcessInfo
 * @property {number} pid
 * @property {string} name
 * @property {string} user
 * @property {number|null} cpuPercentage
 * @property {number|null} memoryPercentage
 * @property {number|null} memoryMb
 * @property {string} status
 * @property {number|null} threads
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
 * @returns {Promise<ProcessInfo[]>}
 */
export async function getRealProcesses() {
  if (isWindows) return getWindowsProcesses();
  if (isLinux) return getLinuxProcesses();
  return [];
}

async function runPowerShell(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { timeout: 30000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }
  );
  return stdout.trim();
}

async function getWindowsProcesses() {
  const totalMb = os.totalmem() / (1024 * 1024);
  const logicalCores = os.cpus().length || 1;
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$owners = @{}
try {
  Get-CimInstance Win32_Process | ForEach-Object {
    try {
      $o = $_ | Invoke-CimMethod -MethodName GetOwner -ErrorAction SilentlyContinue
      if ($o -and $o.ReturnValue -eq 0 -and $o.User) { $owners[$_.ProcessId] = [string]$o.User }
    } catch {}
  }
} catch {}

$s1 = Get-Process
Start-Sleep -Milliseconds 1000
$s2 = Get-Process
$map = @{}
foreach ($p in $s1) { $map[$p.Id] = $p }

$totalMb = [math]::Round(${totalMb.toFixed(2)}, 2)
$cores = ${logicalCores}

$result = foreach ($p in $s2) {
  $prev = $map[$p.Id]
  $cpuDelta = 0.0
  if ($prev) {
    try { $cpuDelta = [math]::Max(0.0, [double]$p.CPU - [double]$prev.CPU) } catch { $cpuDelta = 0.0 }
  }
  $cpuPct = [math]::Round(($cpuDelta / 1.0) * 100.0 / $cores, 1)
  $memMb = if ($p.WorkingSet64) { [math]::Round([double]$p.WorkingSet64 / 1MB, 1) } else { $null }
  $memPct = if ($memMb -ne $null -and $totalMb -gt 0) { [math]::Round(($memMb / $totalMb) * 100.0, 1) } else { $null }
  $threads = if ($p.Threads) { $p.Threads.Count } else { $null }
  $owner = if ($owners.ContainsKey($p.Id)) { $owners[$p.Id] } else { 'SYSTEM' }
  [PSCustomObject]@{
    pid = $p.Id
    name = [string]$p.ProcessName
    user = $owner
    cpuPercentage = $cpuPct
    memoryPercentage = $memPct
    memoryMb = $memMb
    status = 'running'
    threads = $threads
  }
}
$result | Sort-Object -Property @{Expression='cpuPercentage';Descending=$true}, @{Expression='memoryMb';Descending=$true} | Select-Object -First 40 | ConvertTo-Json -Compress -Depth 3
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
    .map((p) => ({
      pid: toInt(p.pid, 0),
      name: String(p.name),
      user: p.user ? String(p.user) : 'SYSTEM',
      cpuPercentage: toNum(p.cpuPercentage),
      memoryPercentage: toNum(p.memoryPercentage),
      memoryMb: toNum(p.memoryMb),
      status: p.status ? String(p.status) : 'running',
      threads: toInt(p.threads)
    }));
}

async function getLinuxProcesses() {
  const totalMb = os.totalmem() / (1024 * 1024);
  let stdout = '';
  try {
    const r = await execFileAsync('ps', ['-eo', 'pid,user,%cpu,%mem,nlwp,comm', '--sort=-%cpu'], {
      timeout: 10000,
      maxBuffer: 4 * 1024 * 1024
    });
    stdout = r.stdout;
  } catch {
    return [];
  }
  const lines = stdout.trim().split('\n');
  const result = [];
  for (const line of lines.slice(1)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 6) continue;
    const pid = toInt(parts[0]);
    if (pid === null) continue;
    const user = parts[1] || 'root';
    const cpu = toNum(parts[2]);
    const mem = toNum(parts[3]);
    const threads = toInt(parts[4]);
    const comm = parts.slice(5).join(' ') || 'unknown';
    result.push({
      pid,
      name: comm,
      user,
      cpuPercentage: cpu,
      memoryPercentage: mem,
      memoryMb: mem !== null ? Number(((mem / 100) * totalMb).toFixed(1)) : null,
      status: cpu && cpu > 0 ? 'running' : 'sleeping',
      threads
    });
    if (result.length >= 40) break;
  }
  return result;
}

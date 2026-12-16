/**
 * Per-process readings for the "Procesos" panel.
 *
 * The Windows query returns the CPU time a process has used since it started,
 * not a percentage: a single snapshot cannot measure a rate. The panel labels
 * the column as accumulated seconds for that reason.
 */
import fs from 'fs';
import path from 'path';
import { runPowerShellScript } from './systemClean.js';
import { failureReply } from './errorDetail.js';
import { psQuote } from './privileges.js';

const isWindows = process.platform === 'win32';

/** Shells, script hosts and system tools that must never be launched from here. */
const BLOCKED_EXECUTABLES = new Set([
  'cmd.exe', 'powershell.exe', 'pwsh.exe', 'wscript.exe', 'cscript.exe', 'mshta.exe',
  'bash.exe', 'sh.exe', 'wsl.exe', 'wt.exe', 'conhost.exe', 'reg.exe', 'regedit.exe',
  'sc.exe', 'netsh.exe', 'wmic.exe', 'schtasks.exe', 'rundll32.exe', 'regsvr32.exe',
  'msiexec.exe', 'certutil.exe', 'bitsadmin.exe', 'forfiles.exe', 'hh.exe'
]);

/** Built-in Windows accessories that are safe to open from System32. */
const SAFE_SYSTEM32 = new Set([
  'notepad.exe', 'calc.exe', 'mspaint.exe', 'taskmgr.exe', 'control.exe',
  'charmap.exe', 'write.exe', 'msinfo32.exe', 'dxdiag.exe', 'cleanmgr.exe',
  'snippingtool.exe'
]);

/**
 * Guards the text a person types to open a program.
 *
 * It rejects the characters a shell would read as operators, so the value can
 * sit inside a PowerShell single-quoted literal with no second parsing step.
 * Spaces, double quotes, dashes, slashes and accented letters stay allowed.
 *
 * @param {unknown} command
 * @returns {boolean}
 */
export function isSafeTaskCommand(command) {
  if (typeof command !== 'string') return false;
  const text = command.trim();
  if (text.length < 1 || text.length > 260) return false;
  // Control characters cover line breaks and the NUL byte.
  if (/[\u0000-\u001f]/.test(text)) return false;
  return !/[&|;<>$`%{}!]/.test(text);
}

/**
 * True only for a real .exe/.com under Program Files, Local Programs or a
 * short allowlist of Windows accessories in System32. Rejects shells, script
 * hosts and paths that leave those roots through .. or a link.
 * @param {unknown} command
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function isAllowedTaskPath(command, env = process.env) {
  if (typeof command !== 'string') return false;
  const raw = command.trim();
  if (!raw || raw.length > 260 || !path.isAbsolute(raw)) return false;
  if (raw.split(/[\\/]/).includes('..')) return false;
  const ext = path.extname(raw).toLowerCase();
  if (ext !== '.exe' && ext !== '.com') return false;
  if (BLOCKED_EXECUTABLES.has(path.basename(raw).toLowerCase())) return false;

  let real;
  try {
    real = fs.realpathSync(raw);
  } catch {
    return false;
  }
  let stat;
  try {
    stat = fs.statSync(real);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const realName = path.basename(real).toLowerCase();
  if (BLOCKED_EXECUTABLES.has(realName)) return false;

  const roots = [];
  for (const key of ['ProgramFiles', 'ProgramFiles(x86)']) {
    if (env[key]) roots.push({ root: path.resolve(env[key]), systemOnly: false });
  }
  if (env.LOCALAPPDATA) {
    roots.push({ root: path.resolve(env.LOCALAPPDATA, 'Programs'), systemOnly: false });
  }
  const winDir = env.SystemRoot || env.windir;
  if (winDir) roots.push({ root: path.resolve(winDir, 'System32'), systemOnly: true });

  const normalize = (value) => (process.platform === 'win32' ? value.toLowerCase() : value);
  for (const { root, systemOnly } of roots) {
    const relative = path.relative(normalize(root), normalize(real));
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) continue;
    if (systemOnly && !SAFE_SYSTEM32.has(realName)) continue;
    return true;
  }
  return false;
}

/**
 * Turns `ConvertTo-Json` output into the rows the panel renders.
 *
 * A single row comes back as an object, several as an array and none as `[]`,
 * so all three shapes land here first.
 *
 * @param {unknown} raw
 * @returns {Array<{ pid: number, name: string, cpuSeconds: number | null, workingSetBytes: number | null }>}
 */
export function parseProcessList(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return [];
    try {
      parsed = JSON.parse(text);
    } catch {
      return [];
    }
  }

  const rows = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  const list = [];

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const source = /** @type {Record<string, unknown>} */ (row);
    // Only the four fields the script selects: an unknown shape is skipped.
    const pid = Number(source.Id);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    const name = String(source.ProcessName ?? '').trim();
    if (!name) continue;
    // A null reading stays unknown: `Number(null)` would turn it into 0.
    const cpu = typeof source.CPU === 'number' ? source.CPU : null;
    const memory = typeof source.WorkingSet64 === 'number' ? source.WorkingSet64 : null;
    list.push({
      pid,
      name,
      cpuSeconds: typeof cpu === 'number' && Number.isFinite(cpu) && cpu >= 0 ? Math.round(cpu * 10) / 10 : null,
      workingSetBytes: typeof memory === 'number' && Number.isFinite(memory) && memory > 0 ? memory : null
    });
  }

  return list;
}

/** Rows the panel lists; one more is read to tell whether the list was cut. */
const MAX_ROWS = 200;

/**
 * Reads the processes with the most accumulated CPU time, newest snapshot.
 *
 * @returns {Promise<{ success: true, processes: Array<{ pid: number, name: string, cpuSeconds: number | null, workingSetBytes: number | null }>, truncated: boolean } | { success: false, error?: string, errorKey?: string }>}
 */
export async function readProcessDetails() {
  if (!isWindows) {
    return { success: false, errorKey: 'hostWindowsOnly' };
  }

  const safeLimit = MAX_ROWS;
  // One extra row tells whether the list was cut, without guessing.
  const script = [
    `$procs = Get-Process | Sort-Object CPU -Descending | Select-Object -First ${safeLimit + 1} Id,ProcessName,CPU,WorkingSet64`,
    '$procs = @($procs)',
    '$procs | ConvertTo-Json -Compress'
  ].join('\r\n');

  try {
    const output = await runPowerShellScript(script);
    const all = parseProcessList(output);
    return {
      success: true,
      processes: all.slice(0, safeLimit),
      truncated: all.length > safeLimit
    };
  } catch (err) {
    return failureReply(err);
  }
}

/**
 * Opens a program from a path the person typed.
 *
 * `Start-Process` receives the text as one PowerShell literal, so the value is
 * never parsed twice: no arguments, no operators, no shell.
 *
 * @param {string} command
 * @returns {Promise<{ success: true, pid?: number } | { success: false, errorKey?: string, error?: string }>}
 */
export async function startTask(command) {
  if (!isSafeTaskCommand(command)) {
    return { success: false, errorKey: 'advUnsafeCommand' };
  }
  if (!isWindows) {
    return { success: false, errorKey: 'hostWindowsOnly' };
  }
  if (!isAllowedTaskPath(command)) {
    return { success: false, errorKey: 'advTaskPathNotAllowed' };
  }

  const script = [
    '$ErrorActionPreference = \'Stop\'',
    `$proc = Start-Process -FilePath ${psQuote(String(command).trim())} -PassThru`,
    'Write-Output $proc.Id'
  ].join('\r\n');

  try {
    const output = await runPowerShellScript(script);
    const pid = Number(output.trim());
    return Number.isInteger(pid) && pid > 0 ? { success: true, pid } : { success: true };
  } catch (err) {
    return failureReply(err);
  }
}

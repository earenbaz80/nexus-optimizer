/**
 * Per-process readings for the "Procesos" panel.
 *
 * The Windows query returns the CPU time a process has used since it started,
 * not a percentage: a single snapshot cannot measure a rate. The panel labels
 * the column as accumulated seconds for that reason.
 */
import { runPowerShellScript } from './systemClean.js';
import { errorDetail } from './errorDetail.js';
import { psQuote } from './privileges.js';

const isWindows = process.platform === 'win32';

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
    const pid = Number(source.Id ?? source.id ?? source.ProcessId);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    const name = String(source.ProcessName ?? source.name ?? '').trim();
    if (!name) continue;
    const cpu = Number(source.CPU ?? source.cpu);
    const memory = Number(source.WorkingSet64 ?? source.workingSetBytes ?? source.memory);
    list.push({
      pid,
      name,
      cpuSeconds: Number.isFinite(cpu) && cpu >= 0 ? Math.round(cpu * 10) / 10 : null,
      workingSetBytes: Number.isFinite(memory) && memory > 0 ? memory : null
    });
  }

  return list;
}

/**
 * Reads the first `limit` processes by accumulated CPU time.
 *
 * @param {{ limit?: number }} [options]
 * @returns {Promise<{ success: true, processes: Array<{ pid: number, name: string, cpuSeconds: number | null, workingSetBytes: number | null }>, truncated: boolean } | { success: false, error?: string, errorKey?: string }>}
 */
export async function readProcessDetails({ limit = 200 } = {}) {
  if (!isWindows) {
    return { success: false, errorKey: 'hostWindowsOnly' };
  }

  const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 2000) : 200;
  const script = [
    `$procs = Get-Process | Sort-Object CPU -Descending | Select-Object -First ${safeLimit} Id,ProcessName,CPU,WorkingSet64`,
    '$procs = @($procs)',
    '$procs | ConvertTo-Json -Compress'
  ].join('\r\n');

  try {
    const output = await runPowerShellScript(script);
    const processes = parseProcessList(output);
    return { success: true, processes, truncated: processes.length >= safeLimit };
  } catch (err) {
    const detail = errorDetail(err);
    return typeof detail === 'string'
      ? { success: false, error: detail }
      : { success: false, errorKey: detail.key };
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
    const detail = errorDetail(err);
    return typeof detail === 'string'
      ? { success: false, error: detail }
      : { success: false, errorKey: detail.key };
  }
}

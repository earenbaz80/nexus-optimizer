/**
 * Shared deep-clean routine used by BOTH the Express server
 * (`src/shared/systemScanner.js`) and the Electron main process
 * (`electron/systemEngine.js`).
 *
 * This lives in a single plain-ESM module on purpose: the two engines used to
 * carry duplicated copies that drifted apart, which is how the packaged app
 * ended up deleting `C:\Windows\Prefetch` while the web build did not.
 *
 * Security invariants:
 * - Only ids listed in CLEAN_TARGET_IDS are ever touched.
 * - Directory paths and event log names come from fixed allowlists, never from
 *   callers.
 * - Windows environment variables are expanded by PowerShell, never by
 *   concatenating caller input into a script.
 * - Windows Prefetch is deliberately NOT cleaned: deleting it makes
 *   application launches slower, not faster.
 * - The returned size is the real number of bytes removed, never an estimate.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { runPowerShellSlot } from './powerShellGate.js';
import { errorDetail } from './errorDetail.js';
import { detectAdmin, runElevated } from './privileges.js';

const execFileAsync = promisify(execFile);
const isWindows = process.platform === 'win32';
const isLinux = process.platform === 'linux';

/** @typedef {'user-temp' | 'system-temp' | 'thumbnail-cache' | 'event-log'} CleanTargetId */

/** @type {readonly CleanTargetId[]} */
export const CLEAN_TARGET_IDS = ['user-temp', 'system-temp', 'thumbnail-cache', 'event-log'];

/** @type {Partial<Record<CleanTargetId, string[]>>} */
export const WINDOWS_CLEAN_DIRS = {
  'user-temp': ['%TEMP%'],
  'system-temp': ['C:\\Windows\\Temp'],
  'thumbnail-cache': ['%LOCALAPPDATA%\\Microsoft\\Windows\\Explorer']
};

/**
 * Classic Windows event logs the `event-log` target clears. Fixed list: no
 * caller value ever reaches the command line.
 */
export const WINDOWS_EVENT_LOGS = ['Application', 'System', 'Security', 'Setup'];

/**
 * PowerShell writes its output in the console code page (OEM), and Node reads
 * it as UTF-8. Any name with an accent or an ñ then arrived as U+FFFD and could
 * not be opened. Asking for UTF-8 first keeps the names intact.
 */
const UTF8_OUTPUT = [
  `try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch {}`
].join('\n');

/**
 * Runs a PowerShell script through `-EncodedCommand`, so the script text is
 * never parsed by a shell and never appears in the process command line.
 * @param {string} script
 * @param {{ timeout?: number }} [options] a longer read may need more time
 * @returns {Promise<string>}
 */
export async function runPowerShellScript(script, { timeout = 120000 } = {}) {
  const encoded = Buffer.from(`${UTF8_OUTPUT}\n${script}`, 'utf16le').toString('base64');
  const { stdout } = await runPowerShellSlot(() =>
    execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true }
    )
  );
  return stdout.trim();
}

/**
 * Filters caller input down to the supported target ids.
 * @param {unknown} input
 * @returns {CleanTargetId[]}
 */
export function resolveCleanTargets(input) {
  const raw = Array.isArray(input) ? input : [];
  const allowed = /** @type {readonly string[]} */ (CLEAN_TARGET_IDS);
  return raw.filter((t) => typeof t === 'string' && allowed.includes(t));
}

/**
 * Deletes the CONTENTS of a directory, never the directory itself.
 * @param {string} dir
 * @returns {Promise<number>} bytes freed
 */
async function removeContentsOf(dir) {
  let freed = 0;
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      try {
        if (entry.isDirectory()) {
          freed += await sizeOf(full);
          await fs.promises.rm(full, { recursive: true, force: true });
        } else if (entry.isFile()) {
          const stat = await fs.promises.stat(full);
          await fs.promises.unlink(full);
          freed += stat.size;
        }
      } catch {
        // File in use or permission denied: skip it.
      }
    }
  } catch {
    // Directory missing or unreadable.
  }
  return freed;
}

/**
 * @param {string} dir
 * @returns {Promise<number>} total bytes of files under dir
 */
async function sizeOf(dir) {
  let total = 0;
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      try {
        if (entry.isDirectory()) total += await sizeOf(full);
        else if (entry.isFile()) total += (await fs.promises.stat(full)).size;
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
  return total;
}

/**
 * One step of a clean run, e.g. the temp directories or the event logs.
 * @typedef {{ target: 'temp' | 'event-log', success: boolean, freedMb: number, details: string[], message?: string }} CleanPart
 */

/**
 * The PowerShell that clears the event logs and measures the real bytes the
 * log files released. `wevtutil cl` needs an elevated token; the caller runs
 * this script behind UAC when the app is not already elevated.
 * @returns {string}
 */
export function buildEventLogScript() {
  const logList = WINDOWS_EVENT_LOGS.map((name) => `'${name}'`).join(', ');
  return `
$ErrorActionPreference = 'Stop'
$cleared = @()
$failed = @()
$logDir = Join-Path $env:SystemRoot 'System32\\winevt\\Logs'
foreach ($name in @(${logList})) {
    $file = Join-Path $logDir ($name + '.evtx')
    $before = [int64]0
    $hadRecords = $false
    try {
        $info = Get-WinEvent -ListLog $name -ErrorAction Stop
        if ($info -and $info.RecordCount -gt 0) { $hadRecords = $true }
    } catch {}
    try {
        if (Test-Path -LiteralPath $file) {
            $before = [int64](Get-Item -LiteralPath $file -ErrorAction Stop).Length
        }
    } catch {
        $before = [int64]0
    }
    try {
        & wevtutil.exe cl $name | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "wevtutil devolvió el código $LASTEXITCODE" }
    } catch {
        $failed += @{ log = $name; reason = [string]$_.Exception.Message }
        continue
    }
    $after = [int64]0
    try {
        if (Test-Path -LiteralPath $file) {
            $after = [int64](Get-Item -LiteralPath $file -ErrorAction Stop).Length
        }
    } catch {
        $after = [int64]0
    }
    # wevtutil returns before the Event Log service truncates the file: wait
    # briefly for the real drop so the freed size is measured, not a zero.
    if ($hadRecords -and $before -gt 0 -and $after -ge $before) {
        $deadline = (Get-Date).AddSeconds(5)
        while ((Get-Date) -lt $deadline) {
            Start-Sleep -Milliseconds 150
            try {
                if (Test-Path -LiteralPath $file) {
                    $after = [int64](Get-Item -LiteralPath $file -ErrorAction Stop).Length
                }
            } catch {}
            if ($after -lt $before) { break }
        }
    }
    $freed = $before - $after
    if ($freed -lt 0) { $freed = 0 }
    $cleared += @{ log = $name; freed = $freed }
}
@{ cleared = $cleared; failed = $failed } | ConvertTo-Json -Compress -Depth 5
`;
}

/**
 * @param {unknown} value
 * @returns {Array<Record<string, unknown>>}
 */
function asList(value) {
  if (Array.isArray(value)) return value.filter((item) => item && typeof item === 'object');
  if (value && typeof value === 'object') return [/** @type {Record<string, unknown>} */ (value)];
  return [];
}

/**
 * Reason text for an event-log failure. Elevation errors carry a message key;
 * map the known ones so the detail is useful in the app's own words.
 * @param {unknown} err
 * @returns {string}
 */
function eventLogReason(err) {
  const value = err && typeof err === 'object' ? /** @type {Record<string, unknown>} */ (err) : {};
  const key = typeof value.messageKey === 'string' ? value.messageKey : '';
  if (key === 'hostElevationCanceled') return 'permiso de administrador cancelado';
  if (key === 'hostElevationDenied') return 'permiso denegado';
  if (key === 'hostElevationTimeout') return 'Windows no respondió al pedido de administrador';
  if (key === 'hostElevationPromptBusy') return 'ya hay un pedido de administrador en pantalla';
  if (key === 'hostElevationNoResult') return 'el proceso con permisos de administrador no devolvió resultado';
  const detail = errorDetail(err);
  if (typeof detail === 'string' && detail && !/^command failed:/i.test(detail)) return detail;
  return 'Windows no imprimió un motivo';
}

/**
 * Clears the classic Windows event logs with `wevtutil cl`, raises UAC once
 * when the app does not run elevated, and reports the real megabytes released
 * by the `.evtx` files. An empty log is still cleared; its freed size is 0.
 * @returns {Promise<CleanPart>}
 */
export async function executeEventLogClean() {
  if (!isWindows) {
    const line = 'La limpieza del registro de eventos solo está soportada en Windows.';
    return { target: 'event-log', success: false, freedMb: 0, details: [line], message: line };
  }

  const encoded = Buffer.from(`${UTF8_OUTPUT}\n${buildEventLogScript()}`, 'utf16le').toString('base64');
  const args = ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded];

  try {
    const isAdmin = await detectAdmin();
    // Without an elevated token `wevtutil cl` answers "Access is denied"; ask
    // for elevation once for the whole set of logs instead of failing first.
    const { stdout } = await runPowerShellSlot(() =>
      isAdmin
        ? execFileAsync('powershell.exe', args, {
            timeout: 120000,
            maxBuffer: 4 * 1024 * 1024,
            windowsHide: true
          })
        : runElevated('powershell.exe', args, { timeout: 120000 })
    );

    let parsed;
    try {
      parsed = JSON.parse(stdout.trim());
    } catch {
      const line = 'Error limpiando el registro de eventos: Windows no devolvió la medición.';
      return { target: 'event-log', success: false, freedMb: 0, details: [line], message: line };
    }

    const cleared = asList(parsed?.cleared).map((item) => ({
      log: String(item.log ?? ''),
      freed: Number(item.freed) > 0 ? Number(item.freed) : 0
    }));
    const failed = asList(parsed?.failed).map((item) => ({
      log: String(item.log ?? ''),
      reason: String(item.reason ?? '')
    }));

    const clearedBytes = cleared.reduce((sum, item) => sum + item.freed, 0);
    const freedMb = Number((clearedBytes / 1024 / 1024).toFixed(2));
    const details = [];
    if (cleared.length > 0) {
      details.push(
        `event-log: ${cleared.map((item) => item.log).join(', ')} (${freedMb} MB liberados)`
      );
    }
    for (const item of failed) {
      details.push(
        `Error limpiando el registro de eventos (${item.log || 'desconocido'}): ${item.reason || 'Windows no imprimió un motivo'}`
      );
    }
    if (details.length === 0) {
      details.push('Error limpiando el registro de eventos: Windows no devolvió la medición.');
    }

    const success = cleared.length > 0 && failed.length === 0;
    return {
      target: 'event-log',
      success,
      freedMb: success ? freedMb : 0,
      details,
      ...(success ? {} : { message: details[details.length - 1] })
    };
  } catch (err) {
    const line = `Error limpiando el registro de eventos: ${eventLogReason(err)}`;
    return { target: 'event-log', success: false, freedMb: 0, details: [line], message: line };
  }
}

/**
 * Runs the directory part of the Windows clean.
 * @param {CleanTargetId[]} dirTargets
 * @returns {Promise<CleanPart>}
 */
async function cleanWindowsDirs(dirTargets) {
  const dirs = dirTargets.flatMap((t) => WINDOWS_CLEAN_DIRS[t] ?? []);
  const dirList = dirs.map((d) => `'${d.replace(/'/g, "''")}'`).join(', ');
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$freed = [int64]0
foreach ($dir in @(${dirList})) {
    $expanded = [System.Environment]::ExpandEnvironmentVariables($dir)
    if (-not (Test-Path -LiteralPath $expanded)) { continue }
    Get-ChildItem -LiteralPath $expanded -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
        try {
            $len = $_.Length
            Remove-Item -LiteralPath $_.FullName -Force -ErrorAction Stop
            $freed += $len
        } catch {}
    }
}
[math]::Round($freed / 1024 / 1024, 2)
`;

  const details = dirTargets.map((target) => `${target}: ${(WINDOWS_CLEAN_DIRS[target] ?? []).join(', ')}`);

  try {
    const output = await runPowerShellScript(script);
    const freedMb = Number.parseFloat(output);
    // No reading means no result: `0 MB` would claim the clean ran and freed
    // nothing, which is a different claim from "it could not be measured".
    if (!Number.isFinite(freedMb)) {
      const line = 'El sistema no devolvió la cantidad de bytes liberados.';
      return {
        target: 'temp',
        success: false,
        freedMb: 0,
        details: [...details, line],
        message: line
      };
    }
    return { target: 'temp', success: true, freedMb, details };
  } catch (err) {
    // `execFile` turns any failure into `Command failed: powershell.exe ...
    // -EncodedCommand <script>`: that names our command line and hides what
    // PowerShell printed, so the detail carries the reason instead.
    const detail = errorDetail(err);
    const reason = typeof detail === 'string' && !/^command failed:/i.test(detail) ? detail : '';
    const line = reason
      ? `Error limpiando temporales: ${reason}`
      : 'Error limpiando temporales: Windows no imprimió un motivo.';
    return { target: 'temp', success: false, freedMb: 0, details: [line], message: line };
  }
}

/**
 * Joins the steps of a clean run into the shape the UI consumes. Each part is
 * reported separately, so a failed event-log step does not hide the bytes the
 * temp step really freed.
 * @param {CleanPart[]} parts
 */
function combineCleanParts(parts) {
  const success = parts.every((part) => part.success);
  const freedMb = Number(
    parts.reduce((sum, part) => sum + (part.success ? part.freedMb : 0), 0).toFixed(2)
  );
  return {
    success,
    freedMb,
    details: parts.flatMap((part) => part.details),
    parts: parts.map((part) => {
      /** @type {{ target: string, success: boolean, freedMb: number, message?: string }} */
      const pub = { target: part.target, success: part.success, freedMb: part.freedMb };
      if (!part.success && part.message) pub.message = part.message;
      return pub;
    })
  };
}

/**
 * @param {unknown} targets
 * @returns {Promise<{ success: boolean, freedMb: number, details: string[], parts?: Array<{ target: string, success: boolean, freedMb: number, message?: string }> }>}
 */
export async function executeDeepSystemClean(targets) {
  const requested = resolveCleanTargets(targets);
  if (requested.length === 0) {
    return {
      success: false,
      freedMb: 0,
      details: ['No se solicitó ningún objetivo de limpieza válido.']
    };
  }

  if (isWindows) {
    const parts = [];
    const dirTargets = requested.filter((t) => t !== 'event-log');
    if (dirTargets.length > 0) {
      parts.push(await cleanWindowsDirs(dirTargets));
    }
    if (requested.includes('event-log')) {
      parts.push(await executeEventLogClean());
    }
    return combineCleanParts(parts);
  }

  if (isLinux) {
    const parts = [];
    const dirTargets = requested.filter((t) => t !== 'event-log');
    if (dirTargets.length > 0) {
      let freedBytes = 0;
      const details = [];
      if (dirTargets.includes('user-temp')) {
        freedBytes += await removeContentsOf(os.tmpdir());
        details.push(`${os.tmpdir()}: contenido eliminado`);
      }
      if (dirTargets.includes('thumbnail-cache')) {
        const thumbs = path.join(os.homedir(), '.cache', 'thumbnails');
        freedBytes += await removeContentsOf(thumbs);
        details.push(`${thumbs}: contenido eliminado`);
      }
      parts.push({
        target: 'temp',
        success: true,
        freedMb: Number((freedBytes / 1024 / 1024).toFixed(2)),
        details
      });
    }
    if (requested.includes('event-log')) {
      const line = 'La limpieza del registro de eventos solo está soportada en Windows.';
      parts.push({ target: 'event-log', success: false, freedMb: 0, details: [line], message: line });
    }
    return combineCleanParts(parts);
  }

  return { success: false, freedMb: 0, details: ['Limpieza no soportada en esta plataforma.'] };
}

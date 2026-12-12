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
 * - Directory paths come from the fixed allowlist below, never from callers.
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

const execFileAsync = promisify(execFile);
const isWindows = process.platform === 'win32';
const isLinux = process.platform === 'linux';

/** @typedef {'user-temp' | 'system-temp' | 'thumbnail-cache'} CleanTargetId */

/** @type {readonly CleanTargetId[]} */
export const CLEAN_TARGET_IDS = ['user-temp', 'system-temp', 'thumbnail-cache'];

/** @type {Record<CleanTargetId, string[]>} */
export const WINDOWS_CLEAN_DIRS = {
  'user-temp': ['%TEMP%'],
  'system-temp': ['C:\\Windows\\Temp'],
  'thumbnail-cache': ['%LOCALAPPDATA%\\Microsoft\\Windows\\Explorer']
};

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
 * @param {unknown} targets
 * @returns {Promise<{ success: boolean, freedMb: number, details: string[] }>}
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

  const details = [];

  if (isWindows) {
    const dirs = requested.flatMap((t) => WINDOWS_CLEAN_DIRS[t]);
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

    try {
      const output = await runPowerShellScript(script);
      const freedMb = Number.parseFloat(output);
      for (const target of requested) {
        details.push(`${target}: ${WINDOWS_CLEAN_DIRS[target].join(', ')}`);
      }
      // No reading means no result: `0 MB` would claim the clean ran and freed
      // nothing, which is a different claim from "it could not be measured".
      if (!Number.isFinite(freedMb)) {
        return {
          success: false,
          freedMb: 0,
          details: [...details, 'El sistema no devolvió la cantidad de bytes liberados.']
        };
      }
      return { success: true, freedMb, details };
    } catch (err) {
      // `execFile` turns any failure into `Command failed: powershell.exe ...
      // -EncodedCommand <script>`: that names our command line and hides what
      // PowerShell printed, so the detail carries the reason instead.
      const detail = errorDetail(err);
      const reason = typeof detail === 'string' && !/^command failed:/i.test(detail) ? detail : '';
      return {
        success: false,
        freedMb: 0,
        details: [
          reason
            ? `Error limpiando temporales: ${reason}`
            : 'Error limpiando temporales: Windows no imprimió un motivo.'
        ]
      };
    }
  }

  if (isLinux) {
    let freedBytes = 0;
    if (requested.includes('user-temp')) {
      freedBytes += await removeContentsOf(os.tmpdir());
      details.push(`${os.tmpdir()}: contenido eliminado`);
    }
    if (requested.includes('thumbnail-cache')) {
      const thumbs = path.join(os.homedir(), '.cache', 'thumbnails');
      freedBytes += await removeContentsOf(thumbs);
      details.push(`${thumbs}: contenido eliminado`);
    }
    return { success: true, freedMb: Number((freedBytes / 1024 / 1024).toFixed(2)), details };
  }

  return { success: false, freedMb: 0, details: ['Limpieza no soportada en esta plataforma.'] };
}

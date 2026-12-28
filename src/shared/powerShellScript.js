/**
 * Wraps a PowerShell snippet so its exit code means something.
 *
 * `powershell.exe -File script.ps1` exits 0 even when a command inside failed,
 * because native failures (`reg add` …) and most cmdlet errors are not
 * terminating by default. A tweak step that runs such a script therefore looked
 * applied while nothing had been written. The wrapper turns both kinds of
 * failure into a non-zero exit code, which is what the caller checks.
 *
 * Kept as plain ESM + JSDoc so it can be tested without running anything.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

/** byte order mark: Windows PowerShell 5.1 reads a .ps1 without one as ANSI. */
export const POWER_SHELL_SCRIPT_BOM = '\ufeff';

/** Scripts written by this process that may still need deletion when it exits. */
const trackedScripts = new Set();

function trackedKey(file) {
  return path.resolve(String(file));
}

let exitHookInstalled = false;

/** Also covers the bundled server copy, which main cannot reach directly. */
function ensureExitHook() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  process.once('exit', () => {
    try {
      cleanupPowerShellScripts();
    } catch {
      // Cleanup never blocks exit.
    }
  });
}

/**
 * Writes a temporary .ps1 as UTF-8 with a BOM.
 *
 * `powershell.exe -File` decodes a BOM-less file with the system code page, so
 * a path with a tilde or an ñ (`C:\\Users\\José\\AppData\\Local\\Temp`) arrived
 * corrupted and the script could not find its own list or output files.
 *
 * @param {string} file
 * @param {unknown} script
 */
export function writePowerShellScript(file, script) {
  fs.writeFileSync(file, POWER_SHELL_SCRIPT_BOM + String(script ?? ''), 'utf8');
  trackedScripts.add(trackedKey(file));
  ensureExitHook();
}

/** The temporary script names this app writes: any other file is not ours. */
const TEMP_SCRIPT_NAME = /^nexus-(ps|tweak|preset|taskdis)-\d+(-[a-z0-9]+)?\.ps1$/;

/** Waits without a timer, so the caller can retry inside a synchronous block. */
function sleepSync(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch { /* no shared memory: no wait */ }
}

/**
 * Deletes one temporary .ps1, retrying a few times.
 *
 * Windows keeps the file busy for a moment after PowerShell exits: the child
 * has just released it and a scanner may still hold it, so the first unlink
 * throws EBUSY or EPERM and the file stayed in %TEMP% for good.
 *
 * @param {string} file
 * @param {{ attempts?: number, waitMs?: number }} [options]
 * @returns {boolean} true when the file is gone
 */
export function removePowerShellScript(file, { attempts = 5, waitMs = 40 } = {}) {
  const key = trackedKey(file);
  for (let i = 0; i < attempts; i += 1) {
    try {
      fs.unlinkSync(file);
      trackedScripts.delete(key);
      return true;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        trackedScripts.delete(key);
        return true;
      }
      if (i === attempts - 1) return false;
      sleepSync(waitMs);
    }
  }
  return false;
}

/**
 * Deletes temporary scripts written by this process that are still on disk.
 *
 * A normal close can cut an in-flight PowerShell read before its own cleanup
 * runs; calling this from the app's quit handlers removes those files while
 * the process is still alive.
 *
 * @param {{ attempts?: number, waitMs?: number }} [options]
 * @returns {number} how many existing files were deleted
 */
export function cleanupPowerShellScripts({ attempts = 5, waitMs = 40 } = {}) {
  let removed = 0;
  for (const file of [...trackedScripts]) {
    let existed = false;
    try {
      fs.lstatSync(file);
      existed = true;
    } catch {
      existed = false;
    }
    if (removePowerShellScript(file, { attempts, waitMs }) && existed) removed += 1;
  }
  return removed;
}

/**
 * Deletes the temporary scripts a killed or crashed run left behind.
 *
 * A read that is cut by a forced close never reaches its cleanup, so the file
 * stayed in %TEMP% forever. Only names this app writes are touched, and only
 * when they are old enough that no running read can own them: a run gives up
 * after 30 s, so two minutes is well past the longest possible owner.
 *
 * @param {{ dir?: string, maxAgeMs?: number, now?: number }} [options]
 * @returns {number} how many files were deleted
 */
export function sweepStalePowerShellScripts({ dir = os.tmpdir(), maxAgeMs = 2 * 60 * 1000, now = Date.now() } = {}) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of names) {
    if (!TEMP_SCRIPT_NAME.test(name)) continue;
    const full = path.join(dir, name);
    try {
      if (now - fs.statSync(full).mtimeMs < maxAgeMs) continue;
      if (removePowerShellScript(full, { attempts: 1 })) removed += 1;
    } catch {
      // Being written, in use, or already gone: it is not a leftover yet.
    }
  }
  return removed;
}

/**
 * @param {unknown} script
 * @returns {string} the script to write to the temporary .ps1, or '' if empty
 */
export function wrapPowerShellScript(script) {
  const body = String(script ?? '').trim();
  if (!body) return '';

  return [
    "$ErrorActionPreference = 'Stop'",
    'try {',
    body,
    '  if ($LASTEXITCODE -ne $null -and $LASTEXITCODE -ne 0) {',
    '    [Console]::Error.WriteLine("El comando terminó con código $LASTEXITCODE")',
    '    exit $LASTEXITCODE',
    '  }',
    '  exit 0',
    '} catch {',
    '  [Console]::Error.WriteLine($_.Exception.Message)',
    '  exit 1',
    '}',
  ].join('\r\n');
}

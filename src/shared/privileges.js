/**
 * Privilege handling shared by the Express server and the Electron shell.
 *
 * Most real actions (HKLM writes, `sc config`, `netsh`, `Remove-AppxPackage
 * -AllUsers`) need an elevated token, but the app runs as the signed-in user.
 * Instead of failing with "Access is denied", a command that hits a permission
 * error is retried once behind a Windows UAC prompt, per action.
 *
 * Kept as plain ESM + JSDoc so it can be unit tested without Windows or UAC.
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { errorDetail } from './errorDetail.js';
import { writePowerShellScript } from './powerShellScript.js';

const execFileAsync = promisify(execFile);

/** Integrity levels that mean "elevated" on Windows (High / System). */
const ELEVATED_SIDS = ['S-1-16-12288', 'S-1-16-16384'];

const CANCELED_KEY = 'hostElevationCanceled';
const PROMPT_BUSY_KEY = 'hostElevationPromptBusy';
const EXIT_CODE_KEY = 'hostElevationExitCode';
const NO_RESULT_KEY = 'hostElevationNoResult';
const DENIED_KEY = 'hostElevationDenied';
const TIMEOUT_KEY = 'hostElevationTimeout';

/**
 * Reads `whoami /groups` output and tells whether the token is elevated.
 * Matching the SID instead of the label keeps it working on any locale.
 * @param {unknown} output
 * @returns {boolean}
 */
export function parseElevationFromWhoami(output) {
  if (typeof output !== 'string') return false;
  return ELEVATED_SIDS.some((sid) => output.includes(sid));
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
export function isPermissionError(error) {
  // Exit code 5 is ERROR_ACCESS_DENIED. It reads the same on every Windows
  // language, so the text below is only a fallback.
  const code = typeof error === 'object' && error !== null ? error.code : undefined;
  if (String(code) === '5') return true;
  // sc.exe writes "Access is denied." to stdout, so stdout must be checked too.
  const parts = typeof error === 'string'
    ? [error]
    : [error?.message, error?.stderr, error?.stdout, error?.code];
  const text = parts.filter(Boolean).join(' ');
  // 0x80070005 is E_ACCESSDENIED. PowerShell prints it as the HRESULT on a
  // localized Windows, where the sentence around it is not in English.
  return /access is denied|acceso denegado|requested registry access is not allowed|requires elevation|se requiere elevaci[oó]n|\bEPERM\b|\bEACCES\b|0x80070005|code:\s*5\b/i.test(text);
}

/**
 * Marks a permission error with the elevation key, so the renderer shows the
 * translated sentence instead of the Windows text in its own language. The
 * text stays on the error for logs. Any other error goes back unchanged.
 * @template T
 * @param {T} error
 * @returns {T & { messageKey?: string }}
 */
export function withPermissionKey(error) {
  if (
    error &&
    typeof error === 'object' &&
    typeof error.messageKey !== 'string' &&
    isPermissionError(error)
  ) {
    error.messageKey = DENIED_KEY;
  }
  return error;
}

/**
 * Detail for a sentence that carries the reason of a failure.
 *
 * A permission error on Windows sends a key: the OS text comes in its own
 * language, and the sentence depends on whether the app already runs elevated.
 * Every other error sends its own text, which is data, not app copy.
 *
 * @param {unknown} error
 * @param {{ platform?: string }} [options]
 * @returns {Promise<string | { key: string, params?: Record<string, string | number> }>}
 */
export async function permissionDetail(error, { platform = process.platform } = {}) {
  // The error may already carry the key that fits it (canceled prompt, an
  // elevation attempt that was denied): that key wins over a guess.
  if (error && typeof error === 'object' && typeof error.messageKey === 'string' && error.messageKey) {
    return errorDetail(error);
  }
  if (platform === 'win32' && isPermissionError(error)) {
    const key = (await detectAdmin({ platform })) ? DENIED_KEY : 'hostPermissionDenied';
    return { key };
  }
  return errorDetail(error);
}

/**
 * A failed reply for a handler that may have hit UAC: the reason as text, or
 * the key that holds it. The same shape `failureReply` builds.
 * @param {unknown} error
 * @param {{ platform?: string }} [options]
 * @returns {Promise<{ success: false, error?: string, errorKey?: string, errorParams?: Record<string, string | number> }>}
 */
export async function permissionFailure(error, options) {
  const detail = await permissionDetail(error, options);
  return typeof detail === 'string'
    ? { success: false, error: detail }
    : { success: false, errorKey: detail.key, ...(detail.params ? { errorParams: detail.params } : {}) };
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isElevationCanceled(value) {
  const text = typeof value === 'object' && value !== null
    ? `${value.message || ''} ${value.stderr || ''} ${value.code || ''}`
    : String(value ?? '');
  // 1223 is ERROR_CANCELLED: the user dismissed the UAC prompt. The key also
  // counts, because `runElevated` replaces the Windows text with it.
  return /1223|canceled by the user|cancelada por el usuario|operaci[oó]n se cancel[oó]|hostElevationCanceled/i.test(text);
}

/**
 * PowerShell single-quoted literal.
 * @param {string} value
 * @returns {string}
 */
export function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * The script that runs *inside* the elevated PowerShell: it executes the real
 * command and writes its combined output plus the exit code to temp files,
 * because an elevated process cannot hand its stdout back to this one.
 * @param {{ file: string, args?: string[], outFile: string, codeFile: string }} params
 * @returns {string}
 */
export function buildElevatedWrapperScript({ file, args = [], outFile, codeFile }) {
  const call = ['&', psQuote(file), ...args.map(psQuote)].join(' ');
  return [
    "$ErrorActionPreference = 'Continue'",
    `${call} 2>&1 | Out-File -FilePath ${psQuote(outFile)} -Encoding utf8`,
    `Set-Content -Path ${psQuote(codeFile)} -Value $LASTEXITCODE -Encoding ascii`,
  ].join('\r\n');
}

/**
 * The outer command that raises UAC and waits for the elevated script.
 * @param {string} innerScriptPath
 * @returns {{ file: string, args: string[] }}
 */
export function buildElevationLaunch(innerScriptPath) {
  const argumentList = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', innerScriptPath]
    .map(psQuote)
    .join(',');
  const command = [
    'try {',
    `  $p = Start-Process -FilePath 'powershell.exe' -ArgumentList @(${argumentList}) -Verb RunAs -Wait -PassThru -WindowStyle Hidden`,
    '  exit $p.ExitCode',
    '} catch {',
    '  Write-Output $_.Exception.Message',
    '  exit 1223',
    '}',
    // Statements need a separator: with spaces, `exit` became an argument
    // of Start-Process, PowerShell failed to parse and still exited 0.
  ].join('\n');
  return {
    file: 'powershell.exe',
    args: ['-NoProfile', '-NonInteractive', '-Command', command],
  };
}

/**
 * Whether Windows already has a consent prompt on screen. A second elevation
 * request while one is open is refused at once with 1223 ("canceled by the
 * user"), even though nobody canceled anything.
 * @returns {Promise<boolean>}
 */
async function consentPromptOpen() {
  const tasklist = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tasklist.exe');
  try {
    const { stdout } = await execFileAsync(
      tasklist,
      ['/FI', 'IMAGENAME eq consent.exe', '/NH'],
      { timeout: 5000, windowsHide: true }
    );
    return /consent\.exe/i.test(stdout);
  } catch {
    return false;
  }
}

let cachedAdmin = null;

/**
 * Whether the current process already runs elevated. Cached: the token does
 * not change during a session.
 * @param {{ platform?: string }} [options]
 * @returns {Promise<boolean>}
 */
export async function detectAdmin({ platform = process.platform } = {}) {
  if (cachedAdmin !== null) return cachedAdmin;

  if (platform !== 'win32') {
    cachedAdmin = typeof process.getuid === 'function' && process.getuid() === 0;
    return cachedAdmin;
  }

  try {
    // The absolute path matters: with Git or MSYS in PATH, `whoami.exe`
    // resolves to the GNU tool, which rejects /groups and made every session
    // look non-elevated.
    const whoami = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe');
    const { stdout } = await execFileAsync(whoami, ['/groups'], {
      timeout: 8000,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    });
    cachedAdmin = parseElevationFromWhoami(stdout);
  } catch {
    cachedAdmin = false;
  }
  return cachedAdmin;
}

/** Test helper: forget the memoized answer. */
export function resetAdminCache() {
  cachedAdmin = null;
}

/**
 * Runs the command with a UAC prompt and returns what it printed.
 * @param {string} file
 * @param {string[]} args
 * @param {{ timeout?: number }} [options]
 * @returns {Promise<{ stdout: string, stderr: string }>}
 */
export async function runElevated(file, args, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-elev-'));
  const inner = path.join(dir, 'run.ps1');
  const outFile = path.join(dir, 'out.txt');
  const codeFile = path.join(dir, 'code.txt');

  try {
    writePowerShellScript(inner, buildElevatedWrapperScript({ file, args, outFile, codeFile }));
    const launch = buildElevationLaunch(inner);

    // The wait must cover the user's decision at the Windows prompt, which is
    // longer than the command timeout and does not depend on it.
    const waitMs = Math.max((options.timeout || 120000) + 30000, 180000);
    try {
      await execFileAsync(launch.file, launch.args, {
        timeout: waitMs,
        windowsHide: true,
        maxBuffer: 1024 * 1024,
      });
    } catch (err) {
      if (err?.killed || err?.signal === 'SIGTERM') {
        const timedOut = new Error('Windows did not answer the administrator prompt.');
        timedOut.messageKey = TIMEOUT_KEY;
        throw timedOut;
      }
      if (isElevationCanceled(err)) {
        // The prompt was on screen: nobody else could have closed it.
        const canceled = new Error(CANCELED_KEY);
        canceled.code = CANCELED_KEY;
        canceled.messageKey = CANCELED_KEY;
        throw canceled;
      }
      throw err;
    }

    // A missing result file means the elevated run never finished. Waiting
    // briefly covers the case where Start-Process returns before the file is
    // flushed; treating a missing file as exit 0 would report a false success.
    const started = Date.now();
    while (!fs.existsSync(codeFile) && Date.now() - started < 15000) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    if (!fs.existsSync(codeFile)) {
      // The toast reads messageKey; paths that embed err.message keep text.
      const failure = new Error('The elevated command did not return a result.');
      failure.messageKey = NO_RESULT_KEY;
      throw failure;
    }
    const stdout = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8').trim() : '';
    const exitCode = Number(fs.readFileSync(codeFile, 'utf8').trim());

    if (exitCode !== 0) {
      const failure = new Error(stdout || EXIT_CODE_KEY);
      failure.code = exitCode;
      failure.stdout = stdout;
      failure.stderr = '';
      if (isPermissionError(failure)) {
        // Even elevated, Windows can deny the action (e.g. a self-protected
        // process). The OS text comes in its own language, so send a key.
        failure.messageKey = DENIED_KEY;
      } else if (!stdout) {
        failure.messageKey = EXIT_CODE_KEY;
        failure.messageParams = { code: exitCode };
      }
      throw failure;
    }

    return { stdout, stderr: '' };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

/**
 * Drop-in replacement for `execFile` that retries once with elevation when the
 * command fails for lack of permissions. Read-only commands never fail that
 * way, so they never raise a prompt.
 *
 * @param {string} file
 * @param {string[]} args
 * @param {Record<string, unknown> & { elevate?: boolean }} [options]
 * @returns {Promise<{ stdout: string, stderr: string }>}
 */
export async function runPrivileged(file, args, options = {}) {
  const { elevate = true, ...execOptions } = options;

  try {
    return await execFileAsync(file, args, {
      maxBuffer: 1024 * 1024 * 10,
      windowsHide: true,
      ...execOptions,
    });
  } catch (err) {
    const platform = typeof execOptions.platform === 'string' ? execOptions.platform : process.platform;
    if (!elevate || platform !== 'win32') throw err;
    if (!isPermissionError(err)) throw err;
    if (await detectAdmin({ platform })) {
      // Already elevated: no prompt will follow, so a denial must still carry
      // the key or the toast shows the Windows text as it is.
      throw platform === 'win32' ? withPermissionKey(err) : err;
    }

    // Windows refuses a new elevation request at once while another prompt is
    // open, and that refusal arrives as 1223 ("canceled by the user"). Do not
    // launch in that case: say what is on screen instead of blaming the user.
    if (await consentPromptOpen()) {
      const busy = new Error(PROMPT_BUSY_KEY);
      busy.code = PROMPT_BUSY_KEY;
      busy.messageKey = PROMPT_BUSY_KEY;
      throw busy;
    }

    return runElevated(file, args, execOptions);
  }
}


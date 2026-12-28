/**
 * Driver store backup and restore, shared by the local API.
 *
 * `pnputil /export-driver` copies the third-party driver packages Windows keeps
 * in its driver store. Restoring runs `pnputil /add-driver <inf> /install` on
 * every .inf in the backup, so Windows reinstalls those packages. A restore does
 * NOT roll a device back to an older version: it reinstalls what the backup
 * holds, and the same package may already be installed.
 *
 * Every command runs through `runPrivileged`, which asks for the administrator
 * prompt only when Windows denies the action. A restore is the exception: it
 * installs the whole batch inside one elevated run, so Windows asks once.
 */
import os from 'os';
import path from 'path';
import fs from 'fs';
import {
  detectAdmin,
  isElevationCanceled,
  permissionFailure,
  psQuote,
  runElevated,
  runPrivileged
} from './privileges.js';
import { moveFolderToRecycleBin } from './recycleBin.js';
import { writePowerShellScript } from './powerShellScript.js';

const isWindows = process.platform === 'win32';

/** Folder name the app owns inside Documents (Windows) or the home folder. */
const BACKUP_FOLDER = 'drivers-backup';

/**
 * Default folder for driver backups. Windows keeps user documents under
 * `Documents`; the rest of the platforms back up under the home folder.
 * @returns {string}
 */
export function defaultBackupDir() {
  const base = isWindows
    ? path.join(os.homedir(), 'Documents', 'NexusOptimizer')
    : path.join(os.homedir(), 'NexusOptimizer');
  return path.join(base, BACKUP_FOLDER);
}

/**
 * Counts the packages and the space of a backup folder. `fileCount` counts the
 * .inf files, which are the packages a restore installs; `sizeBytes` counts
 * every file, because the .sys and .dll files beside them are what takes the
 * room.
 * @param {string} dir
 * @returns {{ fileCount: number, sizeBytes: number }}
 */
function readBackupTotals(dir) {
  let fileCount = 0;
  let sizeBytes = 0;
  /** @type {fs.Dirent[]} */
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return { fileCount, sizeBytes };
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const inner = readBackupTotals(full);
      fileCount += inner.fileCount;
      sizeBytes += inner.sizeBytes;
      continue;
    }
    if (/\.inf$/i.test(entry.name)) fileCount += 1;
    try {
      sizeBytes += fs.statSync(full).size;
    } catch {
      // A file that vanished adds no size.
    }
  }
  return { fileCount, sizeBytes };
}

/**
 * Whether a folder holds no file at all, at any depth.
 * @param {string} dir
 * @returns {boolean}
 */
function hasNoFiles(dir) {
  /** @type {fs.Dirent[]} */
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) return false;
    if (!hasNoFiles(path.join(dir, entry.name))) return false;
  }
  return true;
}

/**
 * The script that runs once with administrator rights: it installs every .inf
 * of the list and writes one JSON line per package. A line per package keeps
 * the count even when the run stops in the middle. A stop file ends the loop
 * between packages: the elevated process cannot be killed from here, so it
 * looks for the file and leaves on its own.
 * @param {string} listFile
 * @param {string} logFile
 * @param {string} [stopFile]
 * @param {string} [pnputil] command that installs a package, for tests
 * @returns {string}
 */
export function restoreScript(listFile, logFile, stopFile, pnputil = 'pnputil.exe') {
  // The list is read with .NET, because Get-Content hands back wrapped objects
  // that ended up inside the JSON line. Each line carries the package name and
  // the Windows text, so a failure can be shown with its reason.
  return [
    "$ErrorActionPreference = 'Continue'",
    `$items = [System.IO.File]::ReadAllLines(${psQuote(listFile)})`,
    `$log = ${psQuote(logFile)}`,
    '$utf8 = New-Object System.Text.UTF8Encoding $false',
    'foreach ($inf in $items) {',
    ...(stopFile ? [`  if ([System.IO.File]::Exists(${psQuote(stopFile)})) { break }`] : []),
    '  if (-not $inf) { continue }',
    `  $text = (& ${psQuote(pnputil)} /add-driver $inf /install 2>&1 | Out-String)`,
    '  $code = $LASTEXITCODE',
    '  if ($null -eq $code) { $code = 1 }',
    '  $reason = ($text -replace "\\s+", " ").Trim()',
    // pnputil lists every device in its text: the limit only stops a runaway
    // line, it does not cut a normal failure.
    '  if ($reason.Length -gt 8000) { $reason = $reason.Substring(0, 8000) }',
    '  $name = [System.IO.Path]::GetFileName([string]$inf)',
    '  $line = [pscustomobject]@{ code = [int]$code; name = $name; reason = $reason } | ConvertTo-Json -Compress',
    '  [System.IO.File]::AppendAllText($log, $line + "`r`n", $utf8)',
    '  Write-Output $text',
    '}',
    'exit 0'
  ].join('\r\n');
}

/**
 * Reads the one JSON line per package the batch wrote.
 * @param {string} logFile
 * @returns {Array<{ code: number, name: string, reason: string }>}
 */
export function readRestoreLog(logFile) {
  let text = '';
  try {
    text = fs.readFileSync(logFile, 'utf8');
  } catch {
    return [];
  }
  /** @type {Array<{ code: number, name: string, reason: string }>} */
  const rows = [];
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      const reason = typeof row.reason === 'string' ? row.reason : '';
      // pnputil returns a non-zero code for a package that is already installed
      // and still says it was added. The text is its real result: only a line
      // that says the add failed makes the package a failure.
      const addFailed = /failed to add driver package/i.test(reason);
      const addSucceeded = /added successfully|is up-to-date|already exists in the system/i.test(reason);
      const code = !addFailed && addSucceeded ? 0 : Number(row?.code);
      if (Number.isFinite(code)) {
        rows.push({
          code,
          name: typeof row.name === 'string' ? row.name : '',
          reason
        });
      }
    } catch {
      // A line cut by a run that stopped has no usable code.
    }
  }
  return rows;
}

/** The restore that is running now, so the panel can show its progress. */
let activeRestore = null;

/**
 * Asks the running batch to stop. The elevated process reads the file before
 * each package, so the wait is one package at most.
 * @returns {{ success: boolean, running: boolean }}
 */
export function stopRestore() {
  if (!activeRestore) return { success: false, running: false };
  try {
    fs.writeFileSync(activeRestore.stopFile, 'stop', 'utf8');
    return { success: true, running: true };
  } catch {
    return { success: false, running: true };
  }
}

/**
 * Counts of the running restore, read from the log the batch writes one line at
 * a time. The panel polls this while the request is open: 144 packages take
 * minutes, and a frozen screen looks like a stuck app.
 * @returns {{ running: boolean, total: number, done: number, added: number, failed: number }}
 */
export function readRestoreProgress() {
  if (!activeRestore) return { running: false, total: 0, done: 0, added: 0, failed: 0 };
  const rows = readRestoreLog(activeRestore.logFile);
  const added = rows.filter((row) => row.code === 0).length;
  return {
    running: true,
    total: activeRestore.total,
    done: rows.length,
    added,
    failed: rows.length - added
  };
}

/**
 * Lists the backups under `dir`. A missing folder is an empty list, not an
 * error: the first backup has not been made yet. A folder with no file at all
 * is left over from an attempt that stopped before copying a package: it is
 * removed and never listed. A folder with any file stays as it is.
 * @param {string} [dir]
 * @returns {Promise<{ success: true, dir: string, backups: Array<{ path: string, name: string, fileCount: number, sizeBytes: number, createdAt: string | null }> }>}
 */
export async function listDriverBackups(dir = defaultBackupDir()) {
  /** @type {Array<{ path: string, name: string, fileCount: number, sizeBytes: number, createdAt: string | null }>} */
  const backups = [];
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return { success: true, dir, backups };
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    const totals = readBackupTotals(full);
    if (totals.fileCount === 0) {
      // No package means no restore: clean an attempt that never copied one and
      // keep a folder that holds files, because it is not ours to drop.
      if (hasNoFiles(full)) {
        try {
          fs.rmSync(full, { recursive: true, force: true });
        } catch {
          // Locked or already gone: it stays out of the list either way.
        }
      }
      continue;
    }
    let createdAt = null;
    try {
      createdAt = fs.statSync(full).birthtime.toISOString();
    } catch {
      createdAt = null;
    }
    backups.push({ path: full, name: entry.name, ...totals, createdAt });
  }

  backups.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return { success: true, dir, backups };
}

/**
 * Copies the driver store packages into a dated folder inside the backup dir.
 * `runPrivileged` tries the export first as the signed-in user: on Windows
 * builds where `pnputil /export-driver` is allowed without administrator
 * rights, the export finishes with no UAC prompt at all. A prompt appears only
 * when Windows denies the export and the retry needs elevation.
 * @returns {Promise<{ success: true, path: string, fileCount: number, sizeBytes: number } | { success: false, errorKey?: string, error?: string }>}
 */
export async function exportDrivers() {
  if (!isWindows) return { success: false, errorKey: 'hostWindowsOnly' };

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const target = path.join(defaultBackupDir(), stamp);

  try {
    fs.mkdirSync(target, { recursive: true });
  } catch (err) {
    return permissionFailure(err);
  }

  try {
    await runPrivileged('pnputil.exe', ['/export-driver', '*', target], { timeout: 300000 });
    const totals = readBackupTotals(target);
    if (totals.fileCount === 0) {
      // A folder with no package would restore nothing: drop it and say so.
      fs.rmSync(target, { recursive: true, force: true });
      return { success: false, errorKey: 'advDrvBackupErrExport' };
    }
    return { success: true, path: target, ...totals };
  } catch (err) {
    fs.rmSync(target, { recursive: true, force: true });
    return permissionFailure(err);
  }
}

/**
 * The .inf files of one backup, so the panel can let the person pick a few.
 * @param {string} folder
 * @param {string} [backupDir]
 * @returns {Promise<{ success: boolean, files?: Array<{ name: string, relative: string }>, errorKey?: string }>}
 */
export async function listDriverBackupFiles(folder, backupDir = defaultBackupDir()) {
  if (typeof folder !== 'string' || !folder.trim()) {
    return { success: false, errorKey: 'advDrvBackupErrFolder' };
  }
  const root = path.resolve(folder.trim());
  const inside = path.relative(path.resolve(backupDir), root);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
    return { success: false, errorKey: 'advDrvBackupErrPath' };
  }

  /** @type {Array<{ name: string, relative: string }>} */
  const files = [];
  /** @param {string} dir @param {number} depth */
  const walk = (dir, depth) => {
    if (depth > 20 || files.length >= 5000) return;
    /** @type {fs.Dirent[]} */
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (/\.inf$/i.test(entry.name)) {
        files.push({ name: entry.name, relative: path.relative(root, full) });
      }
    }
  };
  walk(root, 0);

  if (files.length === 0) return { success: false, errorKey: 'advDrvBackupErrNoInf' };
  files.sort((a, b) => a.relative.localeCompare(b.relative));
  return { success: true, files };
}

/**
 * Sends a backup folder to the Windows Recycle Bin. Only a folder this app
 * created, below its own backup directory, is accepted, and never while a
 * restore runs.
 * `backupDir` lets the tests use a temporary folder instead of the real one.
 * @param {string} folder
 * @param {string} [backupDir]
 * @returns {Promise<{ success: boolean, error?: string, errorKey?: string }>}
 */
export async function deleteDriverBackup(folder, backupDir = defaultBackupDir()) {
  if (typeof folder !== 'string' || !folder.trim()) {
    return { success: false, errorKey: 'advDrvBackupErrFolder' };
  }

  const root = path.resolve(folder.trim());
  const inside = path.relative(path.resolve(backupDir), root);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
    return { success: false, errorKey: 'advDrvBackupErrPath' };
  }
  if (activeRestore) {
    // A delete during a restore would pull the files from under it.
    return { success: false, errorKey: 'advDrvBackupErrDeleteBusy' };
  }

  try {
    const stat = fs.statSync(root);
    if (!stat.isDirectory()) return { success: false, errorKey: 'advDrvBackupErrPath' };
  } catch {
    return { success: false, errorKey: 'advDrvBackupErrFolder' };
  }

  try {
    // The Recycle Bin keeps the backup until the person empties it: a click
    // that was wrong can be undone from Windows.
    await moveFolderToRecycleBin(root);
    return { success: true };
  } catch (err) {
    return permissionFailure(err);
  }
}

/**
 * Installs every .inf in a backup folder. Only a folder this app created,
 * below its own backup directory, is accepted.
 * `runner` replaces the elevated call: the tests use it to write the log
 * without a Windows prompt. `backupDir` lets the tests use a temporary folder
 * instead of the real one.
 * @param {string} folder
 * @param {{ runner?: (batch: { listFile: string, logFile: string, scriptFile: string, total: number }) => Promise<void>, backupDir?: string, files?: string[] }} [options]
 * @returns {Promise<{ success: boolean, added: number, failed: number, failures?: Array<{ name: string, reason: string }>, stopped?: boolean, canceled?: boolean, error?: string, errorKey?: string }>}
 */
export async function restoreDrivers(folder, { runner, backupDir = defaultBackupDir(), files } = {}) {
  if (!isWindows) return { success: false, added: 0, failed: 0, errorKey: 'hostWindowsOnly' };
  if (activeRestore) {
    // Two batches at once would fight over the driver store and over the
    // progress state, and the stop button could not tell which one to stop.
    return { success: false, added: 0, failed: 0, errorKey: 'advDrvRestoreBusy' };
  }
  if (typeof folder !== 'string' || !folder.trim()) {
    return { success: false, added: 0, failed: 0, errorKey: 'advDrvBackupErrFolder' };
  }

  const root = path.resolve(folder.trim());
  const inside = path.relative(path.resolve(backupDir), root);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
    return { success: false, added: 0, failed: 0, errorKey: 'advDrvBackupErrPath' };
  }

  let stat;
  try {
    stat = fs.statSync(root);
  } catch {
    return { success: false, added: 0, failed: 0, errorKey: 'advDrvBackupErrFolder' };
  }
  if (!stat.isDirectory()) {
    return { success: false, added: 0, failed: 0, errorKey: 'advDrvBackupErrPath' };
  }

  /** @type {string[]} */
  const infFiles = [];
  const walk = (dir, depth) => {
    if (depth > 20 || infFiles.length >= 5000) return;
    /** @type {fs.Dirent[]} */
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (/\.inf$/i.test(entry.name)) infFiles.push(full);
    }
  };
  walk(root, 0);

  if (infFiles.length === 0) {
    return { success: false, added: 0, failed: 0, errorKey: 'advDrvBackupErrNoInf' };
  }

  // A selection installs only what the person marked. Names outside the
  // folder are ignored: the walk already listed what is inside.
  let selected = infFiles;
  if (Array.isArray(files) && files.length > 0) {
    const wanted = new Set(files.filter((file) => typeof file === 'string').map((file) => path.resolve(root, file)));
    selected = infFiles.filter((file) => wanted.has(path.resolve(file)));
    if (selected.length === 0) {
      return { success: false, added: 0, failed: 0, errorKey: 'advDrvBackupNoSelection' };
    }
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-drivers-restore-'));
  const listFile = path.join(dir, 'list.txt');
  const logFile = path.join(dir, 'log.jsonl');
  const scriptFile = path.join(dir, 'restore.ps1');
  const stopFile = path.join(dir, 'stop.txt');

  let failure = null;
  try {
    fs.writeFileSync(listFile, selected.join('\r\n'), 'utf8');
    writePowerShellScript(scriptFile, restoreScript(listFile, logFile, stopFile));
    activeRestore = { logFile, stopFile, total: selected.length };
    if (runner) {
      await runner({ listFile, logFile, scriptFile, total: selected.length });
    } else {
      const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptFile];
      // The whole batch runs inside one elevated process: Windows asks once.
      // When the app already has the token, no prompt is needed at all.
      if (await detectAdmin()) {
        await runPrivileged('powershell.exe', args, { timeout: 900000, elevate: false });
      } else {
        await runElevated('powershell.exe', args, { timeout: 900000 });
      }
    }
  } catch (err) {
    failure = err;
  }

  const rows = readRestoreLog(logFile);
  const stopped = fs.existsSync(stopFile);
  activeRestore = null;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // A temp folder left behind is harmless.
  }

  const added = rows.filter((row) => row.code === 0).length;
  // Every failure travels with its Windows text: the panel shows the first 50
  // and can save the full list to a file.
  const failures = rows
    .filter((row) => row.code !== 0)
    .map((row) => ({ name: row.name, reason: row.reason }));
  const failed = rows.filter((row) => row.code !== 0).length;

  if (stopped) return { success: false, added, failed, failures, stopped: true };
  if (!failure) return { success: failed === 0, added, failed, failures };
  // Packages that did run keep their count even when the batch failed later.
  if (rows.length > 0) return { success: false, added, failed, failures };
  if (isElevationCanceled(failure)) {
    // The prompt was dismissed before any package was touched: the batch never
    // ran, so nothing was installed and nothing failed.
    return { success: false, added: 0, failed: 0, canceled: true, errorKey: 'hostElevationCanceled' };
  }
  return { success: false, added: 0, failed: 0, ...(await permissionFailure(failure)) };
}

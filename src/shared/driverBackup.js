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
 * prompt only when Windows denies the action.
 */
import os from 'os';
import path from 'path';
import fs from 'fs';
import { permissionFailure, runPrivileged } from './privileges.js';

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
 * Installs every .inf in a backup folder. Only a folder this app created,
 * below its own backup directory, is accepted.
 * @param {string} folder
 * @returns {Promise<{ success: boolean, added: number, failed: number, error?: string, errorKey?: string }>}
 */
export async function restoreDrivers(folder) {
  if (!isWindows) return { success: false, added: 0, failed: 0, errorKey: 'hostWindowsOnly' };
  if (typeof folder !== 'string' || !folder.trim()) {
    return { success: false, added: 0, failed: 0, errorKey: 'advInvalidBackupFolder' };
  }

  const root = path.resolve(folder.trim());
  const inside = path.relative(path.resolve(defaultBackupDir()), root);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
    return { success: false, added: 0, failed: 0, errorKey: 'advInvalidBackupFolder' };
  }

  let stat;
  try {
    stat = fs.statSync(root);
  } catch {
    return { success: false, added: 0, failed: 0, errorKey: 'advInvalidBackupFolder' };
  }
  if (!stat.isDirectory()) {
    return { success: false, added: 0, failed: 0, errorKey: 'advInvalidBackupFolder' };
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
    return { success: false, added: 0, failed: 0, errorKey: 'advInvalidBackupFolder' };
  }

  let added = 0;
  let failed = 0;
  let firstFailure = null;
  for (const inf of infFiles) {
    try {
      await runPrivileged('pnputil.exe', ['/add-driver', inf, '/install'], { timeout: 300000 });
      added += 1;
    } catch (err) {
      failed += 1;
      if (firstFailure === null) firstFailure = await permissionFailure(err);
    }
  }

  // The first failure carries the sentence; the panel shows it with the counts.
  return {
    success: failed === 0,
    added,
    failed,
    ...(firstFailure ? { error: firstFailure.error, errorKey: firstFailure.errorKey } : {})
  };
}

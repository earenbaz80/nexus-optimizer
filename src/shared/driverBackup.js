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
import { errorDetail } from './errorDetail.js';
import { permissionDetail, runPrivileged } from './privileges.js';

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
 * Counts the .inf files under a folder without following errors.
 * @param {string} dir
 * @returns {{ fileCount: number, sizeBytes: number }}
 */
function readInfTotals(dir) {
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
      const inner = readInfTotals(full);
      fileCount += inner.fileCount;
      sizeBytes += inner.sizeBytes;
      continue;
    }
    if (!/\.inf$/i.test(entry.name)) continue;
    fileCount += 1;
    try {
      sizeBytes += fs.statSync(full).size;
    } catch {
      // A file that vanished adds no size.
    }
  }
  return { fileCount, sizeBytes };
}

/**
 * Lists the backups under `dir`. A missing folder is an empty list, not an
 * error: the first backup has not been made yet.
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
    const totals = readInfTotals(full);
    if (totals.fileCount === 0) continue;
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
 * Reads how many packages `pnputil /export-driver` listed.
 * Lines with an .inf path count one package each; without them, the tool's
 * "exported" sentence is the only evidence.
 * @param {unknown} text
 * @returns {number}
 */
export function parsePnpUtilExport(text) {
  if (typeof text !== 'string' || !text.trim()) return 0;
  const infLines = text.split(/\r?\n/).filter((line) => /\.inf\b/i.test(line.trim()));
  if (infLines.length > 0) return infLines.length;
  const matches = text.match(/exported|exportado|exportad[oa]s|exportiert|export[ée]e?s?/gi);
  return matches ? matches.length : 0;
}

/**
 * Copies the driver store packages into a folder.
 * @param {{ destination?: string }} [options]
 * @returns {Promise<{ success: true, path: string, fileCount: number, sizeBytes: number } | { success: false, errorKey?: string, error?: string }>}
 */
export async function exportDrivers({ destination } = {}) {
  if (!isWindows) return { success: false, errorKey: 'hostWindowsOnly' };

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const target =
    typeof destination === 'string' && destination.trim()
      ? path.resolve(destination.trim())
      : path.join(defaultBackupDir(), stamp);

  try {
    fs.mkdirSync(target, { recursive: true });
  } catch (err) {
    return { success: false, error: errorDetail(err) };
  }

  try {
    const { stdout } = await runPrivileged(
      'pnputil.exe',
      ['/export-driver', '*', target],
      { timeout: 300000 }
    );
    const totals = readInfTotals(target);
    if (totals.fileCount === 0) {
      // The folder exists but holds no package: say so instead of reporting a
      // backup that would restore nothing.
      return {
        success: false,
        error: String(stdout || '').trim() || 'pnputil exported no driver package'
      };
    }
    return { success: true, path: target, ...totals };
  } catch (err) {
    const detail = await permissionDetail(err);
    if (typeof detail === 'string') return { success: false, error: detail };
    return { success: false, errorKey: detail.key };
  }
}

/**
 * Installs every .inf in a backup folder.
 * @param {string} folder
 * @returns {Promise<{ success: boolean, added: number, failed: number, error?: string }>}
 */
export async function restoreDrivers(folder) {
  if (!isWindows) return { success: false, added: 0, failed: 0, error: 'Windows only' };
  if (typeof folder !== 'string' || !folder.trim()) {
    return { success: false, added: 0, failed: 0, error: 'No folder given' };
  }

  const root = path.resolve(folder.trim());
  let stat;
  try {
    stat = fs.statSync(root);
  } catch {
    return { success: false, added: 0, failed: 0, error: 'The folder does not exist' };
  }
  if (!stat.isDirectory()) {
    return { success: false, added: 0, failed: 0, error: 'The path is not a folder' };
  }

  /** @type {string[]} */
  const infFiles = [];
  const walk = (dir) => {
    /** @type {fs.Dirent[]} */
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.inf$/i.test(entry.name)) infFiles.push(full);
    }
  };
  walk(root);

  if (infFiles.length === 0) {
    return { success: false, added: 0, failed: 0, error: 'The folder holds no .inf file' };
  }

  let added = 0;
  let failed = 0;
  /** @type {string[]} */
  const reasons = [];
  for (const inf of infFiles) {
    try {
      await runPrivileged('pnputil.exe', ['/add-driver', inf, '/install'], { timeout: 300000 });
      added += 1;
    } catch (err) {
      failed += 1;
      const detail = await permissionDetail(err);
      const text = typeof detail === 'string' ? detail : detail.key;
      if (reasons.length < 3) reasons.push(`${path.basename(inf)}: ${text}`);
    }
  }

  return {
    success: failed === 0,
    added,
    failed,
    ...(reasons.length > 0 ? { error: reasons.join(' | ') } : {})
  };
}

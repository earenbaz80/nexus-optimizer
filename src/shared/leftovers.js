/**
 * Leftovers of an uninstalled program.
 *
 * The app runs the program's own uninstaller; it deletes no leftovers. This
 * module lets the person look for the folders and files that stayed behind and
 * move them to a backup before deleting them. It reads and writes only inside
 * the per-user and common program-data folders, and it never touches a path
 * that is not below them.
 *
 * Kept as plain ESM + JSDoc so the validators can be unit tested on any host.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { permissionDetail } from './privileges.js';
import { errorDetail } from './errorDetail.js';

/** Words that say nothing about the program and would match everything. */
const NOISE_WORDS = new Set([
  'the',
  'and',
  'for',
  'inc',
  'ltd',
  'llc',
  'corp',
  'corporation',
  'software',
  'limited',
  'gmbh',
  'pro',
  'premium',
  'free',
  'version',
  'bit'
]);

/** Folder names that belong to Windows and must never be offered. */
const PROTECTED_FOLDERS = new Set([
  'microsoft',
  'packages',
  'temp',
  'temporary internet files',
  'programs',
  'windows',
  'system32',
  'nexusoptimizer'
]);

/**
 * Folders this app keeps: its data, its backups and the updater. They are not
 * leftovers of another program, so the scan never offers them and the delete
 * step refuses them even when a caller sends the path.
 */
const OWN_FOLDERS = new Set([
  'nexusoptimizer',
  'nexusoptimizerupdater',
  'nexusoptimizerbackup'
]);

/**
 * True when the path names a folder this app creates.
 * @param {unknown} targetPath
 * @returns {boolean}
 */
export function isOwnAppFolder(targetPath) {
  if (typeof targetPath !== 'string' || !targetPath.trim()) return false;
  const name = path.basename(path.resolve(targetPath.trim()));
  return OWN_FOLDERS.has(fold(name).replace(/[^a-z0-9]/g, ''));
}

/**
 * The three folders the scan reads. On Windows they come from the environment;
 * on any other host the same shape points at the XDG folders.
 * @returns {{ appData: string, localAppData: string, programData: string }}
 */
export function leftoverRoots() {
  if (process.platform === 'win32') {
    const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const common = process.env.ProgramData || path.join(process.env.SystemDrive || 'C:', 'ProgramData');
    return { appData: roaming, localAppData: local, programData: common };
  }
  return {
    appData: path.join(os.homedir(), '.config'),
    localAppData: path.join(os.homedir(), '.local', 'share'),
    programData: '/usr/share'
  };
}

/** Lowercase form used to compare a folder name with what the person typed. */
function fold(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Removes version, architecture and vendor noise from a program name, so
 * "IObit Uninstaller Pro 14.0 (64-bit)" and "iobit uninstaller" compare equal.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeName(value) {
  if (typeof value !== 'string') return '';
  let text = fold(value);
  text = text.replace(/\([^)]*\)/g, ' ');
  text = text.replace(/\[[^\]]*\]/g, ' ');
  text = text.replace(/\b(?:v|ver|version)\s*\d+(?:\.\d+)*\b/g, ' ');
  text = text.replace(/\b\d+(?:\.\d+){1,3}\b/g, ' ');
  text = text.replace(/\b(?:x64|x86|win32|win64|amd64|32-bit|64-bit|32bit|64bit)\b/g, ' ');
  text = text.replace(/[^a-z0-9 -]/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  text = text
    .split(' ')
    .filter((word) => word && !NOISE_WORDS.has(word))
    .join(' ');
  return text.trim();
}

/**
 * Tokens worth searching for; anything shorter than three letters matches too
 * much, so it is dropped.
 * @param {string} value
 * @returns {string[]}
 */
function searchTokens(value) {
  const normalized = normalizeName(value);
  if (!normalized) return [];
  return normalized.split(' ').filter((token) => token.length >= 3);
}

/**
 * True when the path is a real child of app-data or program-data and is not one
 * of the roots itself. Protects the delete step from a caller that sends
 * "C:\\Windows" or "../../".
 * @param {unknown} targetPath
 * @returns {boolean}
 */
export function isInsideLeftoverRoots(targetPath) {
  if (typeof targetPath !== 'string' || !targetPath.trim()) return false;
  const raw = targetPath.trim();
  // A relative path is not a path this module produced.
  if (!path.isAbsolute(raw)) return false;
  if (raw.split(/[\\/]/).includes('..')) return false;

  const resolved = path.resolve(raw);
  const roots = Object.values(leftoverRoots()).map((root) => path.resolve(root));
  const caseInsensitive = process.platform === 'win32';
  const compare = (value) => (caseInsensitive ? fold(value) : value);

  for (const root of roots) {
    const relative = path.relative(root, resolved);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) continue;
    const parts = relative.split(/[\\/]/).filter(Boolean);
    if (parts.length === 0) continue;
    if (PROTECTED_FOLDERS.has(fold(parts[0]))) continue;
    return true;
  }
  return false;
}

/**
 * Size of one folder, bounded so a huge tree cannot hang the request.
 * @param {string} folder
 * @param {{ files?: number, depth?: number }} [limits]
 * @returns {number}
 */
function folderSize(folder, limits = {}) {
  const maxFiles = limits.files ?? 4000;
  let remaining = maxFiles;
  let total = 0;

  const walk = (current, depth) => {
    if (remaining <= 0 || depth > 6) return;
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (remaining <= 0) return;
      const full = path.join(current, entry.name);
      try {
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (entry.isFile()) {
          remaining -= 1;
          total += fs.statSync(full).size;
        }
      } catch {
        // A file that vanished or is locked adds no size.
      }
    }
  };

  walk(folder, 0);
  return total;
}

/**
 * @param {unknown} error
 * @returns {Promise<string>}
 */
async function reasonOf(error) {
  try {
    const detail = await permissionDetail(error);
    if (typeof detail === 'string' && detail) return detail;
    const key = typeof detail === 'object' && detail && 'key' in detail ? detail.key : '';
    if (key === 'hostPermissionDenied' || key === 'hostElevationDenied') {
      return 'Windows denegó el permiso.';
    }
  } catch {
    // Fall through to the plain detail.
  }
  const plain = errorDetail(error);
  if (typeof plain === 'string' && plain) return plain;
  const key = typeof plain === 'object' && plain && 'key' in plain ? plain.key : '';
  return key ? `No se pudo leer el motivo (${key}).` : 'No se pudo leer el motivo.';
}

/**
 * Looks in the three roots for entries named like the program. It walks only
 * the first level of each root: a full-disk walk is slow and finds nothing the
 * person can review.
 * @param {{ name?: string, publisher?: string }} [options]
 * @returns {Promise<{ success: true, items: Array<{ path: string, kind: 'directory' | 'file', sizeBytes: number }>, roots: string[] } | { success: false, errorKey?: string, error?: string }>}
 */
export async function scanLeftovers({ name = '', publisher = '' } = {}) {
  const tokens = [...new Set([...searchTokens(name), ...searchTokens(publisher)])];
  if (tokens.length === 0) {
    return { success: false, errorKey: 'advLeftoversNeedTerm', error: 'Escribe al menos tres letras del nombre o del publicador.' };
  }

  const roots = Object.values(leftoverRoots());
  const items = [];

  for (const root of roots) {
    let entries;
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(root, entry.name);
      if (isOwnAppFolder(full)) continue;
      if (fold(entry.name).startsWith('.')) continue;
      if (PROTECTED_FOLDERS.has(fold(entry.name))) continue;
      const normalized = normalizeName(entry.name);
      if (!normalized) continue;
      if (!tokens.some((token) => normalized.includes(token))) continue;
      if (!isInsideLeftoverRoots(full)) continue;
      try {
        if (entry.isDirectory()) {
          items.push({ path: full, kind: 'directory', sizeBytes: folderSize(full) });
        } else if (entry.isFile() && fs.statSync(full).isFile()) {
          items.push({ path: full, kind: 'file', sizeBytes: fs.statSync(full).size });
        }
      } catch {
        // A vanishing entry is simply not listed.
      }
    }
  }

  items.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return { success: true, items, roots };
}

/** Folder that receives a copy before anything is deleted. */
function backupFolder() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.join(leftoverRoots().appData, 'NexusOptimizer', 'leftovers-backup', stamp);
}

/**
 * Copies each path to the backup folder, then deletes it. Paths outside the
 * roots are refused and stay untouched.
 * @param {unknown} paths
 * @returns {Promise<{ success: boolean, deleted: string[], failed: Array<{ path: string, error: string }>, backupDir: string }>}
 */
export async function deleteLeftovers(paths) {
  const list = Array.isArray(paths) ? paths.filter((item) => typeof item === 'string') : [];
  const deleted = [];
  const failed = [];
  const backupDir = backupFolder();
  // Two roots can hold a folder with the same name: each copy gets its own
  // place, so the second one is never skipped and then deleted.
  let copied = 0;

  for (const target of list) {
    if (!isInsideLeftoverRoots(target)) {
      failed.push({ path: target, error: 'La ruta está fuera de las carpetas permitidas.' });
      continue;
    }
    if (isOwnAppFolder(target)) {
      failed.push({ path: target, error: 'Es una carpeta de Nexus Optimizer: no se borra.' });
      continue;
    }
    const resolved = path.resolve(target);
    if (resolved.toLowerCase().includes(`${path.sep.toLowerCase()}leftovers-backup${path.sep.toLowerCase()}`)) {
      failed.push({ path: target, error: 'La ruta es el propio respaldo.' });
      continue;
    }

    try {
      if (!fs.existsSync(resolved)) {
        failed.push({ path: target, error: 'La ruta ya no existe.' });
        continue;
      }
      if (copied === 0) fs.mkdirSync(backupDir, { recursive: true });
      copied += 1;
      const destination = path.join(backupDir, `${String(copied).padStart(2, '0')}-${path.basename(resolved)}`);
      fs.cpSync(resolved, destination, { recursive: true, force: false, errorOnExist: false });
      fs.rmSync(resolved, { recursive: true, force: false });
      deleted.push(target);
    } catch (err) {
      failed.push({ path: target, error: await reasonOf(err) });
    }
  }

  return { success: failed.length === 0 && deleted.length > 0, deleted, failed, backupDir };
}

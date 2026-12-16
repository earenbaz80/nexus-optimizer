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
import { moveFolderToRecycleBin } from './recycleBin.js';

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
  // The environment wins on every platform, so a test can point the three
  // folders at a temporary profile and leave the real one untouched.
  if (process.platform === 'win32') {
    const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const common = process.env.ProgramData || path.join(process.env.SystemDrive || 'C:', 'ProgramData');
    return { appData: roaming, localAppData: local, programData: common };
  }
  return {
    appData: process.env.APPDATA || path.join(os.homedir(), '.config'),
    localAppData: process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'),
    programData: process.env.ProgramData || '/usr/share'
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
/**
 * True when the path or anything below it is a symlink/junction or cannot be
 * read safely. The delete step refuses those trees instead of copying or
 * removing through a reparse point.
 * @param {string} targetPath
 * @returns {boolean}
 */
export function containsReparsePoint(targetPath) {
  let visited = 0;
  /** @type {Array<{ dir: string, depth: number }>} */
  const stack = [{ dir: targetPath, depth: 0 }];
  while (stack.length > 0) {
    const item = stack.pop();
    if (!item) break;
    let stat;
    try {
      stat = fs.lstatSync(item.dir);
    } catch {
      return true;
    }
    if (stat.isSymbolicLink()) return true;
    if (!stat.isDirectory()) continue;
    if (item.depth > 40) return true;
    let entries;
    try {
      entries = fs.readdirSync(item.dir, { withFileTypes: true });
    } catch {
      return true;
    }
    for (const entry of entries) {
      visited += 1;
      if (visited > 20000) return true;
      if (entry.isSymbolicLink()) return true;
      if (entry.isDirectory()) stack.push({ dir: path.join(item.dir, entry.name), depth: item.depth + 1 });
    }
  }
  return false;
}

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
      if (entry.isSymbolicLink()) continue;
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

/** Folder that holds every backup: one dated folder per delete run. */
export function leftoverBackupRoot() {
  return path.join(leftoverRoots().appData, 'NexusOptimizer', 'leftovers-backup');
}

/** Name of the file that records where each saved item came from. */
const MANIFEST = 'manifest.json';

/** Folder that receives a copy before anything is deleted. */
function backupFolder() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.join(leftoverBackupRoot(), stamp);
}

/**
 * Size of a saved item: a file or a folder.
 * @param {string} target
 * @returns {number}
 */
function pathSize(target) {
  try {
    const stat = fs.statSync(target);
    return stat.isDirectory() ? folderSize(target) : stat.size;
  } catch {
    return 0;
  }
}

/**
 * Whether a name from the manifest stays inside its own backup folder. A name
 * with `..`, an absolute path or a sibling folder would let a restore copy a
 * file from anywhere on the disk, so those entries are dropped.
 * @param {string} dir
 * @param {unknown} name
 * @returns {boolean}
 */
function isInsideBackup(dir, name) {
  if (typeof name !== 'string' || !name.trim()) return false;
  if (path.isAbsolute(name)) return false;
  if (name.split(/[\\/]/).includes('..')) return false;
  const root = path.resolve(dir);
  const resolved = path.resolve(root, name);
  const relative = path.relative(root, resolved);
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/**
 * Saved items of one backup folder, with the place each one came from. An entry
 * that points outside the backup is not an item of it and is ignored.
 * @param {string} dir
 * @returns {Array<{ backup: string, original: string, kind: string }>}
 */
function readManifest(dir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8'));
    if (!Array.isArray(parsed?.items)) return [];
    return parsed.items.filter(
      (item) =>
        item &&
        typeof item.backup === 'string' &&
        typeof item.original === 'string' &&
        isInsideBackup(dir, item.backup)
    );
  } catch {
    return [];
  }
}

/**
 * Backups the delete step saved, newest first. A backup made before the app
 * recorded the origin lists what it holds but says the place is unknown.
 * @returns {Promise<{ success: true, dir: string, backups: Array<{ path: string, name: string, createdAt: string | null, sizeBytes: number, items: Array<{ name: string, original: string, sizeBytes: number }> }> }>}
 */
export async function listLeftoverBackups() {
  const root = leftoverBackupRoot();
  /** @type {Array<{ path: string, name: string, createdAt: string | null, sizeBytes: number, items: Array<{ name: string, original: string, sizeBytes: number }> }>} */
  const backups = [];
  /** @type {fs.Dirent[]} */
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return { success: true, dir: root, backups };
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(root, entry.name);
    const items = [];
    const manifest = readManifest(full);
    if (manifest.length > 0) {
      for (const item of manifest) {
        const source = path.join(full, item.backup);
        if (!fs.existsSync(source)) continue;
        items.push({ name: item.backup, original: item.original, sizeBytes: pathSize(source) });
      }
    } else {
      // Saved before the origin was recorded: list the files, not the place.
      for (const saved of fs.readdirSync(full, { withFileTypes: true })) {
        if (saved.name === MANIFEST) continue;
        const source = path.join(full, saved.name);
        items.push({ name: saved.name, original: '', sizeBytes: pathSize(source) });
      }
    }
    if (items.length === 0) continue;
    let createdAt = null;
    try {
      createdAt = fs.statSync(full).birthtime.toISOString();
    } catch {
      createdAt = null;
    }
    const sizeBytes = items.reduce((total, item) => total + item.sizeBytes, 0);
    backups.push({ path: full, name: entry.name, createdAt, sizeBytes, items });
  }

  backups.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return { success: true, dir: root, backups };
}

/**
 * Copies saved items back to the place they came from. A target that already
 * exists is never overwritten, and a path outside the leftover folders is
 * refused. The backup stays in place, so a second restore is possible.
 * @param {unknown} backupDir
 * @param {unknown} [names] items to restore; every item when omitted
 * @returns {Promise<{ success: boolean, restored: string[], failed: Array<{ path: string, error?: string, errorKey?: string, errorParams?: Record<string, string | number> }>, errorKey?: string }>}
 */
export async function restoreLeftoverBackup(backupDir, names) {
  const root = path.resolve(leftoverBackupRoot());
  if (typeof backupDir !== 'string' || !backupDir.trim()) {
    return { success: false, restored: [], failed: [], errorKey: 'advLeftoversBackupInvalid' };
  }
  const dir = path.resolve(backupDir.trim());
  const inside = path.relative(root, dir);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
    return { success: false, restored: [], failed: [], errorKey: 'advLeftoversBackupInvalid' };
  }
  const manifest = readManifest(dir);
  if (manifest.length === 0) {
    return { success: false, restored: [], failed: [], errorKey: 'advLeftoversNoManifest' };
  }

  const wanted = Array.isArray(names) && names.length > 0
    ? new Set(names.filter((name) => typeof name === 'string'))
    : null;
  /** @type {string[]} */
  const restored = [];
  /** @type {Array<{ path: string, error?: string, errorKey?: string, errorParams?: Record<string, string | number> }>} */
  const failed = [];

  for (const item of manifest) {
    if (wanted && !wanted.has(item.backup)) continue;
    // `readManifest` already dropped these; the check stays so the copy below
    // can never read from outside `dir`.
    if (!isInsideBackup(dir, item.backup)) {
      failed.push({ path: path.resolve(item.original), errorKey: 'advLeftoversOutside' });
      continue;
    }
    const source = path.join(dir, item.backup);
    const target = path.resolve(item.original);
    if (!fs.existsSync(source)) {
      failed.push({ path: target, errorKey: 'advLeftoversGone' });
      continue;
    }
    if (!isInsideLeftoverRoots(target) || isOwnAppFolder(target)) {
      failed.push({ path: target, errorKey: 'advLeftoversOutside' });
      continue;
    }
    if (fs.existsSync(target)) {
      failed.push({ path: target, errorKey: 'advLeftoversRestoreExists' });
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.cpSync(source, target, { recursive: true, force: false, errorOnExist: true });
      restored.push(target);
    } catch (err) {
      const detail = await permissionDetail(err);
      failed.push(
        typeof detail === 'string'
          ? { path: target, error: detail }
          : { path: target, errorKey: detail.key, ...(detail.params ? { errorParams: detail.params } : {}) }
      );
    }
  }

  return { success: failed.length === 0 && restored.length > 0, restored, failed };
}

/**
 * Sends one saved backup with every copy inside it to the Windows Recycle Bin.
 * Only a folder below the backup root is accepted, so a bad path cannot move
 * anything else.
 * @param {unknown} backupDir
 * @returns {Promise<{ success: boolean, error?: string, errorKey?: string }>}
 */
export async function deleteLeftoverBackup(backupDir, backupRoot = leftoverBackupRoot()) {
  if (typeof backupDir !== 'string' || !backupDir.trim()) {
    return { success: false, errorKey: 'advLeftoversBackupInvalid' };
  }
  const root = path.resolve(backupRoot);
  const dir = path.resolve(backupDir.trim());
  const inside = path.relative(root, dir);
  if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
    return { success: false, errorKey: 'advLeftoversBackupInvalid' };
  }

  try {
    if (!fs.statSync(dir).isDirectory()) return { success: false, errorKey: 'advLeftoversBackupInvalid' };
  } catch {
    return { success: false, errorKey: 'advLeftoversBackupInvalid' };
  }

  try {
    // The Recycle Bin keeps the copy until the person empties it, so a wrong
    // click can be undone from Windows.
    await moveFolderToRecycleBin(dir);
    return { success: true };
  } catch (err) {
    const detail = await permissionDetail(err);
    return typeof detail === 'string' ? { success: false, error: detail } : { success: false, errorKey: detail.key };
  }
}

/**
 * Copies each path to the backup folder, then deletes it. Paths outside the
 * roots are refused and stay untouched.
 * @param {unknown} paths
 * @returns {Promise<{ success: boolean, deleted: string[], failed: Array<{ path: string, error?: string, errorKey?: string, errorParams?: Record<string, string | number> }>, backupDir: string }>}
 */
export async function deleteLeftovers(paths) {
  const list = Array.isArray(paths) ? paths.filter((item) => typeof item === 'string') : [];
  const deleted = [];
  const failed = [];
  const backupDir = backupFolder();
  /** @type {Array<{ backup: string, original: string, kind: string }>} */
  const saved = [];
  // Two roots can hold a folder with the same name: each copy gets its own
  // place, so the second one is never skipped and then deleted.
  let copied = 0;

  for (const target of list) {
    if (!isInsideLeftoverRoots(target)) {
      failed.push({ path: target, errorKey: 'advLeftoversOutside' });
      continue;
    }
    if (isOwnAppFolder(target)) {
      failed.push({ path: target, errorKey: 'advLeftoversOwnFolder' });
      continue;
    }
    const resolved = path.resolve(target);
    if (resolved.toLowerCase().includes(`${path.sep.toLowerCase()}leftovers-backup${path.sep.toLowerCase()}`)) {
      failed.push({ path: target, errorKey: 'advLeftoversOwnBackup' });
      continue;
    }

    try {
      if (!fs.existsSync(resolved)) {
        failed.push({ path: target, errorKey: 'advLeftoversGone' });
        continue;
      }
      if (containsReparsePoint(resolved)) {
        failed.push({ path: target, errorKey: 'advLeftoversLink' });
        continue;
      }
      if (copied === 0) fs.mkdirSync(backupDir, { recursive: true });
      copied += 1;
      const destination = path.join(backupDir, `${String(copied).padStart(2, '0')}-${path.basename(resolved)}`);
      const isFolder = fs.statSync(resolved).isDirectory();
      fs.cpSync(resolved, destination, { recursive: true, force: false, errorOnExist: false });
      fs.rmSync(resolved, { recursive: true, force: false });
      saved.push({
        backup: path.basename(destination),
        original: resolved,
        kind: isFolder ? 'directory' : 'file'
      });
      deleted.push(target);
    } catch (err) {
      const detail = await permissionDetail(err);
      failed.push(
        typeof detail === 'string'
          ? { path: target, error: detail }
          : { path: target, errorKey: detail.key, ...(detail.params ? { errorParams: detail.params } : {}) }
      );
    }
  }

  // The origin is what makes a later restore possible: without it the copy is
  // an unnamed folder. A manifest that cannot be written does not stop the
  // delete, which is what the person asked for.
  if (saved.length > 0) {
    try {
      fs.writeFileSync(
        path.join(backupDir, MANIFEST),
        JSON.stringify({ createdAt: new Date().toISOString(), items: saved }, null, 2),
        'utf8'
      );
    } catch {
      // The copy stays; only the recorded origin is missing.
    }
  }

  return { success: failed.length === 0 && deleted.length > 0, deleted, failed, backupDir };
}

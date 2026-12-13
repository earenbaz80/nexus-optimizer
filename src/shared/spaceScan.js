/**
 * Read-only space scans for the advanced tools panel:
 * large files, duplicate files, empty folders, plus a file shredder.
 *
 * Invariants:
 * - The scans never delete or move a file; only the shredder writes, and only
 *   to the path the caller sent.
 * - The caller's folder never reaches a shell: it goes through `psQuote` into a
 *   script that runs with `-EncodedCommand`, or as a separate `find` argument.
 * - Every number is what the host printed; a scan that fails says so instead of
 *   returning an empty list that reads as "nothing found".
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { pipeline } from 'stream/promises';
import { promisify } from 'util';
import crypto from 'crypto';
import { runPowerShellScript } from './systemClean.js';
import { psQuote } from './privileges.js';
import { failureReply } from './errorDetail.js';

const execFileAsync = promisify(execFile);
const isWindows = process.platform === 'win32';

/** Limits keep a scan from walking a whole drive by accident. */
const LIMITS = {
  limit: { min: 1, max: 500, fallback: 200 },
  minMb: { min: 1, max: 10000, fallback: 50 },
  minKb: { min: 1, max: 1000000, fallback: 512 },
  passes: { min: 1, max: 3, fallback: 3 }
};

/**
 * @param {unknown} value
 * @param {{ min: number, max: number, fallback: number }} bounds
 * @returns {number}
 */
function clampInt(value, bounds) {
  const number = Number(value);
  if (!Number.isFinite(number)) return bounds.fallback;
  return Math.min(bounds.max, Math.max(bounds.min, Math.trunc(number)));
}

/**
 * A folder to scan: absolute path that exists and is a directory.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidRootPath(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const resolved = path.resolve(value.trim());
    if (!path.isAbsolute(resolved)) return false;
    return fs.statSync(resolved).isDirectory();
  } catch {
    return false;
  }
}

/** True when `child` is `parent` or lives below it. */
function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Folders the space scans may walk.
 *
 * The scans fill the shredder's list, so a folder the person is not meant to
 * touch must never reach it. Allowed: anything under the home folder or the
 * temp folder and, on Windows, any folder on a drive other than the system
 * one. The check uses the real path, so a junction cannot stand in for
 * `C:\\Windows`.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isAllowedScanRoot(value) {
  if (!isValidRootPath(value)) return false;
  let real;
  let home;
  let temp;
  try {
    real = fs.realpathSync(path.resolve(String(value).trim()));
    home = fs.realpathSync(os.homedir());
    temp = fs.realpathSync(os.tmpdir());
  } catch {
    return false;
  }
  if (isInside(home, real) || isInside(temp, real)) return true;
  if (!isWindows) return false;
  const systemDrive = (process.env.SystemDrive || 'C:').replace(/[\\/]+$/, '').toLowerCase();
  const drive = path.parse(real).root.replace(/[\\/]+$/, '').toLowerCase();
  return Boolean(drive) && drive !== systemDrive;
}

/** Row format written by the PowerShell scans: `<bytes>\t<path>`. */
const ROW = /^(\d+)\t(.+)$/;

/**
 * @param {unknown} text
 * @returns {Array<{ path: string, sizeBytes: number }>}
 */
export function parseLargeFileRows(text) {
  if (typeof text !== 'string') return [];
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const match = ROW.exec(line.trim());
    if (!match) continue;
    const sizeBytes = Number(match[1]);
    if (!Number.isFinite(sizeBytes) || sizeBytes < 0) continue;
    rows.push({ path: match[2], sizeBytes });
  }
  return rows;
}

/**
 * Grows groups of same size + same hash: that is what a duplicate is.
 * @param {Array<{ path: string, sizeBytes: number, hash: string }>} entries
 * @returns {Array<{ sizeBytes: number, hash: string, files: string[] }>}
 */
export function groupByHash(entries) {
  const groups = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || typeof entry.path !== 'string' || typeof entry.hash !== 'string') continue;
    if (!Number.isFinite(entry.sizeBytes) || entry.sizeBytes <= 0) continue;
    const key = `${entry.sizeBytes}:${entry.hash.toLowerCase()}`;
    const group = groups.get(key) || { sizeBytes: entry.sizeBytes, hash: entry.hash, files: [] };
    group.files.push(entry.path);
    groups.set(key, group);
  }
  return [...groups.values()]
    .filter((group) => group.files.length > 1)
    .sort((a, b) => b.sizeBytes - a.sizeBytes);
}

/**
 * @param {unknown} text
 * @returns {string[]}
 */
export function parseEmptyFolderLines(text) {
  if (typeof text !== 'string') return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** @param {string} root @param {number} minBytes @param {number} limit */
async function windowsLargeFiles(root, minBytes, limit) {
  const script = [
    `$ErrorActionPreference = 'Stop'`,
    `Get-ChildItem -LiteralPath ${psQuote(path.resolve(root))} -Recurse -File -Force -ErrorAction SilentlyContinue |`,
    `  Where-Object { $_.Length -ge ${minBytes} } |`,
    `  Sort-Object Length -Descending |`,
    `  Select-Object -First ${limit + 1} |`,
    `  ForEach-Object { '{0}{1}{2}' -f $_.Length, [char]9, $_.FullName }`
  ].join('\n');
  return runPowerShellScript(script);
}

/** @param {string} root @param {number} minBytes @param {number} limit */
async function windowsEmptyFolders(root, limit) {
  const script = [
    `$ErrorActionPreference = 'Stop'`,
    `Get-ChildItem -LiteralPath ${psQuote(path.resolve(root))} -Recurse -Directory -Force -ErrorAction SilentlyContinue |`,
    `  ForEach-Object { if (-not (Get-ChildItem -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue)) { $_.FullName } } |`,
    `  Select-Object -First ${limit + 1}`
  ].join('\n');
  return runPowerShellScript(script);
}

/** Bytes read from the start and from the end of a file in the quick pass. */
const PARTIAL_WINDOW = 64 * 1024;

/** Files hashed at the same time: more would only make the disk jump around. */
const HASH_PARALLEL = 4;

/** @param {Buffer[]} chunks */
function sha256(chunks) {
  const hash = crypto.createHash('sha256');
  for (const chunk of chunks) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * Fills the whole buffer from `position`. A short read means the file changed
 * while the scan ran: it throws instead of hashing zero bytes, so the file is
 * dropped rather than reported with a wrong fingerprint.
 * @param {import('node:fs/promises').FileHandle} handle
 * @param {Buffer} buffer
 * @param {number} position
 */
async function readExact(handle, buffer, position) {
  let done = 0;
  while (done < buffer.length) {
    const { bytesRead } = await handle.read(buffer, done, buffer.length - done, position + done);
    if (bytesRead === 0) throw new Error('The file changed while the scan read it.');
    done += bytesRead;
  }
}

/**
 * Head and tail of a file, hashed together. Two files with the same size and a
 * different head or tail stop here; only the rest reach the full hash. A file
 * no bigger than both windows is read whole, so its fingerprint is final.
 *
 * @param {string} file
 * @param {number} size
 * @returns {Promise<{ hash: string, complete: boolean }>}
 */
async function partialFingerprint(file, size) {
  const handle = await fs.promises.open(file, 'r');
  try {
    if (size <= PARTIAL_WINDOW * 2) {
      const whole = Buffer.alloc(size);
      await readExact(handle, whole, 0);
      return { hash: sha256([whole]), complete: true };
    }
    const head = Buffer.alloc(PARTIAL_WINDOW);
    const tail = Buffer.alloc(PARTIAL_WINDOW);
    await readExact(handle, head, 0);
    await readExact(handle, tail, size - PARTIAL_WINDOW);
    return { hash: sha256([head, tail]), complete: false };
  } finally {
    await handle.close();
  }
}

/**
 * @param {string} file
 * @returns {Promise<string>}
 */
async function fullFingerprint(file) {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
}

/**
 * Runs `worker` over the items with at most `limit` in flight.
 * @template T, R
 * @param {T[]} items
 * @param {number} limit
 * @param {(item: T) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Groups the items by key and keeps only the groups with more than one item:
 * a single file under a key has no copy.
 * @template T
 * @param {Array<T | null>} items
 * @param {(item: T) => string} keyOf
 * @returns {T[]}
 */
function repeatedOnly(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    if (!item) continue;
    const key = keyOf(item);
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups.values()].filter((list) => list.length > 1).flat();
}

/**
 * Files that share a size, then a quick fingerprint, then a full SHA-256.
 * Only a file whose head and tail match another one is read to the end.
 *
 * @param {Array<{ path: string, sizeBytes: number }>} rows
 * @returns {Promise<Array<{ sizeBytes: number, hash: string, files: string[] }>>}
 */
export async function duplicateGroups(rows) {
  const sameSize = repeatedOnly(
    rows.filter((row) => Number.isFinite(row.sizeBytes) && row.sizeBytes > 0),
    (row) => String(row.sizeBytes)
  );

  const printed = await mapLimit(sameSize, HASH_PARALLEL, async (row) => {
    try {
      return { path: row.path, sizeBytes: row.sizeBytes, print: await partialFingerprint(row.path, row.sizeBytes) };
    } catch {
      // A file that vanished or is locked is not offered.
      return null;
    }
  });

  const candidates = repeatedOnly(printed, (row) => `${row.sizeBytes}:${row.print.hash}`);

  const hashed = await mapLimit(candidates, HASH_PARALLEL, async (row) => {
    try {
      return {
        path: row.path,
        sizeBytes: row.sizeBytes,
        hash: row.print.complete ? row.print.hash : await fullFingerprint(row.path)
      };
    } catch {
      return null;
    }
  });

  return groupByHash(hashed.filter((row) => row !== null));
}

/**
 * Lists size and path of every file at or above `minBytes`. The hashing runs in
 * Node, so only the candidates touch the disk again.
 * @param {string} root @param {number} minBytes
 */
async function windowsFileRows(root, minBytes) {
  const script = [
    `$ErrorActionPreference = 'Stop'`,
    `Get-ChildItem -LiteralPath ${psQuote(path.resolve(root))} -Recurse -File -Force -ErrorAction SilentlyContinue |`,
    `  Where-Object { $_.Length -ge ${minBytes} } |`,
    `  ForEach-Object { '{0}{1}{2}' -f $_.Length, [char]9, $_.FullName }`
  ].join('\n');
  return runPowerShellScript(script);
}

/**
 * @param {string} root
 * @param {number} minBytes
 */
async function unixLargeFiles(root, minBytes) {
  const { stdout } = await execFileAsync(
    'find',
    [path.resolve(root), '-type', 'f', '-size', `${Math.max(1, Math.ceil(minBytes / 1024))}k`, '-printf', '%s\t%p\n'],
    { timeout: 120000, maxBuffer: 8 * 1024 * 1024 }
  );
  return stdout;
}

/** @param {string} root */
async function unixEmptyFolders(root) {
  const { stdout } = await execFileAsync('find', [path.resolve(root), '-type', 'd', '-empty'], {
    timeout: 120000,
    maxBuffer: 8 * 1024 * 1024
  });
  return stdout;
}

/**
 * Files at or above `minMb`, largest first. Never deletes anything.
 * @param {{ root?: string, minMb?: number, limit?: number }} [options]
 */
export async function scanLargeFiles({ root, minMb = LIMITS.minMb.fallback, limit = LIMITS.limit.fallback } = {}) {
  if (!isValidRootPath(root)) return { success: false, errorKey: 'advInvalidRoot' };
  if (!isAllowedScanRoot(root)) return { success: false, errorKey: 'advScanRootNotAllowed' };
  const size = clampInt(minMb, LIMITS.minMb);
  const max = clampInt(limit, LIMITS.limit);
  try {
    const text = isWindows
      ? await windowsLargeFiles(root, size * 1024 * 1024, max)
      : await unixLargeFiles(root, size * 1024 * 1024);
    const all = parseLargeFileRows(text);
    return {
      success: true,
      root: path.resolve(root),
      files: all.slice(0, max),
      truncated: all.length > max
    };
  } catch (err) {
    return failureReply(err);
  }
}

/**
 * Groups of two or more files with the same size and the same SHA-256 hash.
 * @param {{ root?: string, minKb?: number, limit?: number }} [options]
 */
export async function scanDuplicates({ root, minKb = LIMITS.minKb.fallback, limit = LIMITS.limit.fallback } = {}) {
  if (!isValidRootPath(root)) return { success: false, errorKey: 'advInvalidRoot' };
  if (!isAllowedScanRoot(root)) return { success: false, errorKey: 'advScanRootNotAllowed' };
  if (!isWindows) return { success: false, errorKey: 'advDuplicatesWindowsOnly' };
  const size = clampInt(minKb, LIMITS.minKb);
  const max = clampInt(limit, LIMITS.limit);
  try {
    const text = await windowsFileRows(root, size * 1024);
    const groups = await duplicateGroups(parseLargeFileRows(text));
    return {
      success: true,
      root: path.resolve(root),
      groups: groups.slice(0, max),
      truncated: groups.length > max
    };
  } catch (err) {
    return failureReply(err);
  }
}

/**
 * Folders with no file and no folder inside.
 * @param {{ root?: string, limit?: number }} [options]
 */
export async function scanEmptyFolders({ root, limit = LIMITS.limit.fallback } = {}) {
  if (!isValidRootPath(root)) return { success: false, errorKey: 'advInvalidRoot' };
  if (!isAllowedScanRoot(root)) return { success: false, errorKey: 'advScanRootNotAllowed' };
  const max = clampInt(limit, LIMITS.limit);
  try {
    const text = isWindows ? await windowsEmptyFolders(root, max) : await unixEmptyFolders(root);
    const all = parseEmptyFolderLines(text);
    return {
      success: true,
      root: path.resolve(root),
      folders: all.slice(0, max),
      truncated: all.length > max
    };
  } catch (err) {
    return failureReply(err);
  }
}

/**
 * The files a scan offered in this app session.
 *
 * The shredder accepts only these paths, so a request that names a file the
 * person never saw in a list cannot erase it. Keys are resolved, and compared
 * without case on Windows. The list is bounded: the oldest entry leaves first.
 *
 * @param {{ max?: number }} [options]
 */
export function createScannedFiles({ max = 20000 } = {}) {
  /** @type {Set<string>} */
  const files = new Set();
  /** @param {unknown} value */
  const keyOf = (value) => {
    const resolved = path.resolve(String(value));
    return isWindows ? resolved.toLowerCase() : resolved;
  };
  return {
    /** @param {unknown} values paths the scan returned */
    remember(values) {
      for (const value of Array.isArray(values) ? values : []) {
        if (typeof value !== 'string' || !value.trim()) continue;
        files.add(keyOf(value));
      }
      while (files.size > max) {
        const oldest = files.values().next().value;
        if (oldest === undefined) break;
        files.delete(oldest);
      }
    },
    /** @param {unknown} value */
    has(value) {
      return typeof value === 'string' && files.has(keyOf(value));
    },
    /** @param {unknown} value a file that was just shredded */
    take(value) {
      if (typeof value === 'string') files.delete(keyOf(value));
    }
  };
}

/**
 * Overwrites the file with random bytes `passes` times and deletes it.
 *
 * This is not a guarantee: on an SSD with TRIM the controller may keep the old
 * blocks, so the panel has to say so.
 * @param {string} targetPath
 * @param {{ passes?: number }} [options]
 */
export async function shredFile(targetPath, { passes = LIMITS.passes.fallback } = {}) {
  if (typeof targetPath !== 'string' || !targetPath.trim()) {
    return { success: false, errorKey: 'advShredMissingPath' };
  }
  const resolved = path.resolve(targetPath.trim());
  let handle = null;
  const closeHandle = () => {
    if (handle === null) return;
    try {
      fs.closeSync(handle);
    } catch {
      // Already closed.
    }
    handle = null;
  };
  try {
    // The order, and each check, protects a different file. Do not undo one:
    // 1) lstat without links: through a link the passes would hit its target.
    // 2) fstat the open handle, not the path: the path can change before the
    //    open lands, so the handle is the only trusted source.
    // 3) only one name (nlink 1): with two names the content belongs to
    //    another path as well, and that path was never shown to the person.
    // 4) unlink the name with the handle still open, then overwrite: once the
    //    name is gone, no swap can point the delete or the passes elsewhere.
    const before = fs.lstatSync(resolved, { bigint: true });
    if (before.isSymbolicLink()) {
      return { success: false, errorKey: 'advShredLinked' };
    }
    if (!before.isFile()) {
      return { success: false, errorKey: 'advShredNotFile' };
    }

    handle = fs.openSync(resolved, 'r+');
    const opened = fs.fstatSync(handle, { bigint: true });
    if (!opened.isFile()) {
      closeHandle();
      return { success: false, errorKey: 'advShredNotFile' };
    }
    if (opened.dev !== before.dev || opened.ino !== before.ino) {
      closeHandle();
      return { success: false, errorKey: 'advShredChanged' };
    }
    if (opened.nlink !== 1n) {
      closeHandle();
      return { success: false, errorKey: 'advShredLinked' };
    }

    const size = Number(opened.size);
    const count = clampInt(passes, LIMITS.passes);

    fs.unlinkSync(resolved);

    const chunk = Buffer.allocUnsafe(256 * 1024);
    for (let pass = 0; pass < count; pass += 1) {
      let written = 0;
      while (written < size) {
        const length = Math.min(chunk.length, size - written);
        crypto.randomFillSync(chunk, 0, length);
        fs.writeSync(handle, chunk, 0, length, written);
        written += length;
      }
      fs.fsyncSync(handle);
      fs.ftruncateSync(handle, size);
    }
    closeHandle();
    return { success: true, path: resolved, passes: count, sizeBytes: size };
  } catch (err) {
    closeHandle();
    return failureReply(err);
  }
}

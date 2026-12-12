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
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import crypto from 'crypto';
import { runPowerShellScript } from './systemClean.js';
import { psQuote } from './privileges.js';
import { errorDetail } from './errorDetail.js';

const execFileAsync = promisify(execFile);
const isWindows = process.platform === 'win32';

/** Limits keep a scan from walking a whole drive by accident. */
const LIMITS = {
  limit: { min: 1, max: 500, fallback: 200 },
  minMb: { min: 1, max: 10000, fallback: 50 },
  minKb: { min: 1, max: 1000000, fallback: 512 },
  passes: { min: 1, max: 7, fallback: 3 }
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

/**
 * Turns a failure into a detail the panel can show: a key when the host has one,
 * else the reason the tool printed, never `Command failed: ...`.
 * @param {unknown} err
 */
function failure(err) {
  const detail = errorDetail(err);
  if (typeof detail === 'string') {
    return { success: false, error: detail };
  }
  return { success: false, errorKey: detail.key, errorParams: detail.params };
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
 * Keeps the groups a duplicate scan can report: same size, two files or more.
 * @param {Array<{ path: string, sizeBytes: number }>} entries
 * @returns {Array<{ sizeBytes: number, files: string[] }>}
 */
export function groupBySize(entries) {
  const bySize = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || typeof entry.path !== 'string' || !entry.path.trim()) continue;
    if (!Number.isFinite(entry.sizeBytes) || entry.sizeBytes <= 0) continue;
    const list = bySize.get(entry.sizeBytes) || [];
    list.push(entry.path);
    bySize.set(entry.sizeBytes, list);
  }
  return [...bySize.entries()]
    .filter(([, files]) => files.length > 1)
    .map(([sizeBytes, files]) => ({ sizeBytes, files }))
    .sort((a, b) => b.sizeBytes - a.sizeBytes);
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
 * @returns {Array<{ path: string, sizeBytes: number, hash: string }>}
 */
export function parseHashRows(text) {
  if (typeof text !== 'string') return [];
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split('\t');
    if (parts.length < 3) continue;
    const sizeBytes = Number(parts[0]);
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) continue;
    if (!/^[0-9a-f]{64}$/i.test(parts[1])) continue;
    rows.push({ sizeBytes, hash: parts[1], path: parts.slice(2).join('\t') });
  }
  return rows;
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

/**
 * @param {string} root
 * @returns {string}
 */
function rootLiteral(root) {
  return path.resolve(root);
}

/** @param {string} root @param {number} minBytes @param {number} limit */
async function windowsLargeFiles(root, minBytes, limit) {
  const script = [
    `$ErrorActionPreference = 'Stop'`,
    `Get-ChildItem -LiteralPath ${psQuote(rootLiteral(root))} -Recurse -File -Force -ErrorAction SilentlyContinue |`,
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
    `Get-ChildItem -LiteralPath ${psQuote(rootLiteral(root))} -Recurse -Directory -Force -ErrorAction SilentlyContinue |`,
    `  ForEach-Object { if (-not (Get-ChildItem -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue)) { $_.FullName } } |`,
    `  Select-Object -First ${limit + 1}`
  ].join('\n');
  return runPowerShellScript(script);
}

/** @param {string} root @param {number} minBytes */
async function windowsHashRows(root, minBytes) {
  const script = [
    `$ErrorActionPreference = 'Stop'`,
    `Get-ChildItem -LiteralPath ${psQuote(rootLiteral(root))} -Recurse -File -Force -ErrorAction SilentlyContinue |`,
    `  Where-Object { $_.Length -ge ${minBytes} } |`,
    `  Group-Object Length | Where-Object { $_.Count -gt 1 } |`,
    `  ForEach-Object { $_.Group } |`,
    `  ForEach-Object {`,
    `    $hash = Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256 -ErrorAction SilentlyContinue`,
    `    if ($hash) { '{0}{1}{2}{3}{4}' -f $_.Length, [char]9, $hash.Hash, [char]9, $_.FullName }`,
    `  }`
  ].join('\n');
  return runPowerShellScript(script);
}

/**
 * @param {string} root
 * @param {number} minBytes
 * @param {number} limit
 */
async function unixLargeFiles(root, minBytes, limit) {
  const { stdout } = await execFileAsync(
    'find',
    [rootLiteral(root), '-type', 'f', '-size', `${Math.max(1, Math.ceil(minBytes / 1024))}k`, '-printf', '%s\t%p\n'],
    { timeout: 120000, maxBuffer: 8 * 1024 * 1024 }
  );
  return stdout;
}

/** @param {string} root @param {number} limit */
async function unixEmptyFolders(root, limit) {
  const { stdout } = await execFileAsync('find', [rootLiteral(root), '-type', 'd', '-empty'], {
    timeout: 120000,
    maxBuffer: 8 * 1024 * 1024
  });
  return stdout.split(/\r?\n/).slice(0, limit + 1).join('\n');
}

/**
 * Files at or above `minMb`, largest first. Never deletes anything.
 * @param {{ root?: string, minMb?: number, limit?: number }} [options]
 */
export async function scanLargeFiles({ root, minMb = LIMITS.minMb.fallback, limit = LIMITS.limit.fallback } = {}) {
  if (!isValidRootPath(root)) return { success: false, errorKey: 'advInvalidRoot' };
  const size = clampInt(minMb, LIMITS.minMb);
  const max = clampInt(limit, LIMITS.limit);
  try {
    const text = isWindows
      ? await windowsLargeFiles(root, size * 1024 * 1024, max)
      : await unixLargeFiles(root, size * 1024 * 1024, max);
    const all = parseLargeFileRows(text);
    return {
      success: true,
      root: rootLiteral(root),
      files: all.slice(0, max),
      truncated: all.length > max
    };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Groups of two or more files with the same size and the same SHA-256 hash.
 * @param {{ root?: string, minKb?: number, limit?: number }} [options]
 */
export async function scanDuplicates({ root, minKb = LIMITS.minKb.fallback, limit = LIMITS.limit.fallback } = {}) {
  if (!isValidRootPath(root)) return { success: false, errorKey: 'advInvalidRoot' };
  if (!isWindows) return { success: false, errorKey: 'advDuplicatesWindowsOnly' };
  const size = clampInt(minKb, LIMITS.minKb);
  const max = clampInt(limit, LIMITS.limit);
  try {
    const text = await windowsHashRows(root, size * 1024);
    const groups = groupByHash(parseHashRows(text));
    return {
      success: true,
      root: rootLiteral(root),
      groups: groups.slice(0, max),
      truncated: groups.length > max
    };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Folders with no file and no folder inside.
 * @param {{ root?: string, limit?: number }} [options]
 */
export async function scanEmptyFolders({ root, limit = LIMITS.limit.fallback } = {}) {
  if (!isValidRootPath(root)) return { success: false, errorKey: 'advInvalidRoot' };
  const max = clampInt(limit, LIMITS.limit);
  try {
    const text = isWindows ? await windowsEmptyFolders(root, max) : await unixEmptyFolders(root, max);
    const all = parseEmptyFolderLines(text);
    return {
      success: true,
      root: rootLiteral(root),
      folders: all.slice(0, max),
      truncated: all.length > max
    };
  } catch (err) {
    return failure(err);
  }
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
  try {
    if (!fs.statSync(resolved).isFile()) {
      return { success: false, errorKey: 'advShredNotFile' };
    }
    const size = fs.statSync(resolved).size;
    const count = clampInt(passes, LIMITS.passes);
    handle = fs.openSync(resolved, 'r+');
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
    fs.closeSync(handle);
    handle = null;
    fs.unlinkSync(resolved);
    return { success: true, path: resolved, passes: count, sizeBytes: size };
  } catch (err) {
    if (handle !== null) {
      try {
        fs.closeSync(handle);
      } catch {
        // Already closed.
      }
    }
    return failure(err);
  }
}

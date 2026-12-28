/**
 * Chromium writes copies of the renderer files it loads into %TEMP% with
 * random UUID names (`<uuid>.tmp.js`, `.tmp.css`, `.tmp.html`) and does not
 * remove them on Windows when Electron closes.
 *
 * They are exact byte copies of files from the app's `dist` directory, so the
 * cleanup matches by content hash. Only files created after this process
 * started are removed: files from another running copy of the app are left
 * alone.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const CHROMIUM_TEMP_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.tmp\.(js|css|html)$/i;
const ASSET_EXTENSIONS = new Set(['.js', '.css', '.html']);

function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    /* no shared memory: no wait */
  }
}

function hashFile(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/**
 * Hashes the built renderer files Chromium can copy to temp.
 *
 * @param {string} distDir
 * @returns {Set<string>}
 */
export function hashDistAssets(distDir) {
  const hashes = new Set();
  const visit = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else if (entry.isFile() && ASSET_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        try {
          hashes.add(hashFile(full));
        } catch {
          // An unreadable asset cannot be matched; skip it.
        }
      }
    }
  };
  if (distDir) visit(distDir);
  return hashes;
}

/**
 * Lists the Chromium temp copies already present before this app opens a
 * window. Those belong to another run or another app and are not touched.
 *
 * @param {string} [dir]
 * @returns {Set<string>}
 */
export function snapshotChromiumTempFiles(dir = os.tmpdir()) {
  const names = new Set();
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && CHROMIUM_TEMP_NAME.test(entry.name)) names.add(entry.name);
    }
  } catch {
    // Cleanup never blocks the app.
  }
  return names;
}

/**
 * Removes Chromium temp copies created during this run whose bytes match one
 * of the app's built assets.
 *
 * @param {{ dir?: string, baseline?: Set<string>, hashes?: Set<string>, attempts?: number, waitMs?: number }} [options]
 * @returns {number} how many files were deleted
 */
export function cleanupChromiumTempFiles({
  dir = os.tmpdir(),
  baseline = new Set(),
  hashes = new Set(),
  attempts = 5,
  waitMs = 40
} = {}) {
  if (!hashes || hashes.size === 0) return 0;
  let names;
  try {
    names = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  let removed = 0;
  for (const entry of names) {
    if (!entry.isFile()) continue;
    if (baseline.has(entry.name) || !CHROMIUM_TEMP_NAME.test(entry.name)) continue;
    const full = path.join(dir, entry.name);
    let digest;
    try {
      digest = hashFile(full);
    } catch {
      continue;
    }
    if (!hashes.has(digest)) continue;
    for (let i = 0; i < attempts; i += 1) {
      try {
        fs.unlinkSync(full);
        removed += 1;
        break;
      } catch (err) {
        if (err && err.code === 'ENOENT') break;
        if (i === attempts - 1) break;
        sleepSync(waitMs);
      }
    }
  }
  return removed;
}

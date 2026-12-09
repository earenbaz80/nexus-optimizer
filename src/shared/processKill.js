/**
 * Process kill guard: the protected list and the PID -> name read.
 *
 * Both kill paths use this module: the local API (server.ts) and the packaged
 * app (electron/killProcessIpc.js). The list and the read live together so the
 * two paths cannot disagree about what a PID is.
 *
 * The runner is injected: the server passes its `execAdmin` wrapper, which
 * retries behind UAC when a command needs elevation; the Electron main process
 * passes nothing and uses plain `execFile`. `tasklist` needs no elevation, so
 * the server keeps its behaviour and never shows a prompt for a name read.
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import os from 'os';

const execFileAsync = promisify(execFile);

export const PROTECTED_PROCESSES = new Set([
  'system', 'system idle process', 'smss.exe', 'csrss.exe', 'wininit.exe',
  'winlogon.exe', 'services.exe', 'lsass.exe', 'svchost.exe'
]);

/**
 * True when the executable name belongs to a critical process.
 *
 * @param {unknown} name Executable name, e.g. "lsass.exe".
 * @returns {boolean}
 */
export function isProtectedProcessName(name) {
  if (typeof name !== 'string') return false;
  return PROTECTED_PROCESSES.has(name.trim().toLowerCase());
}

/**
 * Reads the name from one `tasklist /FO CSV` line.
 *
 * A match starts with a quoted name: `"lsass.exe","744","Services",...`.
 * When no task matches, tasklist prints a localized INFO line instead, and that
 * line is not a process name.
 *
 * @param {unknown} stdout
 * @returns {string | null}
 */
export function parseTasklistName(stdout) {
  if (typeof stdout !== 'string') return null;
  const line = stdout.trim().split(/\r?\n/)[0] || '';
  if (!line.startsWith('"')) return null;
  const name = line.split('","')[0].replace(/"/g, '').trim();
  return name || null;
}

/**
 * @typedef {(file: string, args: string[], options: Record<string, unknown>) => Promise<{ stdout: string }>} Runner
 */

/**
 * Resolves the executable name of a PID.
 *
 * @param {number} pid
 * @param {{ run?: Runner, platform?: string, readFile?: (path: string, encoding: 'utf8') => string }} [deps]
 * @returns {Promise<string | null>} Name, or null when the PID does not exist.
 */
export async function readProcessName(pid, deps = {}) {
  if (!Number.isInteger(pid) || pid <= 0) return null;

  const run = deps.run ?? execFileAsync;
  const platform = deps.platform ?? os.platform();
  const readFile = deps.readFile ?? ((file, encoding) => fs.readFileSync(file, encoding));

  try {
    if (platform === 'win32') {
      const { stdout } = await run(
        'tasklist.exe',
        ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'],
        { timeout: 8000, windowsHide: true }
      );
      return parseTasklistName(stdout);
    }

    if (platform === 'linux') {
      const comm = readFile(`/proc/${pid}/comm`, 'utf8').trim();
      return comm || null;
    }

    const { stdout } = await run('ps', ['-p', String(pid), '-o', 'comm='], { timeout: 8000 });
    return String(stdout ?? '').trim() || null;
  } catch {
    return null;
  }
}

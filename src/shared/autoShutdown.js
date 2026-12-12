/**
 * Timed power actions.
 *
 * Windows and Linux accept a delay for shutdown and restart. Neither accepts a
 * delay for suspend, so the module says that instead of pretending to schedule
 * one.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { failureReply } from './errorDetail.js';

const execFileAsync = promisify(execFile);

/** Actions the panel offers. */
export const POWER_ACTIONS = ['shutdown', 'restart', 'sleep'];

/** Shortest and longest delay in seconds, as `shutdown.exe` accepts it. */
const MIN_SECONDS = 30;
const MAX_SECONDS = 86400;

/**
 * @param {string} file
 * @returns {string}
 */
function stateFile(file) {
  return file || path.join(os.tmpdir(), 'nexus-shutdown.json');
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidSeconds(value) {
  // A numeric string is not an integer: the caller states the value, and the
  // panel converts it before asking.
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_SECONDS &&
    value <= MAX_SECONDS
  );
}

/**
 * Arguments for `shutdown.exe`. Throws on an unknown action, on a delay the
 * tool rejects and on suspend, which has no timer.
 *
 * @param {string} action
 * @param {number} seconds
 * @returns {string[]}
 */
export function buildShutdownArgs(action, seconds) {
  if (!POWER_ACTIONS.includes(action)) throw new Error('advUnknownAction');
  if (action === 'sleep') throw new Error('advSleepNoTimer');
  if (!isValidSeconds(seconds)) throw new Error('advInvalidSeconds');
  return [action === 'restart' ? '/r' : '/s', '/t', String(Number(seconds))];
}

/**
 * Schedules a shutdown or a restart. The message says what the system answered,
 * and the file only records a schedule the machine accepted.
 *
 * @param {string} action
 * @param {number} seconds
 * @returns {Promise<{ success: true, action: string, seconds: number, at: string } | { success: false, errorKey?: string, error?: string }>}
 */
export async function scheduleShutdown(action, seconds) {
  // `buildShutdownArgs` owns the checks; its message is the key to show.
  let args;
  try {
    args = buildShutdownArgs(action, seconds);
  } catch (err) {
    return { success: false, errorKey: (err instanceof Error ? err.message : '') || 'advUnknownAction' };
  }

  const delay = Number(seconds);
  const at = new Date(Date.now() + delay * 1000).toISOString();

  try {
    if (process.platform === 'win32') {
      await execFileAsync('shutdown.exe', args, {
        timeout: 20000,
        windowsHide: true
      });
    } else if (process.platform === 'linux') {
      const minutes = Math.max(1, Math.ceil(delay / 60));
      await execFileAsync('shutdown', [action === 'restart' ? '-r' : '-h', `+${minutes}`], {
        timeout: 20000
      });
    } else {
      return { success: false, errorKey: 'hostWindowsOnly' };
    }
  } catch (err) {
    return failureReply(err);
  }

  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ action, seconds: delay, at }), 'utf8');
  } catch {
    // The system already accepted the timer; the record is only for the panel.
  }

  return { success: true, action, seconds: delay, at };
}

/**
 * Cancels a pending timer and forgets the record.
 *
 * @returns {Promise<{ success: true } | { success: false, error?: string, errorKey?: string }>}
 */
export async function cancelShutdown() {
  try {
    if (process.platform === 'win32') {
      await execFileAsync('shutdown.exe', ['/a'], { timeout: 20000, windowsHide: true });
    } else if (process.platform === 'linux') {
      await execFileAsync('shutdown', ['-c'], { timeout: 20000 });
    } else {
      return { success: false, errorKey: 'hostWindowsOnly' };
    }
  } catch (err) {
    // 1116 is ERROR_NO_SHUTDOWN_IN_PROGRESS: there is nothing to cancel, and
    // the record has to go so the panel stops showing a timer.
    const text = `${err?.message ?? ''} ${err?.stderr ?? ''} ${err?.code ?? ''}`;
    if (/1116|no shutdown|ningún apagado|aucun arrêt|nessun arresto|nenhum desligamento|シャットダウン.*ありません/i.test(text)) {
      fs.rmSync(stateFile(), { force: true });
      return { success: true };
    }
    return failureReply(err);
  }

  fs.rmSync(stateFile(), { force: true });
  return { success: true };
}

/**
 * Reads the record the last successful schedule wrote.
 *
 * @param {string} [file]
 * @returns {{ pending: boolean, action?: string, seconds?: number, at?: string }}
 */
export function readScheduledShutdown(file) {
  try {
    const raw = fs.readFileSync(stateFile(file), 'utf8');
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return { pending: false };
    if (!POWER_ACTIONS.includes(data.action)) return { pending: false };
    // A timer whose time already passed is not pending.
    const at = typeof data.at === 'string' ? new Date(data.at) : null;
    if (!at || Number.isNaN(at.getTime()) || at.getTime() <= Date.now()) return { pending: false };
    return { pending: true, action: data.action, seconds: data.seconds, at: data.at };
  } catch {
    return { pending: false };
  }
}

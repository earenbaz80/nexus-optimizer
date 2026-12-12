/**
 * Boot-time readings from the Windows event log.
 *
 * Windows writes event 100 to `Microsoft-Windows-Diagnostics-Performance/
 * Operational` after each start and stores the time the start took in the
 * `BootTime` field, in milliseconds. This module reads that field only: it
 * never estimates a duration. When the log cannot be read (it usually needs
 * administrator rights) the answer says so and carries the reason the OS
 * printed.
 *
 * Plain ESM + JSDoc so the parsers can be unit tested without Windows.
 */
import os from 'os';
import { runPowerShellScript } from './systemClean.js';
import { errorDetail } from './errorDetail.js';
import { isPermissionError } from './privileges.js';

const LOG_NAME = 'Microsoft-Windows-Diagnostics-Performance/Operational';
const EVENT_ID = 100;
const MAX_LIMIT = 50;

/**
 * Reads the `BootTime` field, in milliseconds.
 * @param {unknown} value
 * @returns {number | null}
 */
export function parseBootTimeLine(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  // The field is a plain integer on every Windows language.
  if (!/^\d+$/.test(text)) return null;
  const ms = Number(text);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/**
 * Turns the event XML into samples. `ToXml()` is used instead of the rendered
 * message because the message text is localized and the XML field is not.
 * @param {unknown} xmlText
 * @returns {Array<{ startedAt: string, durationMs: number }>}
 */
export function parseBootEventsXml(xmlText) {
  if (typeof xmlText !== 'string' || !xmlText.trim()) return [];
  /** @type {Array<{ startedAt: string, durationMs: number }>} */
  const samples = [];
  const blocks = xmlText.split(/<Event[\s>]/).slice(1);

  for (const block of blocks) {
    const time = block.match(/SystemTime=['"]([^'"]+)['"]/);
    const boot = block.match(/Name=["']BootTime["'][^>]*>([^<]+)</);
    const durationMs = parseBootTimeLine(boot ? boot[1] : null);
    if (durationMs === null) continue;

    const raw = time ? time[1] : '';
    const parsed = raw ? new Date(raw) : null;
    const startedAt = parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : raw;
    samples.push({ startedAt, durationMs });
  }

  // Newest first, so the first sample is the last start.
  samples.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return samples;
}

/**
 * Last start time the OS can report, used when the log has no samples.
 * @returns {string}
 */
function lastBootFromUptime() {
  return new Date(Date.now() - os.uptime() * 1000).toISOString();
}

/**
 * Reads the last starts from the event log.
 * @param {{ limit?: number }} [options]
 * @returns {Promise<{
 *   success: boolean,
 *   samples: Array<{ startedAt: string, durationMs: number }>,
 *   lastBootAt: string,
 *   needsAdmin?: boolean,
 *   errorKey?: string,
 *   error?: string
 * }>}
 */
export async function readBootEvents({ limit = 10 } = {}) {
  const count = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), MAX_LIMIT) : 10;
  const lastBootAt = lastBootFromUptime();

  if (process.platform !== 'win32') {
    return { success: false, samples: [], lastBootAt, errorKey: 'hostWindowsOnly' };
  }

  // Static script: only the validated count is written into it. An empty log
  // throws a "no matching events" error, which is no failure: nothing ran yet.
  const script = [
    `$ErrorActionPreference = 'Stop'`,
    `$events = @()`,
    `try {`,
    `  $events = Get-WinEvent -FilterHashtable @{LogName='${LOG_NAME}'; Id=${EVENT_ID}} -MaxEvents ${count}`,
    `} catch {`,
    `  if (-not $_.FullyQualifiedErrorId.Contains('NoMatchingEventsFound')) { throw }`,
    `}`,
    `foreach ($event in $events) { $event.ToXml() }`
  ].join('\n');

  try {
    const xml = await runPowerShellScript(script);
    return { success: true, samples: parseBootEventsXml(xml), lastBootAt };
  } catch (err) {
    const detail = errorDetail(err);
    const needsAdmin = isPermissionError(err);
    // `stderr` can carry PowerShell's CLIXML envelope, which is not a reason.
    const plain = typeof detail === 'string' && !detail.startsWith('#< CLIXML') ? detail : '';
    return {
      success: false,
      samples: [],
      lastBootAt,
      needsAdmin,
      errorKey: needsAdmin ? 'advBootNeedsAdmin' : typeof detail === 'object' ? detail.key : 'advBootError',
      error: plain
    };
  }
}

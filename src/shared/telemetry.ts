/**
 * How the live monitor's series is built.
 *
 * The dashboard used to start with a fabricated series (CPU 10, RAM 30, disk 5)
 * and a fixed RAM percentage, so the chart drew a flat line that no probe had
 * measured. And the polling loop was skipped entirely inside Electron, leaving
 * those invented numbers on screen for the whole session.
 *
 * These rules live here, out of React, so they can be tested: the series starts
 * empty, only measured points extend it, and the window pauses while the app is
 * not visible.
 */
import type { TelemetryPoint } from '../types/system';

/** How often the monitor re-reads the host. */
export const TELEMETRY_POLL_MS = 5000;

/** Points kept in the live series (the chart's window). */
export const TELEMETRY_MAX_POINTS = 30;

/** Points kept per metric in the sparkline history. */
export const TELEMETRY_HISTORY_POINTS = 10;

/** Seconds between two points, derived from the poll interval itself. */
const STEP_SECONDS = TELEMETRY_POLL_MS / 1000;

/**
 * Whether the monitor may read the host right now.
 *
 * Only an explicitly hidden document pauses the polling: a test environment or
 * a browser that does not report visibility keeps sampling instead of freezing
 * the monitor. This also covers Electron, where minimizing the window hides the
 * page.
 */
export function isTelemetryVisible(visibilityState?: string | null): boolean {
  return visibilityState !== 'hidden';
}

/**
 * Appends one measured point to the series and drops the oldest ones past the
 * window. Labels and offsets are recomputed from the poll interval, so they
 * describe the samples that really exist.
 */
export function appendTelemetryPoint(
  series: TelemetryPoint[],
  point: Omit<TelemetryPoint, 'timeOffset' | 'label'>,
  maxPoints = TELEMETRY_MAX_POINTS
): TelemetryPoint[] {
  const next = [...series, { ...point, timeOffset: 0, label: 'Ahora' }];
  const trimmed = next.length > maxPoints ? next.slice(next.length - maxPoints) : next;

  return trimmed.map((item, index) => {
    const secondsAgo = (trimmed.length - 1 - index) * STEP_SECONDS;
    return {
      ...item,
      // `-0` is not `0`: keep the newest point at a plain zero offset.
      timeOffset: secondsAgo === 0 ? 0 : -secondsAgo,
      label: secondsAgo === 0 ? 'Ahora' : `-${secondsAgo}s`
    };
  });
}

/** Appends one measured value to a bounded history, dropping the oldest. */
export function appendHistoryValue<T>(
  values: T[],
  value: T,
  maxPoints = TELEMETRY_HISTORY_POINTS
): T[] {
  const next = [...values, value];
  return next.length > maxPoints ? next.slice(next.length - maxPoints) : next;
}

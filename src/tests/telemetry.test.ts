import { describe, it, expect } from 'vitest';
import {
  TELEMETRY_HISTORY_POINTS,
  TELEMETRY_MAX_POINTS,
  TELEMETRY_POLL_MS,
  appendHistoryValue,
  appendTelemetryPoint,
  isTelemetryVisible
} from '../shared/telemetry';
import type { TelemetryPoint } from '../types/system';

/**
 * The monitor used to draw a fabricated series and stopped refreshing inside
 * Electron. These tests pin the replacement: nothing before the first real
 * measurement, spacing taken from the poll interval, a bounded window, and a
 * pause while the window is hidden.
 */

const sample = (cpu: number, ram: number) => ({
  cpu,
  ram,
  disk: 1,
  net: 20 as number | null
});

const seriesOf = (count: number): TelemetryPoint[] =>
  Array.from({ length: count }).reduce<TelemetryPoint[]>(
    (series, _, index) => appendTelemetryPoint(series, sample(index, index + 1)),
    []
  );

describe('appendTelemetryPoint', () => {
  it('starts empty and only grows with a real measurement', () => {
    expect(seriesOf(0)).toEqual([]);

    const series = appendTelemetryPoint([], sample(7, 43));

    expect(series).toHaveLength(1);
    expect(series[0]).toMatchObject({ cpu: 7, ram: 43, timeOffset: 0, label: 'Ahora' });
  });

  it('labels the window with the real poll interval, not a guessed one', () => {
    const series = seriesOf(3);

    expect(series.map((point) => point.label)).toEqual(['-10s', '-5s', 'Ahora']);
    expect(series.map((point) => point.timeOffset)).toEqual([-10, -5, 0]);
    expect(TELEMETRY_POLL_MS).toBe(5000);
  });

  it('drops the oldest points past the window and keeps the newest ones', () => {
    const series = seriesOf(TELEMETRY_MAX_POINTS + 1);

    expect(series).toHaveLength(TELEMETRY_MAX_POINTS);
    expect(series[series.length - 1]).toMatchObject({ cpu: TELEMETRY_MAX_POINTS, label: 'Ahora' });
    expect(series[0].timeOffset).toBe(-(TELEMETRY_MAX_POINTS - 1) * (TELEMETRY_POLL_MS / 1000));
  });

  it('keeps a failed ping as no measurement instead of zero milliseconds', () => {
    const series = appendTelemetryPoint([], { ...sample(5, 30), net: null });

    expect(series[0].net).toBeNull();
  });
});

describe('appendHistoryValue', () => {
  it('starts empty and keeps the latest value', () => {
    expect(appendHistoryValue([], 12)).toEqual([12]);
    expect(appendHistoryValue([12], 18)).toEqual([12, 18]);
  });

  it('caps the history, discarding the oldest entries', () => {
    const history = Array.from({ length: TELEMETRY_HISTORY_POINTS }, (_, index) => index);

    const next = appendHistoryValue(history, 99);

    expect(next).toHaveLength(TELEMETRY_HISTORY_POINTS);
    expect(next[0]).toBe(1);
    expect(next[next.length - 1]).toBe(99);
  });
});

describe('isTelemetryVisible', () => {
  it('pauses while the window is hidden', () => {
    expect(isTelemetryVisible('hidden')).toBe(false);
  });

  it('samples while the window is visible', () => {
    expect(isTelemetryVisible('visible')).toBe(true);
  });

  it('keeps sampling when the environment does not report visibility', () => {
    expect(isTelemetryVisible(undefined)).toBe(true);
    expect(isTelemetryVisible(null)).toBe(true);
  });
});

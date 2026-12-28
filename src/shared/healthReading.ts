import { Measurement, NO_READING, measured } from './measurement';

/**
 * Provenance rule for the health score, shared by the ASCII report and the
 * `sysinfo` command.
 *
 * The score is computed from the host registry/startup lists and the live
 * metrics the host reported, so it is only a measurement when the host answered
 * and at least one item was read. Without host readings it is the context
 * default, and with empty host lists it is 100 deducted from nothing: neither
 * is a reading, so neither may be shown.
 *
 * The reading carries `sampleCount` so every surface can show how much the
 * score was based on instead of presenting it as a full audit.
 */

export interface HealthScoreInput {
  unfixedRegistry: number;
  enabledStartup: number;
  /** Average CPU load of the latest samples; null when the host did not report it. */
  cpuSustainedPercent?: number | null;
  ramPercentage?: number | null;
  diskBusyPercent?: number | null;
  cpuTemp?: number | null;
}

/**
 * Computes the health score from real state only: unfixed registry items,
 * enabled startup entries, and the host metrics that answered. A metric that
 * was not measured adds no penalty; nothing is filled with a constant.
 */
export function computeHealthScore(input: HealthScoreInput): number {
  const numberOrNull = (value: number | null | undefined): number | null =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;

  let score = 100;
  score -= Math.max(0, input.unfixedRegistry) * 2;
  score -= Math.max(0, input.enabledStartup) * 1;

  const cpu = numberOrNull(input.cpuSustainedPercent);
  if (cpu !== null && cpu > 85) score -= 10;
  const ram = numberOrNull(input.ramPercentage);
  if (ram !== null && ram > 90) score -= 10;
  const disk = numberOrNull(input.diskBusyPercent);
  if (disk !== null && disk > 90) score -= 5;
  const temp = numberOrNull(input.cpuTemp);
  if (temp !== null && temp > 80) score -= 5;

  return Math.max(0, Math.min(100, score));
}

export interface HealthReadingInput {
  hostInfo?: unknown;
  healthScore?: number;
  healthSampleCount?: number;
}

export interface HealthReading {
  score: number;
  sampleCount: number;
}

export function readHealthScore(input: HealthReadingInput): Measurement<HealthReading> {
  if (!input.hostInfo) return NO_READING;

  const { healthScore, healthSampleCount } = input;
  if (typeof healthScore !== 'number' || !Number.isFinite(healthScore)) return NO_READING;
  if (typeof healthSampleCount !== 'number' || !(healthSampleCount > 0)) return NO_READING;

  return measured({ score: healthScore, sampleCount: healthSampleCount });
}

export interface HealthCoverageLabels {
  one: string;
  many: string;
}

/** Spanish defaults keep non-UI callers (sysinfo, ASCII report) unchanged. */
export const DEFAULT_HEALTH_COVERAGE_LABELS: HealthCoverageLabels = {
  one: '1 lectura',
  many: '{count} lecturas'
};

/** "1 lectura" / "N lecturas": the coverage a health score was computed from. */
export function formatHealthCoverage(
  sampleCount: number,
  labels: Partial<HealthCoverageLabels> = {}
): string {
  const merged = { ...DEFAULT_HEALTH_COVERAGE_LABELS, ...labels };
  return sampleCount === 1 ? merged.one : merged.many.replace('{count}', String(sampleCount));
}

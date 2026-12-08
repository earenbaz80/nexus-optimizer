import { Measurement, NO_READING, measured } from './measurement';

/**
 * Provenance rule for the health score, shared by the ASCII report and the
 * `sysinfo` command.
 *
 * The score is computed from the host registry/startup lists, so it is only a
 * measurement when the host answered and at least one item was read. Without
 * host readings it is the context default, and with empty host lists it is 100
 * deducted from nothing: neither is a reading, so neither may be shown.
 *
 * The reading carries `sampleCount` so every surface can show how much the
 * score was based on instead of presenting it as a full audit.
 */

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

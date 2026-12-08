import { describe, it, expect } from 'vitest';
import { formatHealthCoverage, readHealthScore } from '../shared/healthReading';

/**
 * The score is computed from the host registry/startup lists. These tests pin
 * the rule the ASCII report, the dashboard, the header and the `sysinfo`
 * command share: with no readings there is no measurement to print.
 */
describe('readHealthScore', () => {
  it('returns no reading when the host answered with zero samples', () => {
    expect(readHealthScore({ hostInfo: {}, healthScore: 100, healthSampleCount: 0 })).toEqual({ available: false });
    expect(
      readHealthScore({
        hostInfo: { cpuDetails: { modelName: 'AMD Ryzen 9 7950X' } },
        healthScore: 100,
        healthSampleCount: 0
      })
    ).toEqual({ available: false });
  });

  it('returns no reading when the host never answered', () => {
    expect(readHealthScore({ hostInfo: undefined, healthScore: 92, healthSampleCount: 8 })).toEqual({
      available: false
    });
  });

  it('returns no reading when the score is not a finite number', () => {
    expect(readHealthScore({ hostInfo: {}, healthScore: Number.NaN, healthSampleCount: 8 })).toEqual({
      available: false
    });
    expect(readHealthScore({ hostInfo: {}, healthScore: Number.POSITIVE_INFINITY, healthSampleCount: 8 })).toEqual({
      available: false
    });
  });

  it('returns the score together with its coverage once it came from real readings', () => {
    expect(
      readHealthScore({
        hostInfo: { cpuDetails: { modelName: 'AMD Ryzen 9 7950X' } },
        healthScore: 92,
        healthSampleCount: 8
      })
    ).toEqual({ available: true, value: { score: 92, sampleCount: 8 } });
  });
});

describe('formatHealthCoverage', () => {
  it('states how many readings the score used', () => {
    expect(formatHealthCoverage(1)).toBe('1 lectura');
    expect(formatHealthCoverage(8)).toBe('8 lecturas');
  });
});

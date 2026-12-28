import { describe, it, expect } from 'vitest';
import { computeHealthScore, formatHealthCoverage, readHealthScore } from '../shared/healthReading';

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

describe('computeHealthScore', () => {
  it('deducts only for real registry, startup and measured load', () => {
    expect(
      computeHealthScore({
        unfixedRegistry: 3,
        enabledStartup: 2,
        cpuSustainedPercent: null,
        ramPercentage: null,
        diskBusyPercent: null,
        cpuTemp: null
      })
    ).toBe(92);

    expect(
      computeHealthScore({
        unfixedRegistry: 0,
        enabledStartup: 0,
        cpuSustainedPercent: 95,
        ramPercentage: 95,
        diskBusyPercent: 95,
        cpuTemp: 85
      })
    ).toBe(70);
  });

  it('does not penalize metrics below the thresholds or unmeasured values', () => {
    expect(
      computeHealthScore({
        unfixedRegistry: 0,
        enabledStartup: 0,
        cpuSustainedPercent: 85,
        ramPercentage: 90,
        diskBusyPercent: 90,
        cpuTemp: 80
      })
    ).toBe(100);
  });
});

describe('formatHealthCoverage', () => {
  it('states how many readings the score used', () => {
    expect(formatHealthCoverage(1)).toBe('1 lectura');
    expect(formatHealthCoverage(8)).toBe('8 lecturas');
  });
});

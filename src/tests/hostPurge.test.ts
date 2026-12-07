import { describe, it, expect } from 'vitest';
import { buildHostPurgeResult, sumWorkingSetKb } from '../shared/hostPurge';

/**
 * The Electron purge measured `os.freemem()` around a GC that never runs and
 * always said success. These tests pin the replacement: only the app's own
 * working set is measured, a purge that could not be measured says so, and a
 * failed trim is a failure.
 */

describe('sumWorkingSetKb', () => {
  it('adds the working set of every process the app reports', () => {
    const metrics = [
      { pid: 1, memory: { workingSetSize: 120_000 } },
      { pid: 2, memory: { workingSetSize: 80_000 } }
    ];

    expect(sumWorkingSetKb(metrics)).toBe(200_000);
  });

  it('skips metrics without a usable reading instead of counting them as zero', () => {
    const metrics = [
      { pid: 1, memory: { workingSetSize: 1000 } },
      { pid: 2, memory: null },
      { pid: 3, memory: { workingSetSize: Number.NaN } },
      { pid: 4 }
    ];

    expect(sumWorkingSetKb(metrics)).toBe(1000);
    expect(sumWorkingSetKb([])).toBe(0);
  });
});

describe('buildHostPurgeResult', () => {
  it('reports the measured drop of the app working set', () => {
    const result = buildHostPurgeResult({
      platform: 'win32',
      trim: { ok: true },
      beforeKb: 921_600, // 900 MB
      afterKb: 634_880 // 620 MB
    });

    expect(result.success).toBe(true);
    expect(result.measured).toBe(true);
    expect(result.scope).toBe('app');
    expect(result.freedMb).toBe(280);
    expect(result.message).toContain('900 MB -> 620 MB');
    expect(result.message).toContain('280 MB');
  });

  it('never turns a working set that grew into freed megabytes', () => {
    const result = buildHostPurgeResult({
      platform: 'win32',
      trim: { ok: true },
      beforeKb: 600_000,
      afterKb: 700_000
    });

    expect(result.success).toBe(true);
    expect(result.measured).toBe(true);
    expect(result.freedMb).toBe(0);
    expect(result.message).toContain('sin cambios medibles');
  });

  it('is a failure when the trim did not run', () => {
    const result = buildHostPurgeResult({
      platform: 'win32',
      trim: { ok: false, message: 'powershell.exe no está disponible' },
      beforeKb: 900_000,
      afterKb: 900_000
    });

    expect(result.success).toBe(false);
    expect(result.measured).toBe(false);
    expect(result.freedMb).toBe(0);
    expect(result.message).toContain('powershell.exe no está disponible');
  });

  it('says it was not measured when the readings are missing', () => {
    const result = buildHostPurgeResult({
      platform: 'win32',
      trim: { ok: true },
      beforeKb: null,
      afterKb: 900_000
    });

    expect(result.success).toBe(true);
    expect(result.measured).toBe(false);
    expect(result.freedMb).toBe(0);
    expect(result.message).toContain('no se pudo medir');
  });

  it('refuses to claim a purge on a platform where it cannot run', () => {
    const result = buildHostPurgeResult({
      platform: 'linux',
      trim: { ok: true },
      beforeKb: 900_000,
      afterKb: 500_000
    });

    expect(result.success).toBe(false);
    expect(result.measured).toBe(false);
    expect(result.freedMb).toBe(0);
    expect(result.message).toContain('linux');
  });
});

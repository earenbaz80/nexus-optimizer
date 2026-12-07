import { describe, it, expect } from 'vitest';
import { summarizeRamPurge } from '../shared/ramPurge';

/**
 * The purge button used to subtract the megabytes it claimed to free from the
 * RAM reading and always said success. These tests pin the honest rules: the
 * megabytes are only what each purge reported, the RAM after is only the host
 * re-read, and a purge the host did not confirm is a failure.
 */

const MB = 1024;

const MB_TO_GB = (mb: number) => Number((mb / 1024).toFixed(2));

describe('summarizeRamPurge', () => {
  it('reports the host re-read instead of subtracting the freed MB', () => {
    const beforeHost = { usedMemMb: 13210, memPercentage: 20 };
    const afterHost = { usedMemMb: 13241, memPercentage: 20 };

    const summary = summarizeRamPurge({
      purge: { freedMb: 4, details: ['Heap JS: 6 MB -> 6 MB (0 MB liberados).'] },
      hostPurge: { success: true, freedMb: 120, message: 'Memoria liberada: 120 MB medidos.' },
      beforeHost,
      afterHost
    });

    expect(summary.success).toBe(true);
    expect(summary.freedMb).toBe(124);
    // 12.9 - 0.12 would have been 12.78; the host really said 12.93.
    expect(summary.afterRamUsedGb).toBe(MB_TO_GB(13241));
    expect(summary.afterRamUsedGb).not.toBe(12.78);
    expect(summary.afterRamPct).toBe(20);
    expect(summary.beforeRamUsedGb).toBe(MB_TO_GB(13210));
    expect(summary.applied).toHaveLength(2);
    expect(summary.failed).toEqual([]);
  });

  it('is a failure when the host did not confirm the purge, and claims no host MB', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 2, details: [] },
      hostPurge: { success: false, freedMb: 0, message: 'No se pudo medir memoria del host: el backend respondió 500' },
      beforeHost: { usedMemMb: 8000, memPercentage: 40 },
      afterHost: { usedMemMb: 8000, memPercentage: 40 }
    });

    expect(summary.success).toBe(false);
    expect(summary.freedMb).toBe(2);
    expect(summary.applied).toEqual(['purga de búferes JS (2 MB)']);
    expect(summary.failed[0]).toContain('backend respondió 500');
  });

  it('accepts a host purge that measured 0 MB as applied, without inventing a drop', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 0, details: [] },
      hostPurge: { success: true, freedMb: 0, message: 'No se midió memoria liberada (el SO gestiona la caché automáticamente).' },
      beforeHost: { usedMemMb: 12000, memPercentage: 50 },
      afterHost: { usedMemMb: 12000, memPercentage: 50 }
    });

    expect(summary.success).toBe(true);
    expect(summary.freedMb).toBe(0);
    expect(summary.applied).toEqual([
      'purga de búferes JS (0 MB)',
      'purga de memoria del host (0 MB)'
    ]);
  });

  it('is a failure when neither purge reported a measured result', () => {
    const summary = summarizeRamPurge({
      purge: null,
      hostPurge: null,
      beforeHost: null,
      afterHost: null
    });

    expect(summary.success).toBe(false);
    expect(summary.applied).toEqual([]);
    expect(summary.freedMb).toBe(0);
    expect(summary.failed).toHaveLength(2);
    expect(summary.afterRamUsedGb).toBeNull();
    expect(summary.beforeRamUsedGb).toBeNull();
  });

  it('keeps the purge result when the RAM re-read failed, instead of guessing', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 0, details: [] },
      hostPurge: { success: true, freedMb: 64, message: 'Memoria liberada: 64 MB medidos.' },
      beforeHost: { usedMemMb: 9000, memPercentage: 30 },
      afterHost: null
    });

    expect(summary.success).toBe(true);
    expect(summary.freedMb).toBe(64);
    expect(summary.beforeRamUsedGb).toBe(MB_TO_GB(9000));
    expect(summary.afterRamUsedGb).toBeNull();
    expect(summary.afterRamPct).toBeNull();
  });

  it('does not turn a negative heap delta into a freed amount', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: -5, details: [] },
      hostPurge: { success: true, freedMb: null, message: '' },
      beforeHost: null,
      afterHost: { usedMemMb: 10000, memPercentage: 55 }
    });

    expect(summary.freedMb).toBe(0);
    expect(summary.applied).toEqual([
      'purga de búferes JS (0 MB)',
      'purga de memoria del host (0 MB)'
    ]);
  });

  it('keeps measured failure details in the log and in the toast source', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 1, details: ['Cachés de almacenamiento web purgadas: 0 contenedores.'] },
      hostPurge: { success: false, message: 'No se pudo medir memoria del host: backend local: fetch failed' },
      beforeHost: null,
      afterHost: { usedMemMb: 12000, memPercentage: 47 }
    });

    expect(summary.details).toContain('Cachés de almacenamiento web purgadas: 0 contenedores.');
    // The failure stays in `failed`; the audit log appends it as "Fallos: ...".
    expect(summary.failed.join(' ')).toContain('fetch failed');
    expect(summary.details.join(' ')).not.toContain('fetch failed');
    expect(summary.afterRamUsedGb).toBe(MB_TO_GB(12000));
  });
});

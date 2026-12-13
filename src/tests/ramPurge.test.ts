import { describe, it, expect } from 'vitest';
import { summarizeRamPurge } from '../shared/ramPurge';
import { hostText, type HostMessage } from '../shared/hostMessages';
import { TRANSLATIONS } from '../i18n/translations';

// The summary reads the stored language when it builds its lines, and these
// expectations are written in Spanish.
localStorage.setItem('nexus_lang', 'es');

const es = (key: string) => TRANSLATIONS.es[key] ?? key;
const detailsText = (details: HostMessage[]) => details.map((detail) => hostText(detail, es)).join(' ');

/**
 * The purge button used to subtract the megabytes it claimed to free from the
 * RAM reading and always said success. These tests pin the honest rules: the
 * megabytes are only what the JS buffers/caches purge measured, the RAM after
 * is only the host re-read, and the host purge is an explanation, not an action.
 */

const MB_TO_GB = (mb: number) => Number((mb / 1024).toFixed(2));

const HOST_NOT_MEASURED_MESSAGE =
  'La purga del working set no se ejecuta ni se mide: recortar el working set no devuelve RAM al host.';

describe('summarizeRamPurge', () => {
  it('reports the host re-read instead of subtracting the freed MB', () => {
    const beforeHost = { usedMemMb: 13210, memPercentage: 20 };
    const afterHost = { usedMemMb: 13241, memPercentage: 20 };

    const summary = summarizeRamPurge({
      purge: { freedMb: 4, details: [{ text: 'Heap JS: 6 MB -> 6 MB (0 MB liberados).' }] },
      hostPurge: { success: false, measured: false, scope: null, freedMb: 0, message: HOST_NOT_MEASURED_MESSAGE },
      beforeHost,
      afterHost
    });

    expect(summary.success).toBe(true);
    expect(summary.freedMb).toBe(4);
    expect(summary.applied).toEqual(['purga de búferes JS (4 MB)']);
    expect(summary.failed).toEqual([]);
    expect(summary.afterRamUsedGb).toBe(MB_TO_GB(13241));
    expect(summary.afterRamUsedGb).not.toBe(12.78);
    expect(summary.afterRamPct).toBe(20);
    expect(summary.beforeRamUsedGb).toBe(MB_TO_GB(13210));
  });

  it('keeps the host explanation without failing the measured JS purge', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 2, details: [] },
      hostPurge: { success: false, measured: false, freedMb: 0, message: HOST_NOT_MEASURED_MESSAGE },
      beforeHost: { usedMemMb: 8000, memPercentage: 40 },
      afterHost: { usedMemMb: 8000, memPercentage: 40 }
    });

    expect(summary.success).toBe(true);
    expect(summary.freedMb).toBe(2);
    expect(summary.applied).toEqual(['purga de búferes JS (2 MB)']);
    expect(summary.failed).toEqual([]);
    expect(detailsText(summary.details)).toContain('no se ejecuta ni se mide');
  });

  it('ignores megabytes a host result still claims, measured or not', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 0, details: [] },
      hostPurge: { success: true, measured: true, scope: 'host', freedMb: 280, message: 'Working set: 900 MB -> 620 MB.' },
      beforeHost: null,
      afterHost: null
    });

    expect(summary.freedMb).toBe(0);
    expect(summary.applied).toEqual(['purga de búferes JS (0 MB)']);
    expect(summary.applied.join(' ')).not.toContain('host');
    expect(detailsText(summary.details)).toContain('900 MB -> 620 MB');
  });

  it('surfaces the channel warnings when the IPC did not answer', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 1, details: [] },
      hostPurge: {
        success: false,
        measured: false,
        freedMb: 0,
        message: HOST_NOT_MEASURED_MESSAGE,
        transport: 'http',
        warnings: ["IPC de Electron: Error invoking remote method 'system:purge-ram': fallo inyectado"]
      },
      beforeHost: null,
      afterHost: null
    });

    const detail = detailsText(summary.details);
    expect(summary.success).toBe(true);
    expect(summary.freedMb).toBe(1);
    expect(detail).toContain('no se ejecuta ni se mide');
    expect(detail).toContain('fallo inyectado');
    expect(summary.failed).toEqual([]);
  });

  it('is a failure when the JS purge did not report a measurement', () => {
    const summary = summarizeRamPurge({
      purge: null,
      hostPurge: { success: false, measured: false, freedMb: 0, message: HOST_NOT_MEASURED_MESSAGE },
      beforeHost: null,
      afterHost: null
    });

    expect(summary.success).toBe(false);
    expect(summary.applied).toEqual([]);
    expect(summary.freedMb).toBe(0);
    expect(summary.failed).toHaveLength(1);
    expect(summary.failed[0]).toContain('búferes JS');
  });

  it('keeps the purge result when the RAM re-read failed, instead of guessing', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 0, details: [] },
      hostPurge: { success: false, measured: false, freedMb: 0, message: HOST_NOT_MEASURED_MESSAGE },
      beforeHost: { usedMemMb: 9000, memPercentage: 30 },
      afterHost: null
    });

    expect(summary.success).toBe(true);
    expect(summary.freedMb).toBe(0);
    expect(summary.beforeRamUsedGb).toBe(MB_TO_GB(9000));
    expect(summary.afterRamUsedGb).toBeNull();
    expect(summary.afterRamPct).toBeNull();
  });

  it('does not turn a negative heap delta into a freed amount', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: -5, details: [] },
      hostPurge: { success: false, measured: false, freedMb: 0, message: HOST_NOT_MEASURED_MESSAGE },
      beforeHost: null,
      afterHost: { usedMemMb: 10000, memPercentage: 55 }
    });

    expect(summary.freedMb).toBe(0);
    expect(summary.applied).toEqual(['purga de búferes JS (0 MB)']);
  });

  it('keeps the JS purge details in the log and in the toast source', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 1, details: [{ text: 'Cachés de almacenamiento web purgadas: 0 contenedores.' }] },
      hostPurge: { success: false, measured: false, freedMb: 0, message: HOST_NOT_MEASURED_MESSAGE },
      beforeHost: null,
      afterHost: { usedMemMb: 12000, memPercentage: 47 }
    });

    expect(detailsText(summary.details)).toContain('Cachés de almacenamiento web purgadas: 0 contenedores.');
    expect(detailsText(summary.details)).toContain('no se ejecuta ni se mide');
    expect(summary.afterRamUsedGb).toBe(MB_TO_GB(12000));
  });
});

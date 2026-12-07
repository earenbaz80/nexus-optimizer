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
      hostPurge: { success: true, measured: true, scope: 'host', freedMb: 120, message: 'Memoria liberada: 120 MB medidos.' },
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
      hostPurge: { success: true, measured: true, scope: 'host', freedMb: 0, message: 'No se midió memoria liberada (el SO gestiona la caché automáticamente).' },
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
      hostPurge: { success: true, measured: true, scope: 'host', freedMb: 64, message: 'Memoria liberada: 64 MB medidos.' },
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
      hostPurge: { success: true, measured: true, scope: 'host', freedMb: 0, message: '' },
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

  it('records the HTTP transport and the IPC failure when the backend retried', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 1, details: [] },
      hostPurge: {
        success: true,
        measured: true,
        scope: 'host',
        freedMb: 2.1,
        message: 'Memoria liberada: 2.1 MB medidos.',
        transport: 'http',
        warnings: [
          "IPC de Electron: Error invoking remote method 'system:purge-ram': Error: fallo inyectado en el proceso main"
        ]
      },
      beforeHost: { usedMemMb: 13804, memPercentage: 21 },
      afterHost: { usedMemMb: 13804, memPercentage: 21 }
    });

    expect(summary.success).toBe(true);
    expect(summary.hostTransport).toBe('http');
    const detail = summary.details.join(' ');
    expect(detail).toContain('vía backend HTTP local');
    expect(detail).toContain('el IPC de Electron falló');
    // The reason the IPC failed is kept, not just the fact that it failed.
    expect(detail).toContain('fallo inyectado en el proceso main');
    // It is a retry, not a failure: no failure text and no invented MB.
    expect(summary.failed).toEqual([]);
    expect(summary.freedMb).toBe(3.1);
  });

  it('says IPC when that channel answered, and names no transport when none reported it', () => {
    const viaIpc = summarizeRamPurge({
      purge: { freedMb: 0, details: [] },
      hostPurge: { success: true, measured: true, scope: 'host', freedMb: 64, message: 'Memoria liberada: 64 MB medidos.', transport: 'ipc', warnings: [] },
      beforeHost: null,
      afterHost: null
    });

    expect(viaIpc.hostTransport).toBe('ipc');
    expect(viaIpc.details.join(' ')).toContain('vía IPC de Electron');
    expect(viaIpc.details.join(' ')).not.toContain('backend HTTP');

    const unknown = summarizeRamPurge({
      purge: { freedMb: 0 },
      hostPurge: { success: true, measured: true, scope: 'host', freedMb: 0, message: '' },
      beforeHost: null,
      afterHost: null
    });

    expect(unknown.hostTransport).toBeNull();
    // Without a reported transport the log must not claim one.
    expect(unknown.details.join(' ')).not.toContain('vía');
  });

  it('does not count a purge that ran without measuring anything', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 3, details: [] },
      hostPurge: {
        success: true,
        measured: false,
        scope: 'app',
        freedMb: 0,
        message: 'La purga se ejecutó, pero no se pudo medir el working set de la app.'
      },
      beforeHost: null,
      afterHost: null
    });

    expect(summary.success).toBe(false);
    expect(summary.freedMb).toBe(3);
    expect(summary.applied).toEqual(['purga de búferes JS (3 MB)']);
    expect(summary.failed[0]).toContain('no se pudo medir');
  });

  it('names the app when what was measured is the app working set', () => {
    const summary = summarizeRamPurge({
      purge: { freedMb: 0, details: [] },
      hostPurge: {
        success: true,
        measured: true,
        scope: 'app',
        freedMb: 280,
        message: 'Working set de la app: 900 MB -> 620 MB (280 MB liberados).'
      },
      beforeHost: null,
      afterHost: null
    });

    expect(summary.applied).toContain('purga de memoria de la app (280 MB)');
    expect(summary.applied.join(' ')).not.toContain('memoria del host');
    expect(summary.freedMb).toBe(280);
    expect(summary.details.join(' ')).toContain('900 MB -> 620 MB');
  });

  it('treats measured without a number as not measured', () => {
    const summary = summarizeRamPurge({
      purge: null,
      hostPurge: { success: true, measured: true, scope: 'host', freedMb: undefined },
      beforeHost: null,
      afterHost: null
    });

    expect(summary.applied).toEqual([]);
    expect(summary.failed).toContain('La purga de memoria no reportó una medición.');
  });
});

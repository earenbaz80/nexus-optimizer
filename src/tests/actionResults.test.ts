import { describe, it, expect, afterEach } from 'vitest';
import {
  coerceActionResult,
  partitionByResult,
  executeRealKillProcess,
  executeRealFlushDns,
  executeRealOptimizeTcp,
  executeRealHardwareDriverScan
} from '../utils/realSystemEngine';
import { TRANSLATIONS } from '../i18n/translations';

// The app starts in English now; these cases check the Spanish texts.
localStorage.setItem('nexus_lang', 'es');

type MutableWindow = Window & { electronAPI?: unknown };

afterEach(() => {
  delete (window as MutableWindow).electronAPI;
});

describe('coerceActionResult', () => {
  it('never upgrades an unknown shape to success', () => {
    expect(coerceActionResult(undefined, 'ok', 'fail').success).toBe(false);
    expect(coerceActionResult(null, 'ok', 'fail').success).toBe(false);
    expect(coerceActionResult({ message: 'sin campo success' }, 'ok', 'fail').success).toBe(false);
    expect(coerceActionResult('true', 'ok', 'fail').success).toBe(false);
  });

  it('keeps the real message and only falls back when it is empty', () => {
    expect(coerceActionResult({ success: false, message: 'boom' }, 'ok', 'fail')).toEqual({
      success: false,
      message: 'boom'
    });
    expect(coerceActionResult({ success: false }, 'ok', 'fail')).toEqual({
      success: false,
      message: 'fail'
    });
    expect(coerceActionResult({ success: true }, 'ok', 'fail')).toEqual({
      success: true,
      message: 'ok'
    });
  });

  it('keeps a missing re-read apart from a failure', () => {
    // The command ran and only the confirmation is missing: the caller must be
    // able to tell this from a failed action.
    expect(coerceActionResult({ success: true, verified: false, message: 'sin confirmar' }, 'ok', 'fail')).toEqual({
      success: true,
      verified: false,
      message: 'sin confirmar'
    });
    expect(coerceActionResult({ success: true, message: 'ok' }, 'ok', 'fail')).toEqual({
      success: true,
      message: 'ok'
    });
  });
});

describe('partitionByResult', () => {
  it('only promotes the items whose result succeeded', () => {
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const { succeeded, failed } = partitionByResult(items, [
      { success: true, message: 'ok' },
      { success: false, message: 'acceso denegado' },
      { success: true, message: 'ok' }
    ]);

    expect(succeeded.map((i) => i.id)).toEqual(['a', 'c']);
    expect(failed).toHaveLength(1);
    expect(failed[0].item.id).toBe('b');
    expect(failed[0].message).toBe('acceso denegado');
  });

  it('treats a missing result as a failure, never as done', () => {
    const { succeeded, failed } = partitionByResult([{ id: 'a' }, { id: 'b' }], [
      { success: true, message: 'ok' }
    ]);

    expect(succeeded.map((i) => i.id)).toEqual(['a']);
    expect(failed[0].item.id).toBe('b');
    expect(failed[0].message).toBe('Sin resultado del sistema.');
  });

  it('reports everything as failed when nothing succeeded', () => {
    const items = [{ id: 'a' }, { id: 'b' }];
    const { succeeded, failed } = partitionByResult(items, [
      { success: false, message: 'x' },
      { success: false, message: 'y' }
    ]);

    expect(succeeded).toHaveLength(0);
    expect(failed.map((f) => f.item.id)).toEqual(['a', 'b']);
  });
});

describe('kill process', () => {
  it('reports a failure when the IPC returns false', async () => {
    (window as MutableWindow).electronAPI = { killProcess: async () => false };
    const res = await executeRealKillProcess(9999);
    expect(res.success).toBe(false);
    expect(res.message).toMatch(/No se pudo terminar/);
  });

  it('propagates a success payload unchanged', async () => {
    (window as MutableWindow).electronAPI = {
      killProcess: async () => ({ success: true, message: 'Proceso terminado.' })
    };
    await expect(executeRealKillProcess(1234)).resolves.toEqual({
      success: true,
      message: 'Proceso terminado.'
    });
  });

  it('reports a failure when the IPC throws', async () => {
    (window as MutableWindow).electronAPI = {
      killProcess: async () => {
        throw new Error('access denied');
      }
    };
    const res = await executeRealKillProcess(1234);
    expect(res.success).toBe(false);
    expect(res.message).toContain('access denied');
  });
});

describe('dns / tcp / driver scan', () => {
  it('reports a DNS flush failure instead of a fake success', async () => {
    (window as MutableWindow).electronAPI = {
      flushDns: async () => ({ success: false, message: 'No se pudo purgar la caché DNS del sistema.' })
    };
    const res = await executeRealFlushDns();
    expect(res.success).toBe(false);
    expect(res.message).toMatch(/No se pudo purgar/);
  });

  it('accepts the legacy boolean true as a success', async () => {
    (window as MutableWindow).electronAPI = { tuneTcp: async () => true };
    await expect(executeRealOptimizeTcp()).resolves.toEqual({
      success: true,
      message: TRANSLATIONS.es.hostTcpDone
    });
  });

  it('reports a driver scan failure', async () => {
    (window as MutableWindow).electronAPI = {
      scanDriversNative: async () => ({ success: false, message: 'El escaneo PnP solo está disponible en Windows.' })
    };
    const res = await executeRealHardwareDriverScan();
    expect(res).toEqual({
      success: false,
      message: 'El escaneo PnP solo está disponible en Windows.'
    });
  });
});

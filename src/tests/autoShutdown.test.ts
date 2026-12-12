import { describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  buildShutdownArgs,
  isValidSeconds,
  readScheduledShutdown,
  scheduleShutdown
} from '../../src/shared/autoShutdown.js';

describe('readScheduledShutdown', () => {
  it('no informa pendiente un temporizador cuya hora ya pasó', () => {
    const file = path.join(os.tmpdir(), `nexus-shutdown-past-${Date.now()}.json`);
    fs.writeFileSync(
      file,
      JSON.stringify({ action: 'shutdown', seconds: 60, at: new Date(Date.now() - 60000).toISOString() })
    );
    try {
      expect(readScheduledShutdown(file)).toEqual({ pending: false });
    } finally {
      fs.rmSync(file, { force: true });
    }
  });
});

describe('buildShutdownArgs', () => {
  it('arma el apagado con el retardo pedido', () => {
    expect(buildShutdownArgs('shutdown', 120)).toEqual(['/s', '/t', '120']);
  });

  it('arma el reinicio con el retardo pedido', () => {
    expect(buildShutdownArgs('restart', 30)).toEqual(['/r', '/t', '30']);
  });

  it('rechaza suspender, que no acepta temporizador', () => {
    expect(() => buildShutdownArgs('sleep', 120)).toThrow('advSleepNoTimer');
  });

  it('rechaza una acción desconocida y un retardo fuera de rango', () => {
    expect(() => buildShutdownArgs('hibernate', 120)).toThrow('advUnknownAction');
    expect(() => buildShutdownArgs('shutdown', 5)).toThrow('advInvalidSeconds');
    expect(() => buildShutdownArgs('shutdown', 86401)).toThrow('advInvalidSeconds');
  });
});

describe('isValidSeconds', () => {
  it('acepta enteros entre 30 y 86400', () => {
    expect(isValidSeconds(30)).toBe(true);
    expect(isValidSeconds(86400)).toBe(true);
  });

  it('rechaza decimales, texto y valores fuera de rango', () => {
    expect(isValidSeconds(30.5)).toBe(false);
    expect(isValidSeconds('120')).toBe(false);
    expect(isValidSeconds(29)).toBe(false);
    expect(isValidSeconds(null)).toBe(false);
  });
});

describe('readScheduledShutdown', () => {
  it('no hay pendiente cuando el archivo no existe', () => {
    const missing = path.join(os.tmpdir(), `nexus-shutdown-test-${Date.now()}.json`);
    expect(readScheduledShutdown(missing)).toEqual({ pending: false });
  });
});

describe('scheduleShutdown', () => {
  it('rechaza sin tocar el sistema una acción o un retardo inválidos', async () => {
    await expect(scheduleShutdown('sleep', 120)).resolves.toEqual({
      success: false,
      errorKey: 'advSleepNoTimer'
    });
    await expect(scheduleShutdown('shutdown', 1)).resolves.toEqual({
      success: false,
      errorKey: 'advInvalidSeconds'
    });
  });
});

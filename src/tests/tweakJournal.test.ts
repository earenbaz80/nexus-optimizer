// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  defaultTweakStateFile,
  emptyTweakState,
  loadTweakState,
  saveTweakState
} from '../shared/tweakJournal.js';

/**
 * The journal is what keeps undo working after the app closes. These tests use
 * explicit paths in the temp folder: the real user file is never touched.
 */

const created: string[] = [];

function tempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-journal-'));
  created.push(dir);
  return path.join(dir, 'tweak-state.json');
}

afterEach(() => {
  for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('journal del estado de tweaks', () => {
  it('guarda y recupera valores previos, servicios y aplicados', () => {
    const file = tempFile();
    const state = emptyTweakState();
    state.registry['telemetry-disable\u0000HKLM:\\X\u0000AllowTelemetry'] = { kind: 'DWord', value: '1' };
    state.registry['telemetry-disable\u0000HKLM:\\Y\u0000Missing'] = { absent: true };
    state.services['telemetry-disable\u0000diagtrack'] = 'Automatic';
    state.applied.push('telemetry-disable');

    saveTweakState(file, state);
    const loaded = loadTweakState(file);

    expect(loaded.registry).toEqual(state.registry);
    expect(loaded.services).toEqual(state.services);
    expect(loaded.applied).toEqual(['telemetry-disable']);
  });

  it('trata un archivo roto o ausente como journal vacío', () => {
    const file = tempFile();
    fs.writeFileSync(file, '{ no es json', 'utf8');

    expect(loadTweakState(file)).toEqual(emptyTweakState());
    expect(loadTweakState(path.join(path.dirname(file), 'nope.json'))).toEqual(emptyTweakState());
    expect(loadTweakState(null)).toEqual(emptyTweakState());
  });

  it('descarta entradas con forma inválida y no rompe el resto', () => {
    const file = tempFile();
    fs.writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        registry: {
          good: { kind: 'String', value: 'x' },
          failedRead: null,
          empty: { absent: true },
          bad: { kind: 5 }
        },
        services: { good: 'Manual', bad: 7 },
        applied: ['ok', 42, '']
      }),
      'utf8'
    );

    const loaded = loadTweakState(file);

    expect(Object.keys(loaded.registry).sort()).toEqual(['empty', 'failedRead', 'good']);
    expect(loaded.services).toEqual({ good: 'Manual' });
    expect(loaded.applied).toEqual(['ok']);
  });

  it('sin archivo configurado no escribe nada', () => {
    expect(defaultTweakStateFile({ VITEST: 'true' })).toBeNull();
    expect(() => saveTweakState(null, emptyTweakState())).not.toThrow();
  });

  it('usa APPDATA en Windows y la carpeta de configuración en Linux', () => {
    expect(defaultTweakStateFile({ APPDATA: 'C:\\Users\\me\\AppData\\Roaming' })).toBe(
      path.join('C:\\Users\\me\\AppData\\Roaming', 'nexus-optimizer', 'tweak-state.json')
    );
    expect(defaultTweakStateFile({ XDG_CONFIG_HOME: '/home/me/.config' })).toBe(
      path.join('/home/me/.config', 'nexus-optimizer', 'tweak-state.json')
    );
  });
});

import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  deleteLeftovers,
  isInsideLeftoverRoots,
  leftoverRoots,
  normalizeName,
  scanLeftovers
} from '../shared/leftovers.js';

const OUTSIDE_FOLDER = (() => {
  const preferred = 'G:/Temp';
  const candidate = fs.existsSync(preferred) ? preferred : os.tmpdir();
  return isInsideLeftoverRoots(candidate) ? os.homedir() : candidate;
})();

const outsideDir = fs.mkdtempSync(path.join(OUTSIDE_FOLDER, 'nexus-leftover-test-'));

afterAll(() => {
  fs.rmSync(outsideDir, { recursive: true, force: true });
});

describe('normalizeName', () => {
  it('quita versión, arquitectura y palabras de relleno', () => {
    expect(normalizeName('IObit Uninstaller Pro 14.0 (64-bit)')).toBe('iobit uninstaller');
  });

  it('deja solo letras, números, espacios y guiones', () => {
    const value = normalizeName('  Ashampoo® Burning Studio [v25.0] — 32-bit  ');
    expect(value).toBe('ashampoo burning studio');
    expect(value).toMatch(/^[a-z0-9 -]+$/);
  });

  it('devuelve vacío para algo que no es texto', () => {
    expect(normalizeName(undefined)).toBe('');
    expect(normalizeName(42)).toBe('');
  });
});

describe('isInsideLeftoverRoots', () => {
  const roots = leftoverRoots();

  it('acepta una carpeta de un programa en Roaming y en Local', () => {
    expect(isInsideLeftoverRoots(path.join(roots.appData, 'IObit Uninstaller'))).toBe(true);
    expect(isInsideLeftoverRoots(path.join(roots.localAppData, 'SomeApp', 'Cache'))).toBe(true);
  });

  it('niega la raíz misma y las carpetas del sistema dentro de ella', () => {
    expect(isInsideLeftoverRoots(roots.appData)).toBe(false);
    expect(isInsideLeftoverRoots(path.join(roots.appData, 'Microsoft'))).toBe(false);
  });

  it('niega rutas de Windows, relativas o con ..', () => {
    expect(isInsideLeftoverRoots('C:\\Windows\\System32')).toBe(false);
    expect(isInsideLeftoverRoots('AppData\\Roaming\\Algo')).toBe(false);
    expect(isInsideLeftoverRoots(`${roots.appData}\\..\\..\\Windows`)).toBe(false);
  });
});

describe('deleteLeftovers', () => {
  it('rechaza una ruta fuera de los roots y no borra nada', async () => {
    const file = path.join(outsideDir, 'note.txt');
    fs.writeFileSync(file, 'uno');

    const result = await deleteLeftovers([file]);

    expect(result.deleted).toEqual([]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].error).toMatch(/fuera de las carpetas permitidas/i);
    expect(fs.existsSync(file)).toBe(true);
  });

  it('ignora valores que no son rutas', async () => {
    const result = await deleteLeftovers([42, null, {}]);
    expect(result.deleted).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.success).toBe(false);
  });
});

describe('scanLeftovers', () => {
  it('pide un término de búsqueda antes de recorrer nada', async () => {
    const result = await scanLeftovers({ name: 'a' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errorKey).toBe('advLeftoversNeedTerm');
      expect(result.error).not.toMatch(/Command failed/i);
    }
  });

  it('devuelve una lista con las tres carpetas revisadas', async () => {
    const result = await scanLeftovers({ name: 'zzzz-no-such-program' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(Array.isArray(result.items)).toBe(true);
      expect(result.roots).toHaveLength(3);
      expect(result.scannedFolders).toBeGreaterThanOrEqual(0);
    }
  });
});

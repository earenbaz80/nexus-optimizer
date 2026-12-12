import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  deleteLeftovers,
  isInsideLeftoverRoots,
  isOwnAppFolder,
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

describe('isOwnAppFolder', () => {
  it('reconoce las carpetas propias de la app', () => {
    expect(isOwnAppFolder('C:\\Users\\Admin\\AppData\\Roaming\\nexus-optimizer')).toBe(true);
    expect(isOwnAppFolder('C:\\Users\\Admin\\AppData\\Local\\nexus-optimizer-updater')).toBe(true);
    expect(isOwnAppFolder('C:\\Users\\Admin\\AppData\\Roaming\\NexusOptimizer')).toBe(true);
    expect(isOwnAppFolder('C:\\Users\\Admin\\AppData\\Roaming\\Nexus Optimizer')).toBe(true);
  });

  it('no marca una carpeta de otro programa', () => {
    expect(isOwnAppFolder('C:\\Users\\Admin\\AppData\\Roaming\\IObit')).toBe(false);
    expect(isOwnAppFolder('C:\\Users\\Admin\\AppData\\Roaming\\NexusMods')).toBe(false);
    expect(isOwnAppFolder('')).toBe(false);
    expect(isOwnAppFolder(undefined)).toBe(false);
  });
});

describe('deleteLeftovers', () => {
  it('guarda las dos carpetas cuando dos raíces tienen el mismo nombre', async () => {
    const roots = leftoverRoots();
    const token = `nexusprobe${Date.now().toString(36)}`;
    const roaming = path.join(roots.appData, token);
    const local = path.join(roots.localAppData, token);
    fs.mkdirSync(roaming, { recursive: true });
    fs.mkdirSync(local, { recursive: true });
    fs.writeFileSync(path.join(roaming, 'uno.txt'), 'roaming');
    fs.writeFileSync(path.join(local, 'dos.txt'), 'local');

    const result = await deleteLeftovers([roaming, local]);
    try {
      expect(result.deleted).toHaveLength(2);
      expect(fs.existsSync(roaming)).toBe(false);
      expect(fs.existsSync(local)).toBe(false);
      const names = fs.readdirSync(result.backupDir);
      expect(names).toHaveLength(2);
      expect(names.some((name) => name.endsWith(token))).toBe(true);
      expect(names.filter((name) => /^\d{2}-/.test(name))).toHaveLength(2);
    } finally {
      fs.rmSync(result.backupDir, { recursive: true, force: true });
    }
  });

  it('niega una carpeta de la propia app aunque esté dentro de AppData', async () => {
    const own = path.join(leftoverRoots().appData, 'nexus-optimizer');
    const result = await deleteLeftovers([own]);

    expect(result.deleted).toEqual([]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].error).toMatch(/Nexus Optimizer/i);
  });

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
    }
  });

  it('no ofrece las carpetas de la propia app aunque el nombre coincida', async () => {
    const result = await scanLeftovers({ name: 'nexus-optimizer' });
    expect(result.success).toBe(true);
    if (result.success) {
      const own = result.items.filter((item) => isOwnAppFolder(item.path));
      expect(own).toEqual([]);
    }
  });
});

import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  deleteLeftoverBackup,
  deleteLeftovers,
  isInsideLeftoverRoots,
  isOwnAppFolder,
  leftoverBackupRoot,
  leftoverRoots,
  listLeftoverBackups,
  normalizeName,
  restoreLeftoverBackup,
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
      expect(names.some((name) => name.endsWith(token))).toBe(true);
      expect(names.filter((name) => /^\d{2}-/.test(name))).toHaveLength(2);
      expect(names).toContain('manifest.json');
    } finally {
      fs.rmSync(result.backupDir, { recursive: true, force: true });
    }
  });

  it('niega una carpeta de la propia app aunque esté dentro de AppData', async () => {
    const own = path.join(leftoverRoots().appData, 'nexus-optimizer');
    const result = await deleteLeftovers([own]);

    expect(result.deleted).toEqual([]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].errorKey).toBe('advLeftoversOwnFolder');
  });

  it('rechaza una ruta fuera de los roots y no borra nada', async () => {
    const file = path.join(outsideDir, 'note.txt');
    fs.writeFileSync(file, 'uno');

    const result = await deleteLeftovers([file]);

    expect(result.deleted).toEqual([]);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].errorKey).toBe('advLeftoversOutside');
    expect(fs.existsSync(file)).toBe(true);
  });

  it('ignora valores que no son rutas', async () => {
    const result = await deleteLeftovers([42, null, {}]);
    expect(result.deleted).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.success).toBe(false);
  });
});

describe('respaldos de restos', () => {
  it('anota de dónde salió cada elemento y lo devuelve a ese lugar', async () => {
    const token = `nexusrestore${Date.now().toString(36)}`;
    const source = path.join(leftoverRoots().appData, token);
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'uno.txt'), 'dato');

    const result = await deleteLeftovers([source]);
    try {
      expect(result.deleted).toHaveLength(1);
      const list = await listLeftoverBackups();
      const saved = list.backups.find((backup) => backup.path === result.backupDir);
      expect(saved).toBeTruthy();
      expect(saved?.items[0].original).toBe(path.resolve(source));
      expect(saved?.items[0].sizeBytes).toBe(4);

      const restored = await restoreLeftoverBackup(result.backupDir);
      expect(restored.success).toBe(true);
      expect(restored.restored).toEqual([path.resolve(source)]);
      expect(fs.readFileSync(path.join(source, 'uno.txt'), 'utf8')).toBe('dato');

      // The backup stays, but a second restore never overwrites what is back.
      const again = await restoreLeftoverBackup(result.backupDir);
      expect(again.success).toBe(false);
      expect(again.failed[0].errorKey).toBe('advLeftoversRestoreExists');
    } finally {
      fs.rmSync(source, { recursive: true, force: true });
      fs.rmSync(result.backupDir, { recursive: true, force: true });
    }
  });

  it('recupera solo los elementos que se piden', async () => {
    const token = `nexuspick${Date.now().toString(36)}`;
    const first = path.join(leftoverRoots().appData, `${token}-uno`);
    const second = path.join(leftoverRoots().appData, `${token}-dos`);
    fs.mkdirSync(first);
    fs.mkdirSync(second);
    fs.writeFileSync(path.join(first, 'a.txt'), 'a');
    fs.writeFileSync(path.join(second, 'b.txt'), 'b');

    const result = await deleteLeftovers([first, second]);
    try {
      const list = await listLeftoverBackups();
      const saved = list.backups.find((backup) => backup.path === result.backupDir);
      const onlySecond = saved?.items.find((item) => item.original.endsWith(`${token}-dos`));
      expect(onlySecond).toBeTruthy();

      const restored = await restoreLeftoverBackup(result.backupDir, [onlySecond!.name]);
      expect(restored.restored).toEqual([path.resolve(second)]);
      expect(fs.existsSync(first)).toBe(false);
      expect(fs.existsSync(second)).toBe(true);
    } finally {
      fs.rmSync(first, { recursive: true, force: true });
      fs.rmSync(second, { recursive: true, force: true });
      fs.rmSync(result.backupDir, { recursive: true, force: true });
    }
  });

  it('rechaza una carpeta que no está dentro del respaldo', async () => {
    const result = await restoreLeftoverBackup(outsideDir);
    expect(result.success).toBe(false);
    expect(result.errorKey).toBe('advLeftoversBackupInvalid');
  });

  it('no copia nada desde fuera del respaldo aunque el manifiesto lo pida', async () => {
    const token = `nexustraversal${Date.now().toString(36)}`;
    const root = leftoverBackupRoot();
    const dir = path.join(root, `malo-${token}`);
    const secret = path.join(root, `secreto-${token}.txt`);
    const goodInside = path.join(dir, `ok-${token}.txt`);
    const wantedTarget = path.join(leftoverRoots().appData, `${token}-fuera`);
    const otherTarget = path.join(leftoverRoots().appData, `${token}-dentro`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(secret, 'no debe copiarse');
    fs.writeFileSync(goodInside, 'bueno');
    fs.writeFileSync(
      path.join(dir, 'manifest.json'),
      JSON.stringify({
        items: [
          { backup: `../secreto-${token}.txt`, original: wantedTarget, kind: 'file' },
          { backup: `ok-${token}.txt`, original: otherTarget, kind: 'file' }
        ]
      }),
      'utf8'
    );

    try {
      const listed = await listLeftoverBackups();
      const saved = listed.backups.find((backup) => backup.path === dir);
      expect(saved?.items.map((item) => item.name)).toEqual([`ok-${token}.txt`]);

      const result = await restoreLeftoverBackup(dir);
      expect(result.restored).toEqual([path.resolve(otherTarget)]);
      expect(fs.existsSync(wantedTarget)).toBe(false);
      expect(fs.existsSync(secret)).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(secret, { force: true });
      fs.rmSync(wantedTarget, { recursive: true, force: true });
      fs.rmSync(otherTarget, { recursive: true, force: true });
    }
  });

  it('no restaura un respaldo sin la anotación de origen', async () => {
    const dir = path.join(leftoverBackupRoot(), `sin-manifiesto-${Date.now().toString(36)}`);
    fs.mkdirSync(dir, { recursive: true });
    try {
      const result = await restoreLeftoverBackup(dir);
      expect(result.success).toBe(false);
      expect(result.errorKey).toBe('advLeftoversNoManifest');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('deleteLeftoverBackup', () => {
  it('borra una copia guardada con su contenido', async () => {
    const root = leftoverBackupRoot();
    fs.mkdirSync(root, { recursive: true });
    const dir = fs.mkdtempSync(path.join(root, 'nexus-test-borrar-'));
    fs.writeFileSync(path.join(dir, 'dato.txt'), 'x');

    const result = await deleteLeftoverBackup(dir);

    expect(result.success).toBe(true);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('rechaza una carpeta que no está en la carpeta de respaldos', async () => {
    const dir = path.join(outsideDir, 'copia-falsa');
    fs.mkdirSync(dir, { recursive: true });

    const result = await deleteLeftoverBackup(dir);

    expect(result.success).toBe(false);
    expect(result.errorKey).toBe('advLeftoversBackupInvalid');
    expect(fs.existsSync(dir)).toBe(true);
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

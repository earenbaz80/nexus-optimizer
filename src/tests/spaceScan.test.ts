import fs from 'node:fs';
import { mkdtempSync, rmSync, writeFileSync, existsSync, mkdirSync, linkSync, symlinkSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createScannedFiles,
  duplicateGroups,
  groupByHash,
  isAllowedScanRoot,
  isValidRootPath,
  parseEmptyFolderLines,
  parseLargeFileRows,
  shredFile
} from '../shared/spaceScan.js';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

describe('buscadores de espacio', () => {
  it('lee las filas de tamaño y ruta y descarta lo que no tiene forma', () => {
    const rows = parseLargeFileRows(`1024\tC:\\Temp\\a.bin\r\nnada\r\n0\tC:\\Temp\\vacio.bin\r\n\n2048 C:\\Temp\\sin-tab.bin\n-5\tC:\\Temp\\raro.bin`);

    expect(rows).toEqual([
      { path: 'C:\\Temp\\a.bin', sizeBytes: 1024 },
      { path: 'C:\\Temp\\vacio.bin', sizeBytes: 0 }
    ]);
  });

  it('junta solo los archivos de igual tamaño y mismo hash', () => {
    const groups = groupByHash([
      { sizeBytes: 300, hash: HASH_A, path: 'C:\\uno.bin' },
      { sizeBytes: 300, hash: HASH_A, path: 'C:\\dos.bin' },
      { sizeBytes: 300, hash: HASH_B, path: 'C:\\otro.bin' }
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ sizeBytes: 300, hash: HASH_A });
    expect(groups[0].files).toEqual(['C:\\uno.bin', 'C:\\dos.bin']);
  });

  it('encuentra los repetidos sin confundir archivos que solo comparten cabeza y cola', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-dupes-'));
    const window = 64 * 1024;
    const middle = 300 * 1024 - window * 2;
    const build = (fill: number) =>
      Buffer.concat([
        Buffer.alloc(window, 0x41),
        Buffer.alloc(middle, fill),
        Buffer.alloc(window, 0x42)
      ]);
    const write = (name: string, data: Buffer) => {
      writeFileSync(join(dir, name), data);
      return { path: join(dir, name), sizeBytes: data.length };
    };

    try {
      const sameA = build(0x43);
      const rows = [
        write('a.bin', sameA),
        write('b.bin', sameA),
        write('c.bin', build(0x44)),
        write('d.bin', build(0x45)),
        write('e.txt', Buffer.alloc(2048, 7)),
        write('f.txt', Buffer.alloc(2048, 7))
      ];

      const groups = await duplicateGroups(rows);

      expect(groups).toHaveLength(2);
      const big = groups.find((group) => group.sizeBytes === sameA.length);
      expect(big?.files.map((file) => file.slice(-5)).sort()).toEqual(['a.bin', 'b.bin']);
      const small = groups.find((group) => group.sizeBytes === 2048);
      expect(small?.files.map((file) => file.slice(-5)).sort()).toEqual(['e.txt', 'f.txt']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('junta las tres copias grandes de un archivo y deja afuera la que cambia', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-dupes-big-'));
    const same = Buffer.alloc(300 * 1024, 0x37);
    const other = Buffer.alloc(300 * 1024, 0x37);
    other[200 * 1024] = 0x38;
    const write = (name: string, data: Buffer) => {
      writeFileSync(join(dir, name), data);
      return { path: join(dir, name), sizeBytes: data.length };
    };

    try {
      const rows = [write('a.bin', same), write('b.bin', same), write('c.bin', same), write('x.bin', other)];

      const groups = await duplicateGroups(rows);

      expect(groups).toHaveLength(1);
      expect(groups[0].files.map((file) => file.slice(-5)).sort()).toEqual(['a.bin', 'b.bin', 'c.bin']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ignora los archivos de tamaño cero', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-dupes-empty-'));
    try {
      const rows = [
        { path: join(dir, 'vacio-a.txt'), sizeBytes: 0 },
        { path: join(dir, 'vacio-b.txt'), sizeBytes: 0 }
      ];
      writeFileSync(rows[0].path, '');
      writeFileSync(rows[1].path, '');

      const groups = await duplicateGroups(rows);

      expect(groups).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('limpia las rutas de carpetas vacías', () => {
    expect(parseEmptyFolderLines('  C:\\vacia \r\n\r\nD:\\otra\n')).toEqual(['C:\\vacia', 'D:\\otra']);
    expect(parseEmptyFolderLines(undefined)).toEqual([]);
  });

  it('solo acepta una carpeta existente con ruta completa', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-space-'));
    const file = join(dir, 'archivo.txt');
    writeFileSync(file, 'x');
    try {
      expect(isValidRootPath(dir)).toBe(true);
      expect(isValidRootPath(file)).toBe(false);
      expect(isValidRootPath(join(dir, 'no-existe'))).toBe(false);
      expect(isValidRootPath('')).toBe(false);
      expect(isValidRootPath(null)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('tritura un archivo de prueba y lo borra', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-shred-'));
    const file = join(dir, 'secreto.txt');
    writeFileSync(file, 'contenido que no debe quedar');
    try {
      const result = await shredFile(file, { passes: 2 });
      expect(result).toMatchObject({ success: true, passes: 2 });
      expect(existsSync(file)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rechaza triturar una carpeta o una ruta vacía', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-shred-dir-'));
    mkdirSync(join(dir, 'carpeta'));
    try {
      expect(await shredFile(join(dir, 'carpeta'))).toMatchObject({ success: false, errorKey: 'advShredNotFile' });
      expect(await shredFile('   ')).toMatchObject({ success: false, errorKey: 'advShredMissingPath' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rechaza un root inválido antes de llamar a PowerShell', async () => {
    const { scanLargeFiles, scanDuplicates, scanEmptyFolders } = await import('../shared/spaceScan.js');
    const bad = join(tmpdir(), 'nexus-no-existe-123456');
    expect(await scanLargeFiles({ root: bad })).toMatchObject({ success: false, errorKey: 'advInvalidRoot' });
    expect(await scanDuplicates({ root: bad })).toMatchObject({ success: false, errorKey: 'advInvalidRoot' });
    expect(await scanEmptyFolders({ root: bad })).toMatchObject({ success: false, errorKey: 'advInvalidRoot' });
  });

  // Estos tres tests lanzan Windows PowerShell real: en el CI este grupo midió
  // hasta 3735 ms en un solo test por el arranque del proceso. Mismo margen de
  // 60 s que el resto de los tests que lo lanzan.
  it.runIf(process.platform === 'win32')('devuelve la ruta con acentos y ñ tal como está en disco', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-scan-utf8-'));
    // Windows writes the name; the test asks for the same one back.
    const name = 'México ñandú 2024.bin';
    const file = join(dir, name);
    writeFileSync(file, Buffer.alloc(1200 * 1024, 2));
    try {
      const { scanLargeFiles } = await import('../shared/spaceScan.js');
      const result = (await scanLargeFiles({ root: dir, minMb: 1, limit: 5 })) as {
        success: boolean;
        files?: Array<{ path: string }>;
      };

      expect(result.success).toBe(true);
      // PowerShell prints the long name; realpath does the same, so an 8.3
      // temp folder (C:\Users\RUNNER~1\...) does not look like a mismatch.
      expect(result.files?.[0]?.path).toBe(fs.realpathSync.native(file));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);

  it.runIf(process.platform === 'win32')('agrupa los repetidos que están en una carpeta con nombre acentuado', async () => {
    const base = mkdtempSync(join(tmpdir(), 'nexus-dupes-utf8-'));
    const dir = join(base, 'Fotos México');
    mkdirSync(dir);
    const a = join(dir, 'ñandú a.bin');
    const b = join(dir, 'ñandú b.bin');
    writeFileSync(a, Buffer.alloc(4096, 3));
    writeFileSync(b, Buffer.alloc(4096, 3));
    try {
      const { scanDuplicates } = await import('../shared/spaceScan.js');
      const result = (await scanDuplicates({ root: dir, minKb: 1, limit: 10 })) as {
        success: boolean;
        groups?: Array<{ files: string[] }>;
      };

      expect(result.success).toBe(true);
      expect(result.groups).toHaveLength(1);
      const expected = [a, b].map((name) => fs.realpathSync.native(name)).sort();
      expect([...result.groups![0].files].sort()).toEqual(expected);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 60000);

  it('escanea archivos grandes y carpetas vacías en una carpeta real', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-scan-'));
    writeFileSync(join(dir, 'grande.bin'), Buffer.alloc(1024 * 1024 + 1, 1));
    mkdirSync(join(dir, 'vacia'));
    try {
      const { scanLargeFiles, scanEmptyFolders } = await import('../shared/spaceScan.js');
      const large = (await scanLargeFiles({ root: dir, minMb: 1, limit: 10 })) as {
        success: boolean;
        files?: Array<{ path: string }>;
      };
      expect(large.success).toBe(true);
      expect(large.files?.some((row) => row.path.endsWith('grande.bin'))).toBe(true);

      const empty = (await scanEmptyFolders({ root: dir, limit: 10 })) as {
        success: boolean;
        folders?: string[];
      };
      expect(empty.success).toBe(true);
      expect(empty.folders?.some((folder) => folder.endsWith('vacia'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);
});

describe('isAllowedScanRoot', () => {
  it('acepta una carpeta temporal', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-root-'));
    try {
      expect(isAllowedScanRoot(dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.skipIf(process.platform !== 'win32')('rechaza C:\\Windows y la raíz del disco del sistema', () => {
    expect(isAllowedScanRoot('C:\\Windows')).toBe(false);
    expect(isAllowedScanRoot(`${process.env.SystemDrive || 'C:'}\\`)).toBe(false);
  });

  it('rechaza una carpeta que no existe o una ruta vacía', () => {
    expect(isAllowedScanRoot(join(tmpdir(), 'nexus-no-existe-12345'))).toBe(false);
    expect(isAllowedScanRoot('')).toBe(false);
  });
});

// The probe answers whether this system lets the test user make a file link.
const canCreateSymlink = (() => {
  const dir = mkdtempSync(join(tmpdir(), 'nexus-symlink-probe-'));
  try {
    writeFileSync(join(dir, 'a.txt'), 'a');
    symlinkSync(join(dir, 'a.txt'), join(dir, 'b.txt'), 'file');
    return true;
  } catch {
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})();

describe('shredFile y archivos con más de un nombre', () => {
  it('rechaza un enlace duro y deja el contenido intacto', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-shred-hard-'));
    const target = join(dir, 'documento.txt');
    const link = join(dir, 'escaneado.txt');
    writeFileSync(target, 'contenido original');
    linkSync(target, link);
    try {
      const result = await shredFile(link, { passes: 1 });

      expect(result).toMatchObject({ success: false, errorKey: 'advShredLinked' });
      expect(readFileSync(target, 'utf8')).toBe('contenido original');
      expect(existsSync(link)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.skipIf(!canCreateSymlink)('rechaza un enlace simbólico y no toca el destino', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-shred-sym-'));
    const target = join(dir, 'destino.txt');
    const link = join(dir, 'escaneado.txt');
    writeFileSync(target, 'destino intacto');
    symlinkSync(target, link, 'file');
    try {
      const result = await shredFile(link, { passes: 1 });

      expect(result).toMatchObject({ success: false, errorKey: 'advShredLinked' });
      expect(readFileSync(target, 'utf8')).toBe('destino intacto');
      expect(existsSync(link)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('borra el nombre antes de cerrar el descriptor', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-shred-orden-'));
    const file = join(dir, 'orden.bin');
    writeFileSync(file, Buffer.alloc(4096, 4));

    const vistos: Array<{ paso: string; existe: boolean }> = [];
    const writeOriginal = fs.writeSync;
    const closeOriginal = fs.closeSync;
    let primerEscritura = true;
    fs.writeSync = ((fd: number, ...rest: unknown[]) => {
      if (primerEscritura) {
        primerEscritura = false;
        vistos.push({ paso: 'primera escritura', existe: existsSync(file) });
      }
      return (writeOriginal as (...args: unknown[]) => number)(fd, ...rest);
    }) as typeof fs.writeSync;
    fs.closeSync = ((fd: number) => {
      vistos.push({ paso: 'close', existe: existsSync(file) });
      return closeOriginal(fd);
    }) as typeof fs.closeSync;

    try {
      const result = await shredFile(file, { passes: 1 });
      expect(result).toMatchObject({ success: true, passes: 1 });
    } finally {
      fs.writeSync = writeOriginal;
      fs.closeSync = closeOriginal;
      rmSync(dir, { recursive: true, force: true });
    }

    expect(vistos).toEqual([
      { paso: 'primera escritura', existe: false },
      { paso: 'close', existe: false }
    ]);
  });

  it('sigue triturando un archivo con un solo nombre', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-shred-single-'));
    const file = join(dir, 'solo.txt');
    writeFileSync(file, 'se borra');
    try {
      const result = await shredFile(file, { passes: 1 });

      expect(result).toMatchObject({ success: true, passes: 1 });
      expect(existsSync(file)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('createScannedFiles', () => {
  it('acepta solo las rutas que recordó', () => {
    const scanned = createScannedFiles();
    scanned.remember(['C:\\datos\\a.bin', 42, '']);

    expect(scanned.has('C:\\datos\\a.bin')).toBe(true);
    expect(scanned.has('C:\\datos\\otro.bin')).toBe(false);
    expect(scanned.has(42)).toBe(false);
  });

  it('compara la ruta resuelta, así una forma relativa no la esquiva', () => {
    const scanned = createScannedFiles();
    scanned.remember(['C:\\datos\\a.bin']);

    expect(scanned.has('C:\\datos\\..\\datos\\a.bin')).toBe(true);
  });

  it('olvida la ruta después de tomarla, y respeta el tope', () => {
    const scanned = createScannedFiles({ max: 2 });
    scanned.remember(['C:\\datos\\a.bin', 'C:\\datos\\b.bin', 'C:\\datos\\c.bin']);

    // El más viejo sale cuando la lista supera el tope.
    expect(scanned.has('C:\\datos\\a.bin')).toBe(false);
    expect(scanned.has('C:\\datos\\c.bin')).toBe(true);

    scanned.take('C:\\datos\\c.bin');
    expect(scanned.has('C:\\datos\\c.bin')).toBe(false);
  });
});

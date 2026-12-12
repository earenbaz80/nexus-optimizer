import { mkdtempSync, rmSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  groupByHash,
  groupBySize,
  isValidRootPath,
  parseEmptyFolderLines,
  parseHashRows,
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

  it('agrupa por tamaño solo los grupos con dos archivos o más', () => {
    const groups = groupBySize([
      { path: 'C:\\a.bin', sizeBytes: 100 },
      { path: 'C:\\b.bin', sizeBytes: 100 },
      { path: 'C:\\c.bin', sizeBytes: 500 },
      { path: 'C:\\d.bin', sizeBytes: 500 },
      { path: 'C:\\e.bin', sizeBytes: 0 },
      { path: 'C:\\f.bin', sizeBytes: 0 },
      { path: 'C:\\unico.bin', sizeBytes: 7 },
      { path: '', sizeBytes: 100 }
    ]);

    expect(groups.map((group) => group.sizeBytes)).toEqual([500, 100]);
    expect(groups[1].files).toEqual(['C:\\a.bin', 'C:\\b.bin']);
  });

  it('lee las filas de hash y junta las de igual tamaño y hash', () => {
    const rows = parseHashRows(
      [
        `300\t${HASH_A}\tC:\\uno.bin`,
        `300\t${HASH_A}\tC:\\dos.bin`,
        `300\t${HASH_B}\tC:\\otro.bin`,
        `300\tno-es-hash\tC:\\malo.bin`,
        `\t\t`
      ].join('\n')
    );

    expect(rows).toHaveLength(3);
    const groups = groupByHash(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ sizeBytes: 300, hash: HASH_A });
    expect(groups[0].files).toEqual(['C:\\uno.bin', 'C:\\dos.bin']);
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
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  defaultBackupDir,
  listDriverBackups,
  readRestoreLog,
  readRestoreProgress,
  restoreDrivers,
  restoreScript
} from '../shared/driverBackup.js';

const created: string[] = [];

function tempDir(name: string): string {
  const base = fs.existsSync('G:/Temp') ? 'G:/Temp' : os.tmpdir();
  const dir = path.join(base, `nexus-test-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  fs.mkdirSync(dir, { recursive: true });
  created.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of created.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best effort
    }
  }
});

describe('defaultBackupDir', () => {
  it('ends with the drivers-backup folder', () => {
    expect(defaultBackupDir().endsWith(path.join('NexusOptimizer', 'drivers-backup'))).toBe(true);
  });
});

describe('listDriverBackups', () => {
  it('returns an empty list for a folder that does not exist', async () => {
    const missing = path.join(tempDir('missing'), 'nope');
    const result = await listDriverBackups(missing);
    expect(result.success).toBe(true);
    expect(result.backups).toEqual([]);
  });

  it('counts the .inf files and the size of every file of each backup', async () => {
    const root = tempDir('backups');
    const first = path.join(root, '2026-01-01');
    fs.mkdirSync(path.join(first, 'nested'), { recursive: true });
    fs.writeFileSync(path.join(first, 'oem1.inf'), 'x'.repeat(10));
    fs.writeFileSync(path.join(first, 'nested', 'oem2.inf'), 'y'.repeat(20));
    fs.writeFileSync(path.join(first, 'oem1.sys'), 'z'.repeat(500));
    fs.writeFileSync(path.join(first, 'nested', 'thing.dll'), 'w'.repeat(1000));
    fs.writeFileSync(path.join(first, 'readme.txt'), 'not a package');
    fs.mkdirSync(path.join(root, 'empty-backup'));

    const result = await listDriverBackups(root);
    expect(result.success).toBe(true);
    expect(result.backups).toHaveLength(1);
    expect(result.backups[0].fileCount).toBe(2);
    expect(result.backups[0].sizeBytes).toBe(10 + 20 + 500 + 1000 + 13);
  });

  it('removes an empty folder left by an attempt and keeps every folder with files', async () => {
    const root = tempDir('cleanup');
    const good = path.join(root, '2026-01-01');
    fs.mkdirSync(path.join(good, 'nested'), { recursive: true });
    fs.writeFileSync(path.join(good, 'nested', 'oem1.inf'), 'x'.repeat(10));
    const emptyFlat = path.join(root, '2026-01-02');
    const emptyDeep = path.join(root, '2026-01-03');
    fs.mkdirSync(emptyFlat);
    fs.mkdirSync(path.join(emptyDeep, 'solo-carpetas'), { recursive: true });
    const noInf = path.join(root, '2026-01-04');
    fs.mkdirSync(noInf);
    fs.writeFileSync(path.join(noInf, 'nota.txt'), 'dato');

    const result = await listDriverBackups(root);

    expect(result.backups.map((backup) => backup.name)).toEqual(['2026-01-01']);
    expect(fs.existsSync(emptyFlat)).toBe(false);
    expect(fs.existsSync(emptyDeep)).toBe(false);
    expect(fs.existsSync(path.join(noInf, 'nota.txt'))).toBe(true);
    expect(fs.existsSync(path.join(good, 'nested', 'oem1.inf'))).toBe(true);
  });

  it('skips a folder that holds files but no .inf package', async () => {
    const root = tempDir('no-inf');
    const folder = path.join(root, '2026-01-02');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'notes.txt'), 'nothing to restore');

    const result = await listDriverBackups(root);
    expect(result.backups).toEqual([]);
  });
});

describe('restore batch', () => {
  it.runIf(process.platform === 'win32')('writes one result line per package of the list', () => {
    const dir = tempDir('batch');
    const listFile = path.join(dir, 'list.txt');
    const logFile = path.join(dir, 'log.jsonl');
    const scriptFile = path.join(dir, 'restore.ps1');
    const first = path.join(dir, 'oem1.inf');
    const second = path.join(dir, 'oem2.inf');
    fs.writeFileSync(first, 'not a package');
    fs.writeFileSync(second, 'not a package either');
    fs.writeFileSync(listFile, [first, second].join('\r\n'), 'utf8');
    fs.writeFileSync(scriptFile, restoreScript(listFile, logFile), 'utf8');

    // Without administrator rights every package fails, and that is enough: the
    // test checks the log the batch writes, not the install.
    execFileSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptFile
    ], { timeout: 120000, windowsHide: true });

    const rows = readRestoreLog(logFile);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => Number.isInteger(row.code))).toBe(true);
    // The Windows text travels with the package, so a failure can show why.
    expect(rows.map((row) => row.name)).toEqual(['oem1.inf', 'oem2.inf']);
    expect(rows.every((row) => row.reason.length > 0)).toBe(true);
  });

  it('reads the log with a byte order mark and skips a cut line', () => {
    const dir = tempDir('log');
    const logFile = path.join(dir, 'log.jsonl');
    fs.writeFileSync(
      logFile,
      '\uFEFF{"name":"a.inf","reason":"","code":0}\r\n{"name":"b.inf","reason":"","code":5}\r\n{"name":"cu',
      'utf8'
    );

    expect(readRestoreLog(logFile)).toEqual([
      { code: 0, name: 'a.inf', reason: '' },
      { code: 5, name: 'b.inf', reason: '' }
    ]);
  });
});

describe('restore progress', () => {
  it.runIf(process.platform === 'win32')('counts what the batch wrote and turns off when it ends', async () => {
    fs.mkdirSync(defaultBackupDir(), { recursive: true });
    const root = fs.mkdtempSync(path.join(defaultBackupDir(), 'nexus-test-progress-'));
    fs.writeFileSync(path.join(root, 'oem1.inf'), 'x');
    fs.writeFileSync(path.join(root, 'oem2.inf'), 'x');

    let during: ReturnType<typeof readRestoreProgress> | null = null;
    try {
      const result = await restoreDrivers(root, {
        // The runner writes one line per package, like the elevated batch does.
        runner: async ({ logFile }) => {
          fs.appendFileSync(logFile, '{"name":"oem1.inf","reason":"","code":0}\r\n');
          during = readRestoreProgress();
          fs.appendFileSync(logFile, '{"name":"oem2.inf","reason":"detalle","code":5}\r\n');
        }
      });

      expect(during).toMatchObject({ running: true, total: 2, done: 1, added: 1, failed: 0 });
      expect(result).toMatchObject({ added: 1, failed: 1 });
      expect(result.failures).toEqual([{ name: 'oem2.inf', reason: 'detalle' }]);
      expect(readRestoreProgress()).toEqual({ running: false, total: 0, done: 0, added: 0, failed: 0 });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it.runIf(process.platform === 'win32')('turns off when the administrator prompt is dismissed', async () => {
    fs.mkdirSync(defaultBackupDir(), { recursive: true });
    const root = fs.mkdtempSync(path.join(defaultBackupDir(), 'nexus-test-cancel-'));
    fs.writeFileSync(path.join(root, 'oem1.inf'), 'x');

    const canceled = Object.assign(new Error('hostElevationCanceled'), { code: 'hostElevationCanceled' });
    try {
      const result = await restoreDrivers(root, {
        runner: async () => {
          throw canceled;
        }
      });

      expect(result).toMatchObject({ success: false, added: 0, failed: 0, canceled: true });
      expect(readRestoreProgress().running).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('restoreDrivers', () => {
  it('refuses a folder outside the backup folder, even with .inf files', async () => {
    const folder = tempDir('outside');
    fs.writeFileSync(path.join(folder, 'oem9.inf'), 'not a real package');

    const result = await restoreDrivers(folder);

    expect(result.success).toBe(false);
    expect(result.added).toBe(0);
    expect(result.failed).toBe(0);
    expect(result.errorKey).toBe('advInvalidBackupFolder');
    expect(fs.existsSync(path.join(folder, 'oem9.inf'))).toBe(true);
  });

  it('refuses an empty path', async () => {
    const result = await restoreDrivers('');
    expect(result.success).toBe(false);
    expect(result.failed).toBe(0);
    expect(result.errorKey).toBe('advInvalidBackupFolder');
  });
});

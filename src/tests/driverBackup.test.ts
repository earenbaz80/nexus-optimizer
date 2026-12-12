import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  defaultBackupDir,
  deleteDriverBackup,
  listDriverBackups,
  readRestoreLog,
  readRestoreProgress,
  restoreDrivers,
  restoreScript,
  stopRestore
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

describe('restoreScript', () => {
  it('deja lugar para el texto completo de Windows', () => {
    const script = restoreScript('C:/Temp/list.txt', 'C:/Temp/log.jsonl', 'C:/Temp/stop.txt');

    expect(script).toContain('Substring(0, 8000)');
    expect(script).not.toContain('Substring(0, 300)');
    expect(script).toContain('stop.txt');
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

describe('readRestoreLog', () => {
  it('counts a package that Windows says is already installed as installed', () => {
    const dir = tempDir('already-exists');
    const logFile = path.join(dir, 'log.jsonl');
    fs.writeFileSync(
      logFile,
      [
        JSON.stringify({
          code: 5,
          name: 'oem1.inf',
          reason: 'Microsoft PnP Utility Adding driver package: oem1.inf Driver package added successfully. (Already exists in the system)'
        }),
        JSON.stringify({
          code: 0,
          name: 'oem2.inf',
          reason: 'Driver package is up-to-date on device: USB\\VID_1234'
        }),
        JSON.stringify({ code: 5, name: 'oem3.inf', reason: 'Failed to add driver package: Access is denied.' })
      ].join('\r\n')
    );

    const rows = readRestoreLog(logFile);

    expect(rows.map((row) => row.code)).toEqual([0, 0, 5]);
    expect(rows[2].reason).toContain('Access is denied');
  });

  it('guarda un motivo largo sin cortarlo en 300 caracteres', () => {
    const dir = tempDir('long-reason');
    const logFile = path.join(dir, 'log.jsonl');
    const reason = `Failed to add driver package: ${'detalle '.repeat(200)}fin`;
    fs.writeFileSync(logFile, JSON.stringify({ code: 5, name: 'oem7.inf', reason }));

    const rows = readRestoreLog(logFile);

    expect(rows[0].reason.length).toBeGreaterThan(1500);
    expect(rows[0].reason.endsWith('fin')).toBe(true);
  });

  it('toma como instalado el aviso «Already exists in the system» aunque no diga más', () => {
    const dir = tempDir('already-exists-short');
    const logFile = path.join(dir, 'log.jsonl');
    fs.writeFileSync(
      logFile,
      [
        JSON.stringify({
          code: 1,
          name: 'oem5.inf',
          reason: 'Adding driver package: oem5.inf. Already exists in the system.'
        }),
        JSON.stringify({
          code: 5,
          name: 'oem6.inf',
          reason: 'Already exists in the system. Failed to add driver package: oem6.inf'
        })
      ].join('\r\n')
    );

    const rows = readRestoreLog(logFile);

    expect(rows[0].code).toBe(0);
    // Una línea que dice que el agregado falló sigue siendo un fallo.
    expect(rows[1].code).toBe(5);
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

  it.runIf(process.platform === 'win32')('stops the batch and keeps what was already installed', async () => {
    fs.mkdirSync(defaultBackupDir(), { recursive: true });
    const root = fs.mkdtempSync(path.join(defaultBackupDir(), 'nexus-test-stop-'));
    fs.writeFileSync(path.join(root, 'oem1.inf'), 'x');
    fs.writeFileSync(path.join(root, 'oem2.inf'), 'x');

    let reply: ReturnType<typeof stopRestore> | null = null;
    try {
      const result = await restoreDrivers(root, {
        runner: async ({ logFile }) => {
          fs.appendFileSync(logFile, '{"name":"oem1.inf","reason":"","code":0}\r\n');
          reply = stopRestore();
        }
      });

      expect(reply).toEqual({ success: true, running: true });
      expect(result).toMatchObject({ success: false, added: 1, failed: 0, stopped: true });
      expect(readRestoreProgress().running).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it.runIf(process.platform === 'win32')('keeps every failure, not only the first 50', async () => {
    fs.mkdirSync(defaultBackupDir(), { recursive: true });
    const root = fs.mkdtempSync(path.join(defaultBackupDir(), 'nexus-test-many-'));
    fs.writeFileSync(path.join(root, 'oem1.inf'), 'x');

    try {
      const result = await restoreDrivers(root, {
        runner: async ({ logFile }) => {
          const lines = Array.from({ length: 60 }, (_, index) =>
            `{"name":"p${index}.inf","reason":"motivo ${index}","code":5}`
          );
          fs.appendFileSync(logFile, `${lines.join('\r\n')}\r\n`);
        }
      });

      expect(result.failed).toBe(60);
      expect(result.failures).toHaveLength(60);
      expect(result.failures?.[59]).toEqual({ name: 'p59.inf', reason: 'motivo 59' });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it.runIf(process.platform === 'win32')('refuses a second batch while one is running', async () => {
    fs.mkdirSync(defaultBackupDir(), { recursive: true });
    const root = fs.mkdtempSync(path.join(defaultBackupDir(), 'nexus-test-busy-'));
    fs.writeFileSync(path.join(root, 'oem1.inf'), 'x');

    const holder: { release?: () => void } = {};
    try {
      const gate = new Promise<void>((resolve) => {
        holder.release = resolve;
      });
      const first = restoreDrivers(root, { runner: () => gate });
      // Wait until the batch registered itself as running.
      for (let attempt = 0; attempt < 50 && !readRestoreProgress().running; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }

      const second = await restoreDrivers(root, { runner: async () => {} });
      expect(second).toMatchObject({ success: false, errorKey: 'advDrvRestoreBusy' });

      holder.release?.();
      await first;
      expect(readRestoreProgress().running).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('reports that there is nothing to stop when no batch runs', () => {
    expect(stopRestore()).toEqual({ success: false, running: false });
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

describe('deleteDriverBackup', () => {
  it.runIf(process.platform === 'win32')('deletes a backup that lives in the backup folder', async () => {
    fs.mkdirSync(defaultBackupDir(), { recursive: true });
    const root = fs.mkdtempSync(path.join(defaultBackupDir(), 'nexus-test-delete-'));
    fs.writeFileSync(path.join(root, 'oem1.inf'), 'x');

    const result = await deleteDriverBackup(root);

    expect(result.success).toBe(true);
    expect(fs.existsSync(root)).toBe(false);
  });

  it('refuses a folder outside the backup folder', async () => {
    const outside = tempDir('delete-outside');
    fs.writeFileSync(path.join(outside, 'oem9.inf'), 'x');

    const result = await deleteDriverBackup(outside);

    expect(result.success).toBe(false);
    expect(result.errorKey).toBe('advInvalidBackupFolder');
    expect(fs.existsSync(path.join(outside, 'oem9.inf'))).toBe(true);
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

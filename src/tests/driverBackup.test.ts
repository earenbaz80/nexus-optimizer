import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  defaultBackupDir,
  listDriverBackups,
  parsePnpUtilExport,
  restoreDrivers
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

describe('parsePnpUtilExport', () => {
  it('counts one package per .inf line', () => {
    const text = [
      'Microsoft PnP Utility',
      '',
      'Exporting driver packages...',
      'C:\\store\\oem12.inf',
      'C:\\store\\oem15.inf',
      'Driver package export complete.'
    ].join('\r\n');
    expect(parsePnpUtilExport(text)).toBe(2);
  });

  it('falls back to the exported sentence and rejects empty text', () => {
    expect(parsePnpUtilExport('Driver packages exported.')).toBe(1);
    expect(parsePnpUtilExport('')).toBe(0);
    expect(parsePnpUtilExport(undefined)).toBe(0);
  });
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

  it('counts the .inf files of each backup', async () => {
    const root = tempDir('backups');
    const first = path.join(root, '2026-01-01');
    fs.mkdirSync(path.join(first, 'nested'), { recursive: true });
    fs.writeFileSync(path.join(first, 'oem1.inf'), 'x'.repeat(10));
    fs.writeFileSync(path.join(first, 'nested', 'oem2.inf'), 'y'.repeat(20));
    fs.writeFileSync(path.join(first, 'readme.txt'), 'not a package');
    fs.mkdirSync(path.join(root, 'empty-backup'));

    const result = await listDriverBackups(root);
    expect(result.success).toBe(true);
    expect(result.backups).toHaveLength(1);
    expect(result.backups[0].fileCount).toBe(2);
    expect(result.backups[0].sizeBytes).toBe(30);
  });
});

describe('restoreDrivers', () => {
  it('refuses a folder that does not exist', async () => {
    const result = await restoreDrivers(path.join(tempDir('gone'), 'missing'));
    expect(result.success).toBe(false);
    expect(result.added).toBe(0);
    expect(result.failed).toBe(0);
  });

  it('refuses a folder with no .inf file', async () => {
    const folder = tempDir('no-inf');
    fs.writeFileSync(path.join(folder, 'readme.txt'), 'nothing to install');
    const result = await restoreDrivers(folder);
    expect(result.success).toBe(false);
    expect(result.added).toBe(0);
    expect(result.failed).toBe(0);
  });

  it('refuses an empty path', async () => {
    const result = await restoreDrivers('');
    expect(result.success).toBe(false);
    expect(result.failed).toBe(0);
  });
});

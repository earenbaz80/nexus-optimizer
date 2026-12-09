import { describe, expect, it, vi } from 'vitest';
import { parseTasklistName, readProcessName } from '../shared/processKill.js';

/**
 * The PID -> name read now lives in one module for both kill paths: the local
 * API passes its elevating runner, the packaged app uses plain execFile. These
 * tests pin the parsing, because the server used to accept tasklist's localized
 * "no match" line as a process name.
 */

const tasklist = (stdout: string) => vi.fn(async () => ({ stdout, stderr: '' }));

describe('parseTasklistName', () => {
  it('reads the name of a match', () => {
    expect(parseTasklistName('"lsass.exe","744","Services","0","7.216 K"')).toBe('lsass.exe');
  });

  it('rejects the localized no-match line', () => {
    expect(parseTasklistName('INFO: No tasks are running which match the specified criteria.')).toBeNull();
  });

  it('rejects empty output', () => {
    expect(parseTasklistName('')).toBeNull();
    expect(parseTasklistName(undefined)).toBeNull();
  });
});

describe('readProcessName', () => {
  it('reads the name on Windows through the injected runner', async () => {
    const run = tasklist('"notepad.exe","4242","Console","1","12.345 K"');

    await expect(readProcessName(4242, { run, platform: 'win32' })).resolves.toBe('notepad.exe');
    expect(run).toHaveBeenCalledWith(
      'tasklist.exe',
      ['/FI', 'PID eq 4242', '/FO', 'CSV', '/NH'],
      expect.objectContaining({ timeout: 8000 })
    );
  });

  it('returns null for a PID Windows does not list', async () => {
    const run = tasklist('INFO: No tasks are running which match the specified criteria.');

    await expect(readProcessName(999999, { run, platform: 'win32' })).resolves.toBeNull();
  });

  it('reads the name from /proc on Linux', async () => {
    const readFile = vi.fn(() => 'firefox\n');

    await expect(readProcessName(321, { platform: 'linux', readFile })).resolves.toBe('firefox');
    expect(readFile).toHaveBeenCalledWith('/proc/321/comm', 'utf8');
  });

  it('returns null when the read fails', async () => {
    const run = vi.fn(async () => { throw new Error('denied'); });
    const readFile = vi.fn(() => { throw new Error('ENOENT'); });

    await expect(readProcessName(1, { run, platform: 'win32' })).resolves.toBeNull();
    await expect(readProcessName(1, { platform: 'linux', readFile })).resolves.toBeNull();
  });

  it('does not run anything for an invalid PID', async () => {
    const run = vi.fn();

    await expect(readProcessName(0, { run, platform: 'win32' })).resolves.toBeNull();
    await expect(readProcessName(1.5, { run, platform: 'win32' })).resolves.toBeNull();
    expect(run).not.toHaveBeenCalled();
  });
});

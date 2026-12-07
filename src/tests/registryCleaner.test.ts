import { describe, it, expect } from 'vitest';
import { buildRegistryDeleteArgs } from '../shared/systemScanner.js';

const APP_PATH_KEY = 'HKEY_LOCAL_MACHINE\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\demo.exe';
const UNINSTALL_KEY = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{ABC}';

describe('buildRegistryDeleteArgs', () => {
  it('deletes only the (Default) value, never the key', () => {
    expect(buildRegistryDeleteArgs(APP_PATH_KEY, '(Default)')).toEqual([
      'delete',
      APP_PATH_KEY,
      '/ve',
      '/f'
    ]);
  });

  it('never emits the key-deleting form (delete <key> /f)', () => {
    for (const valueName of ['(Default)', undefined, '', 'InstallLocation', 'Discord']) {
      const args = buildRegistryDeleteArgs(UNINSTALL_KEY, valueName as string | undefined);
      // The argv must always narrow the deletion to exactly one value.
      expect(args.includes('/v') || args.includes('/ve')).toBe(true);
      expect(args).not.toEqual(['delete', UNINSTALL_KEY, '/f']);
    }
  });

  it('targets a named value directly', () => {
    expect(buildRegistryDeleteArgs(UNINSTALL_KEY, 'InstallLocation')).toEqual([
      'delete',
      UNINSTALL_KEY,
      '/v',
      'InstallLocation',
      '/f'
    ]);
  });

  it('treats a missing value name as the default value', () => {
    expect(buildRegistryDeleteArgs(APP_PATH_KEY, undefined)).toEqual([
      'delete',
      APP_PATH_KEY,
      '/ve',
      '/f'
    ]);
    expect(buildRegistryDeleteArgs(APP_PATH_KEY, '')).toEqual([
      'delete',
      APP_PATH_KEY,
      '/ve',
      '/f'
    ]);
  });
});

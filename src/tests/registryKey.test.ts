import { describe, expect, it } from 'vitest';
import { executeToggleStartupItem, executeFixRegistryItem } from '../shared/systemScanner.js';

/**
 * The scan reports `HKCU:\Software\...`, the PowerShell form. reg.exe rejects
 * it, so the action must switch to `HKCU\Software\...` instead of refusing the
 * key. A deliberately invalid value name stops the run before the registry is
 * touched, which shows the key passed validation.
 */
describe('forma de la clave del registro', () => {
  it('acepta la clave con dos puntos de la lista de arranque', async () => {
    const result = await executeToggleStartupItem({
      regKey: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      valueName: 'a"b',
      enabled: false,
    });

    expect(result.messageKey).toBe('hostStartupValueInvalid');
  });

  it('acepta la clave con dos puntos de un problema de registro', async () => {
    const result = await executeFixRegistryItem({
      key: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      valueName: 'a"b',
    });

    expect(result.messageKey).toBe('hostRegistryValueInvalid');
  });

  it('sigue rechazando una clave de otra raíz', async () => {
    const result = await executeToggleStartupItem({
      regKey: 'HKCR:\\Software\\X',
      valueName: 'Nexus',
      enabled: false,
    });

    expect(result.messageKey).toBe('hostStartupKeyInvalid');
  });
});

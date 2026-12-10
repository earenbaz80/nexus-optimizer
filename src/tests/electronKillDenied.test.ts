// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { resetAdminCache } from '../shared/privileges.js';
import { hostText } from '../shared/hostMessages';
import { TRANSLATIONS } from '../i18n/translations';

/**
 * The packaged app kills with a plain taskkill, with no elevation. A denial
 * here usually means missing admin rights, so it must not say "even with
 * administrator rights". Only a run that is already elevated gets that key.
 */

/** What the stubbed taskkill and whoami do. Set per test. */
const control = vi.hoisted(() => ({
  denied: true,
  admin: false,
  dnsDenied: false,
  tcpDenied: false,
  regDenied: false,
  uwpDenied: false,
  uninstallDenied: false,
  scanDenied: false,
}));

vi.mock('child_process', () => {
  const run = (...args: unknown[]) => {
    const command = String(args[0] ?? '');
    const callback = args[args.length - 1] as
      | ((error: Error | null, stdout?: unknown, stderr?: string) => void)
      | undefined;

    const reply = (error: Error | null, stdout = '', stderr = '') => {
      if (typeof callback === 'function') callback(error, { stdout, stderr }, stderr);
    };

    // detectAdmin reads the integrity level from whoami.
    if (command.includes('whoami')) {
      return reply(null, control.admin ? 'S-1-16-12288' : 'S-1-16-8192');
    }

    // German Windows: the text is not English, but the code is 5.
    const deniedCommand =
      (control.denied && command.includes('taskkill')) ||
      (control.dnsDenied && command.includes('ipconfig')) ||
      (control.tcpDenied && command.includes('netsh')) ||
      (control.regDenied && command.includes('reg.exe')) ||
      (control.uwpDenied && command.includes('powershell')) ||
      (control.uninstallDenied && command.includes('notepad.exe')) ||
      (control.scanDenied && command.includes('pnputil'));

    if (deniedCommand) {
      const failed = new Error(`Command failed: ${command}`) as Error & {
        stderr?: string;
        code?: number;
      };
      failed.stderr = 'Zugriff verweigert.';
      failed.code = 5;
      return reply(failed);
    }

    if (command.includes('taskkill')) {
      const failed = new Error('taskkill: process not found') as Error & { code?: number };
      failed.code = 1;
      return reply(failed);
    }
    return reply(null, 'ok');
  };

  return { exec: run, execFile: run };
});

const spanish = (key: string) => TRANSLATIONS.es[key] ?? key;

describe('executeKillProcess en la app empaquetada', () => {
  it('pide permisos cuando la app no está elevada', async () => {
    control.denied = true;
    control.admin = false;
    resetAdminCache();
    const { executeKillProcess } = await import('../../electron/systemEngine.js');

    const result = await executeKillProcess(4242);

    expect(result.success).toBe(false);
    expect(result.messageParams.message).toEqual({ key: 'hostPermissionDenied' });
    const text = hostText(result.messageParams.message as { key: string }, spanish);
    expect(text).toBe(TRANSLATIONS.es.hostPermissionDenied);
    expect(text).not.toBe(TRANSLATIONS.es.hostElevationDenied);
    expect(JSON.stringify(result)).not.toContain('Zugriff');
  });

  it('mantiene la clave de elevación cuando la app ya es administrador', async () => {
    control.denied = true;
    control.admin = true;
    resetAdminCache();
    try {
      const { executeKillProcess } = await import('../../electron/systemEngine.js');

      const result = await executeKillProcess(4242);

      expect(result.success).toBe(false);
      expect(result.messageParams.message).toEqual({ key: 'hostElevationDenied' });
      expect(hostText(result.messageParams.message as { key: string }, spanish)).toBe(
        TRANSLATIONS.es.hostElevationDenied
      );
    } finally {
      control.admin = false;
      resetAdminCache();
    }
  });

  it('deja el texto cuando el fallo no es de permisos', async () => {
    control.denied = false;
    const { executeKillProcess } = await import('../../electron/systemEngine.js');

    const result = await executeKillProcess(4242);

    expect(result.success).toBe(false);
    expect(result.messageParams.message).toBe('taskkill: process not found');
  });
});

/** The same criterion for the other host actions: no raw Windows text. */
describe('denegación en DNS, TCP y registro', () => {
  it('manda la clave de permisos cuando el sistema niega purgar el DNS', async () => {
    control.dnsDenied = true;
    control.admin = false;
    resetAdminCache();
    try {
      const { executeFlushDns } = await import('../../electron/systemEngine.js');

      const result = await executeFlushDns();

      expect(result.success).toBe(false);
      expect(result.messageParams!.message).toEqual({ key: 'hostPermissionDenied' });
      expect(hostText(result.messageParams!.message as { key: string }, spanish)).toBe(
        TRANSLATIONS.es.hostPermissionDenied
      );
      expect(JSON.stringify(result)).not.toContain('Zugriff');
    } finally {
      control.dnsDenied = false;
      resetAdminCache();
    }
  });

  it('manda la clave de elevación cuando niega la sintonía TCP y ya es administrador', async () => {
    control.tcpDenied = true;
    control.admin = true;
    resetAdminCache();
    try {
      const { executeTuneTcp } = await import('../../electron/systemEngine.js');

      const result = await executeTuneTcp();

      expect(result.success).toBe(false);
      expect(result.messageParams!.message).toEqual({ key: 'hostElevationDenied' });
      expect(JSON.stringify(result)).not.toContain('Zugriff');
    } finally {
      control.tcpDenied = false;
      control.admin = false;
      resetAdminCache();
    }
  });

  it('manda la clave de elevación cuando Windows niega el escaneo de drivers', async () => {
    control.scanDenied = true;
    control.admin = true;
    resetAdminCache();
    try {
      const { executeScanDrivers } = await import('../../electron/systemEngine.js');

      const result = await executeScanDrivers();

      expect(result.success).toBe(false);
      expect(result.messageKey).toBe('hostScanFailedDetail');
      expect(result.messageParams!.message).toEqual({ key: 'hostElevationDenied' });
      expect(JSON.stringify(result)).not.toContain('Zugriff');
    } finally {
      control.scanDenied = false;
      control.admin = false;
      resetAdminCache();
    }
  });

  it('manda la clave de permisos cuando Windows niega desinstalar una app de la Store', async () => {
    control.uwpDenied = true;
    control.admin = false;
    resetAdminCache();
    try {
      const { executeRealUninstall } = await import('../../src/shared/systemScanner.js');

      const result = await executeRealUninstall({
        isUwp: true,
        packageName: 'Nexus.Test_1.0.0.0_x64__abc123',
      });

      expect(result.success).toBe(false);
      expect(result.messageKey).toBe('hostUwpUninstallError');
      expect(result.messageParams!.message).toEqual({ key: 'hostPermissionDenied' });
      expect(JSON.stringify(result)).not.toContain('Zugriff');
    } finally {
      control.uwpDenied = false;
      resetAdminCache();
    }
  });

  it('manda la clave de elevación cuando el desinstalador falla por permisos', async () => {
    control.uninstallDenied = true;
    control.admin = true;
    resetAdminCache();
    try {
      const { executeRealUninstall } = await import('../../src/shared/systemScanner.js');

      const result = await executeRealUninstall({
        uninstallString: '"C:\\Windows\\System32\\notepad.exe"',
      });

      expect(result.success).toBe(false);
      expect(result.messageKey).toBe('hostUninstallRunError');
      expect(result.messageParams!.message).toEqual({ key: 'hostElevationDenied' });
      expect(JSON.stringify(result)).not.toContain('Zugriff');
    } finally {
      control.uninstallDenied = false;
      control.admin = false;
      resetAdminCache();
    }
  });

  it('manda la clave de elevación cuando el registro niega el borrado', async () => {
    control.regDenied = true;
    control.admin = true;
    resetAdminCache();
    try {
      const { executeFixRegistryItem } = await import('../../src/shared/systemScanner.js');

      const result = await executeFixRegistryItem({
        key: 'HKLM\\Software\\NexusTest',
        valueName: 'TestValue',
      });

      expect(result.success).toBe(false);
      expect(result.messageKey).toBe('hostRegistryFixError');
      expect(result.messageParams!.message).toEqual({ key: 'hostElevationDenied' });
      expect(JSON.stringify(result)).not.toContain('Zugriff');
    } finally {
      control.regDenied = false;
      control.admin = false;
      resetAdminCache();
    }
  });
});

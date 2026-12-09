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
const control = vi.hoisted(() => ({ denied: true, admin: false }));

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

    if (command.includes('taskkill')) {
      const failed = new Error(`Command failed: ${command}`) as Error & {
        stderr?: string;
        code?: number;
      };
      if (control.denied) {
        // German Windows: the text is not English, but the code is 5.
        failed.stderr = 'Zugriff verweigert.';
        failed.code = 5;
      } else {
        failed.message = 'taskkill: process not found';
        failed.code = 1;
      }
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

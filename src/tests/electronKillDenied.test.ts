// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

/**
 * The packaged app kills with a plain taskkill, with no elevation. A denial
 * must still arrive as a key, so the toast translates it instead of showing
 * the Windows text in its own language.
 */

/** What the stubbed taskkill does. Set per test. */
const control = vi.hoisted(() => ({ denied: true }));

vi.mock('child_process', () => {
  const run = (...args: unknown[]) => {
    const command = String(args[0] ?? '');
    const callback = args[args.length - 1] as
      | ((error: Error | null, stdout?: unknown, stderr?: string) => void)
      | undefined;

    const reply = (error: Error | null, stdout = '', stderr = '') => {
      if (typeof callback === 'function') callback(error, { stdout, stderr }, stderr);
    };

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

describe('executeKillProcess en la app empaquetada', () => {
  it('manda la clave cuando Windows deniega, aunque el texto no esté en inglés', async () => {
    control.denied = true;
    const { executeKillProcess } = await import('../../electron/systemEngine.js');

    const result = await executeKillProcess(4242);

    expect(result.success).toBe(false);
    expect(result.messageParams.message).toEqual({ key: 'hostElevationDenied' });
    expect(JSON.stringify(result)).not.toContain('Zugriff');
  });

  it('deja el texto cuando el fallo no es de permisos', async () => {
    control.denied = false;
    const { executeKillProcess } = await import('../../electron/systemEngine.js');

    const result = await executeKillProcess(4242);

    expect(result.success).toBe(false);
    expect(result.messageParams.message).toBe('taskkill: process not found');
  });
});

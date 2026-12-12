// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A UWP uninstall ends with a readback of the package list. A readback that
 * fails says nothing about the package, so the reply must be "unverified" and
 * must never report the app as removed.
 */

const control = vi.hoisted(() => ({
  /** What the readback does: fail, or answer with the package still listed. */
  readback: 'fail' as 'fail' | 'STILL' | 'GONE',
  /** PowerShell calls so far: 1 is the removal, 2 is the readback. */
  calls: 0,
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

    if (!command.includes('powershell.exe')) return reply(null, 'ok');

    control.calls += 1;
    if (control.calls === 1) return reply(null, ''); // Remove-AppxPackage

    if (control.readback === 'fail') {
      const failed = new Error('Command failed: powershell.exe') as Error & {
        code?: number;
        stderr?: string;
      };
      failed.code = 1;
      failed.stderr = 'Get-AppxPackage : Cannot enumerate the package list.';
      return reply(failed);
    }
    return reply(null, control.readback);
  };

  return { exec: run, execFile: run };
});

describe.skipIf(process.platform !== 'win32')('relectura de la desinstalación UWP', () => {
  beforeEach(() => {
    control.calls = 0;
    control.readback = 'fail';
  });

  it('informa sin verificar cuando la relectura falla', async () => {
    const { executeRealUninstall } = await import('../shared/systemScanner.js');

    const result = await executeRealUninstall({
      isUwp: true,
      packageName: 'Nexus.Test_1.0.0.0_x64__abc123',
    });

    expect(result.messageKey).toBe('hostUwpUninstallUnverified');
    expect(result).toMatchObject({ success: true, verified: false });
    expect(JSON.stringify(result)).not.toContain('uninstalled');
    expect(JSON.stringify(result)).not.toContain('Cannot enumerate');
  });

  it('sigue informando "sigue instalada" cuando la relectura la lista', async () => {
    control.readback = 'STILL';
    const { executeRealUninstall } = await import('../shared/systemScanner.js');

    const result = await executeRealUninstall({
      isUwp: true,
      packageName: 'Nexus.Test_1.0.0.0_x64__abc123',
    });

    expect(result).toMatchObject({ success: false, messageKey: 'hostUwpStillInstalled' });
  });

  it('confirma la desinstalación solo cuando la relectura dice GONE', async () => {
    control.readback = 'GONE';
    const { executeRealUninstall } = await import('../shared/systemScanner.js');

    const result = await executeRealUninstall({
      isUwp: true,
      packageName: 'Nexus.Test_1.0.0.0_x64__abc123',
    });

    expect(result).toMatchObject({ success: true, messageKey: 'hostUwpUninstalled' });
    expect(result).not.toHaveProperty('verified', false);
  });
});

import { describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ execFile: vi.fn() }));

vi.mock('child_process', () => ({ execFile: m.execFile, exec: vi.fn() }));
vi.mock('../shared/powerShellGate.js', () => ({
  runPowerShellSlot: (task: () => Promise<unknown>) => task(),
  POWER_SHELL_PRIORITY: { BACKGROUND: 0, INTERACTIVE: 1 },
}));

const { executeDeepSystemClean } = await import('../shared/systemClean.js');

/** The error `execFile` gives back, with the command line inside the message. */
function failure(stderr: string) {
  return Object.assign(
    new Error('Command failed: powershell.exe -NoProfile -NonInteractive -EncodedCommand PABhAGMA…'),
    { code: 1, killed: false, signal: null, stdout: '', stderr }
  );
}

describe('detalle de una limpieza fallida', () => {
  it('muestra lo que imprimió PowerShell, no el comando', async () => {
    m.execFile.mockImplementation((_file: string, _args: string[], _options: unknown, cb: Function) => {
      cb(failure('Remove-Item : Access is denied.\r\nAt line:1 char:1\r\n'), '', '');
    });

    const result = await executeDeepSystemClean(['user-temp']);

    expect(result.success).toBe(false);
    const text = result.details.join(' ');
    expect(text).toContain('Remove-Item : Access is denied.');
    expect(text).not.toContain('Command failed');
  });

  it('sin salida no repite el comando ni el script en base64', async () => {
    m.execFile.mockImplementation((_file: string, _args: string[], _options: unknown, cb: Function) => {
      cb(failure(''), '', '');
    });

    const result = await executeDeepSystemClean(['user-temp']);

    expect(result.success).toBe(false);
    expect(result.details).toEqual(['Error limpiando temporales: Windows no imprimió un motivo.']);
  });

  it('toma el texto del mensaje cuando PowerShell no usa stderr', async () => {
    m.execFile.mockImplementation((_file: string, _args: string[], _options: unknown, cb: Function) => {
      const err = failure('');
      err.message += '\nRemove-Item : Cannot find path specified.';
      cb(err, '', '');
    });

    const result = await executeDeepSystemClean(['user-temp']);

    expect(result.details.join(' ')).toContain('Remove-Item : Cannot find path specified.');
    expect(result.details.join(' ')).not.toContain('Command failed');
  });
});

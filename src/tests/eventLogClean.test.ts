// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { promisify } from 'node:util';

const m = vi.hoisted(() => ({
  execFile: vi.fn(),
  detectAdmin: vi.fn(),
  runElevated: vi.fn()
}));

vi.mock('child_process', () => ({ execFile: m.execFile, exec: vi.fn() }));
vi.mock('../shared/powerShellGate.js', () => ({
  runPowerShellSlot: (task: () => Promise<unknown>) => task(),
  POWER_SHELL_PRIORITY: { BACKGROUND: 0, INTERACTIVE: 1 }
}));
vi.mock('../shared/privileges.js', () => ({
  detectAdmin: m.detectAdmin,
  runElevated: m.runElevated
}));

// The real `execFile` has a custom promisify that resolves `{ stdout, stderr }`.
// The mock has to keep that shape, or the admin path would read undefined.
(m.execFile as unknown as Record<symbol, unknown>)[promisify.custom] = (...args: unknown[]) =>
  new Promise((resolve, reject) => {
    m.execFile(...args, (err: unknown, stdout: string, stderr: string) => {
      if (err) reject(err);
      else resolve({ stdout, stderr });
    });
  });

const { executeDeepSystemClean, executeEventLogClean, resolveCleanTargets, buildEventLogScript } =
  await import('../shared/systemClean.js');

/** execFile success with the stdout PowerShell would print. */
function execOutput(stdout: string) {
  m.execFile.mockImplementation((_file: string, _args: string[], _options: unknown, cb: Function) => {
    cb(null, stdout, '');
  });
}

/** Decoded PowerShell command passed through -EncodedCommand. */
function decodedScript(args: string[]): string {
  const at = args.indexOf('-EncodedCommand');
  return Buffer.from(args[at + 1], 'base64').toString('utf16le');
}

const ALL_LOGS_CLEARED = JSON.stringify({
  cleared: [
    { log: 'Application', freed: 1024 * 1024 },
    { log: 'System', freed: 2 * 1024 * 1024 },
    { log: 'Security', freed: 0 },
    { log: 'Setup', freed: 0 }
  ],
  failed: []
});

describe('limpieza del registro de eventos', () => {
  beforeEach(() => {
    m.execFile.mockReset();
    m.detectAdmin.mockReset();
    m.runElevated.mockReset();
  });

  it('acepta event-log como objetivo válido', () => {
    expect(resolveCleanTargets(['event-log', 'otro'])).toEqual(['event-log']);
  });

  it('el script borra con wevtutil los registros de la lista fija y mide el archivo .evtx', () => {
    const script = buildEventLogScript();

    expect(script).toContain('wevtutil.exe cl');
    expect(script).toContain("$name + '.evtx'");
    expect(script).not.toContain('Join-Path (Join-Path');
    expect(script).toContain("$logDir = Join-Path $env:SystemRoot 'System32\\winevt\\Logs'");
    expect(script).toContain('Start-Sleep -Milliseconds 150');
    expect(script).toContain('AddSeconds(5)');
    for (const log of ['Application', 'System', 'Security', 'Setup']) {
      expect(script).toContain(`'${log}'`);
    }
    expect(script).toContain('.Length');
  });

  it('pide permisos de administrador y devuelve los MB medidos', async () => {
    m.detectAdmin.mockResolvedValue(false);
    m.runElevated.mockResolvedValue({ stdout: ALL_LOGS_CLEARED, stderr: '' });

    const result = await executeEventLogClean();

    expect(m.runElevated).toHaveBeenCalledTimes(1);
    const [file, args] = m.runElevated.mock.calls[0];
    expect(file).toBe('powershell.exe');
    expect(args).toContain('-EncodedCommand');
    expect(decodedScript(args)).toContain('wevtutil.exe cl');
    expect(m.execFile).not.toHaveBeenCalled();
    expect(result.success).toBe(true);
    expect(result.freedMb).toBe(3);
    expect(result.details.join(' ')).toContain('Application, System, Security, Setup');
    expect(result.target).toBe('event-log');
  });

  it('cuando la app ya es administrador no pide UAC', async () => {
    m.detectAdmin.mockResolvedValue(true);
    execOutput(JSON.stringify({ cleared: [{ log: 'System', freed: 512 * 1024 }], failed: [] }));

    const result = await executeEventLogClean();

    expect(m.runElevated).not.toHaveBeenCalled();
    expect(m.execFile).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
    expect(result.freedMb).toBe(0.5);
  });

  it('informa el motivo cuando se cancela el pedido de administrador', async () => {
    m.detectAdmin.mockResolvedValue(false);
    const canceled = Object.assign(new Error('hostElevationCanceled'), {
      code: 'hostElevationCanceled',
      messageKey: 'hostElevationCanceled'
    });
    m.runElevated.mockRejectedValue(canceled);

    const result = await executeEventLogClean();

    expect(result.success).toBe(false);
    expect(result.freedMb).toBe(0);
    expect(result.details.join(' ')).toContain('permiso de administrador cancelado');
    expect(result.message).toContain('permiso de administrador cancelado');
  });

  it('no declara éxito si un registro no se pudo borrar', async () => {
    m.detectAdmin.mockResolvedValue(true);
    execOutput(
      JSON.stringify({
        cleared: [{ log: 'Application', freed: 1024 * 1024 }],
        failed: [{ log: 'Security', reason: 'Access is denied.' }]
      })
    );

    const result = await executeEventLogClean();

    expect(result.success).toBe(false);
    expect(result.details.join(' ')).toContain('Security');
    expect(result.details.join(' ')).toContain('Access is denied.');
  });

  it('no inventa medición cuando Windows no devuelve la salida esperada', async () => {
    m.detectAdmin.mockResolvedValue(true);
    execOutput('texto que no es JSON');

    const result = await executeEventLogClean();

    expect(result.success).toBe(false);
    expect(result.freedMb).toBe(0);
    expect(result.details.join(' ')).toContain('no devolvió la medición');
  });

  it('al pedir solo event-log devuelve el resultado del registro', async () => {
    m.detectAdmin.mockResolvedValue(true);
    execOutput(ALL_LOGS_CLEARED);

    const result = await executeDeepSystemClean(['event-log']);

    expect(result.success).toBe(true);
    expect(result.freedMb).toBe(3);
    expect(result.parts).toEqual([{ target: 'event-log', success: true, freedMb: 3 }]);
  });

  it('con temporales y event-log, si falla un registro conserva los MB de temporales', async () => {
    m.detectAdmin.mockResolvedValue(true);
    m.execFile.mockImplementation((_file: string, args: string[], _options: unknown, cb: Function) => {
      const script = decodedScript(args);
      const stdout = script.includes('wevtutil.exe cl')
        ? JSON.stringify({
            cleared: [{ log: 'Application', freed: 1024 * 1024 }],
            failed: [{ log: 'Security', reason: 'Access is denied.' }]
          })
        : '120.5';
      cb(null, stdout, '');
    });

    const result = await executeDeepSystemClean(['user-temp', 'event-log']);

    expect(result.success).toBe(false);
    expect(result.freedMb).toBe(120.5);
    expect(result.parts).toEqual([
      { target: 'temp', success: true, freedMb: 120.5 },
      {
        target: 'event-log',
        success: false,
        freedMb: 0,
        message: 'Error limpiando el registro de eventos (Security): Access is denied.'
      }
    ]);
    expect(result.details.join(' ')).toContain('user-temp: %TEMP%');
    expect(result.details.join(' ')).toContain('Access is denied.');
  });

  it('con temporales y event-log, si fallan los temporales conserva los MB del registro', async () => {
    m.detectAdmin.mockResolvedValue(true);
    m.execFile.mockImplementation((_file: string, args: string[], _options: unknown, cb: Function) => {
      const script = decodedScript(args);
      if (script.includes('wevtutil.exe cl')) {
        cb(null, ALL_LOGS_CLEARED, '');
        return;
      }
      const err = Object.assign(new Error('Command failed: powershell.exe'), {
        code: 1,
        killed: false,
        signal: null,
        stdout: '',
        stderr: 'Access is denied.'
      });
      cb(err, '', '');
    });

    const result = await executeDeepSystemClean(['user-temp', 'event-log']);

    expect(result.success).toBe(false);
    expect(result.freedMb).toBe(3);
    const tempPart = result.parts?.[0];
    expect(tempPart).toMatchObject({ target: 'temp', success: false, freedMb: 0 });
    expect(tempPart?.message).toContain('Access is denied');
    expect(result.parts?.[1]).toEqual({ target: 'event-log', success: true, freedMb: 3 });
  });
});

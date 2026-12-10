import { describe, it, expect } from 'vitest';
import {
  parseElevationFromWhoami,
  isPermissionError,
  isElevationCanceled,
  buildElevatedWrapperScript,
  buildElevationLaunch,
  psQuote,
  withPermissionKey,
  permissionDetail,
  waitForConsentPrompt,
  classifyElevationCancel,
} from '../shared/privileges.js';

describe('parseElevationFromWhoami', () => {
  it('detecta el nivel alto por su SID, sin depender del idioma', () => {
    const output = [
      'Nombre del grupo    SID',
      '=================== =============================================',
      'Etiqueta obligatoria\\Nivel obligatorio alto  S-1-16-12288',
    ].join('\n');

    expect(parseElevationFromWhoami(output)).toBe(true);
  });

  it('detecta el nivel de sistema', () => {
    expect(parseElevationFromWhoami('S-1-16-16384  System Mandatory Level')).toBe(true);
  });

  it('un token normal (medio) no está elevado', () => {
    const output = 'Mandatory Label\\Medium Mandatory Level  S-1-16-8192';
    expect(parseElevationFromWhoami(output)).toBe(false);
  });

  it('tolera entradas vacías', () => {
    expect(parseElevationFromWhoami('')).toBe(false);
    expect(parseElevationFromWhoami(undefined)).toBe(false);
  });
});

describe('isPermissionError', () => {
  it('reconoce los mensajes de Windows en inglés y español', () => {
    expect(isPermissionError(new Error('Access is denied.'))).toBe(true);
    expect(isPermissionError('Acceso denegado.')).toBe(true);
    expect(isPermissionError(new Error('Requested registry access is not allowed.'))).toBe(true);
    expect(isPermissionError({ stderr: 'ERROR: Access is denied.' })).toBe(true);
    // sc.exe writes the denial to stdout.
    expect(isPermissionError({ stdout: '[SC] OpenService FAILED 5:\r\n\r\nAccess is denied.' })).toBe(true);
  });

  it('no confunde otros fallos con permisos', () => {
    expect(isPermissionError(new Error('The system cannot find the path specified.'))).toBe(false);
    expect(isPermissionError('winget: package not found')).toBe(false);
  });

  it('reconoce el código 5 aunque el texto venga en otro idioma', () => {
    expect(isPermissionError({ code: 5 })).toBe(true);
    expect(isPermissionError({ code: '5' })).toBe(true);
  });

  it('reconoce el HRESULT de acceso denegado en un Windows no inglés', () => {
    // German PowerShell: the sentence is localized, the HRESULT is not.
    expect(isPermissionError(new Error('Remove-AppxPackage: Vorgang nicht zulässig 0x80070005'))).toBe(true);
    expect(isPermissionError({ stderr: 'HRESULT: 0X80070005 (E_ACCESSDENIED)' })).toBe(true);
  });
});

describe('withPermissionKey', () => {
  it('marca la denegación por texto o por código', () => {
    expect(withPermissionKey(new Error('Access is denied.')).messageKey).toBe('hostElevationDenied');
    expect(withPermissionKey(Object.assign(new Error('boom'), { code: 5 })).messageKey).toBe(
      'hostElevationDenied'
    );
  });

  it('deja intactos los demás errores y las claves que ya venían', () => {
    expect(withPermissionKey(new Error('The system cannot find the path specified.')).messageKey).toBeUndefined();
    const canceled = Object.assign(new Error('canceled'), { messageKey: 'hostElevationCanceled' });
    expect(withPermissionKey(canceled).messageKey).toBe('hostElevationCanceled');
  });
});

describe('permissionDetail', () => {
  it('manda una clave en Windows cuando el fallo es de permisos', async () => {
    const detail = await permissionDetail(
      Object.assign(new Error('Zugriff verweigert.'), { code: 5 }),
      { platform: 'win32' }
    );
    expect(detail).toHaveProperty('key');
    expect(['hostPermissionDenied', 'hostElevationDenied']).toContain((detail as { key: string }).key);
  });

  it('deja el texto del sistema fuera de Windows', async () => {
    expect(await permissionDetail(new Error('Access is denied.'), { platform: 'linux' })).toBe(
      'Access is denied.'
    );
  });

  it('no cambia un fallo que no es de permisos', async () => {
    expect(
      await permissionDetail(new Error('The system cannot find the path specified.'), { platform: 'win32' })
    ).toBe('The system cannot find the path specified.');
  });

  it('conserva la clave que ya traía el error', async () => {
    const canceled = Object.assign(new Error('hostElevationCanceled'), { messageKey: 'hostElevationCanceled' });
    expect(await permissionDetail(canceled, { platform: 'linux' })).toEqual({ key: 'hostElevationCanceled' });
  });

  it('no pisa la clave de una denegación elevada aunque el proceso no esté elevado', async () => {
    const denied = Object.assign(new Error('Access is denied.'), {
      code: 5,
      messageKey: 'hostElevationDenied',
    });
    expect(await permissionDetail(denied, { platform: 'win32' })).toEqual({ key: 'hostElevationDenied' });
  });
});

describe('isElevationCanceled', () => {
  it('reconoce el código 1223 de UAC', () => {
    expect(isElevationCanceled({ code: 1223 })).toBe(true);
    expect(isElevationCanceled('The operation was canceled by the user.')).toBe(true);
    expect(isElevationCanceled('La operación se canceló por el usuario.')).toBe(true);
  });

  it('no trata otros errores como cancelación', () => {
    expect(isElevationCanceled('Access is denied')).toBe(false);
  });
});

describe('waitForConsentPrompt', () => {
  it('espera a que se cierre el aviso de Windows y no lanza nada', async () => {
    let calls = 0;
    let time = 0;

    await waitForConsentPrompt({
      isOpen: async () => {
        calls += 1;
        return calls < 3;
      },
      timeoutMs: 10000,
      pollMs: 100,
      sleep: async (ms) => {
        time += ms;
      },
      now: () => time,
    });

    // Two answers "open" and the third "closed": it waited exactly twice.
    expect(calls).toBe(3);
    expect(time).toBe(200);
  });

  it('corta la espera cuando un aviso no se cierra nunca', async () => {
    let time = 0;

    await waitForConsentPrompt({
      isOpen: async () => true,
      timeoutMs: 1000,
      pollMs: 100,
      sleep: async (ms) => {
        time += ms;
      },
      now: () => time,
    });

    expect(time).toBe(1000);
  });
});

describe('classifyElevationCancel', () => {
  it('distingue el aviso abierto del cierre inmediato y del rechazo real', () => {
    // Windows refused a second request because a prompt was on screen.
    expect(classifyElevationCancel({ promptOpen: true, promptSeen: true })).toBe('hostElevationPromptBusy');
    // The prompt never appeared: nobody could have canceled it.
    expect(classifyElevationCancel({ promptOpen: false, promptSeen: false })).toBe('hostElevationPromptClosed');
    // The prompt appeared and the user closed it without approving.
    expect(classifyElevationCancel({ promptOpen: false, promptSeen: true })).toBe('hostElevationCanceled');
  });
});

describe('buildElevatedWrapperScript', () => {
  it('cita el ejecutable y cada argumento', () => {
    const script = buildElevatedWrapperScript({
      file: 'C:\\Windows\\System32\\reg.exe',
      args: ['add', 'HKLM\\Software\\X', '/v', 'Valor', '/d', 'con espacio'],
      outFile: 'C:\\Temp\\out.txt',
      codeFile: 'C:\\Temp\\code.txt',
    });

    expect(script).toContain("& 'C:\\Windows\\System32\\reg.exe'");
    expect(script).toContain("'con espacio'");
    expect(script).toContain('$LASTEXITCODE');
    expect(script).toContain("Out-File -FilePath 'C:\\Temp\\out.txt'");
  });

  it('escapa las comillas simples', () => {
    expect(psQuote("O'Brien")).toBe("'O''Brien'");
  });
});

describe('buildElevationLaunch', () => {
  it('lanza el script con RunAs y espera el resultado', () => {
    const launch = buildElevationLaunch('C:\\Temp\\nexus\\run.ps1');

    expect(launch.file).toBe('powershell.exe');
    const command = launch.args.join(' ');
    expect(command).toContain('-Verb RunAs');
    expect(command).toContain('-Wait');
    expect(command).toContain("'C:\\Temp\\nexus\\run.ps1'");
    // `exit` must start a new statement, or Start-Process takes it as an argument.
    expect(launch.args[3]).toMatch(/-WindowStyle Hidden\s*\n\s*exit \$p\.ExitCode/);
  });

  it('devuelve 1223 si el usuario rechaza el aviso', () => {
    expect(buildElevationLaunch('x.ps1').args.join(' ')).toContain('exit 1223');
  });
});

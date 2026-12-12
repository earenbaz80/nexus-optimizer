import { describe, expect, it } from 'vitest';
import { errorDetail } from '../shared/errorDetail.js';

const wrapper = 'Command failed: powershell.exe -NoProfile -File "C:\\Temp\\nexus-ps-1.ps1"';

describe('errorDetail', () => {
  it('muestra lo que Windows imprimió en vez del comando que falló', () => {
    const err = Object.assign(new Error(wrapper), {
      code: 1,
      stderr: 'Set-Service : No se encuentra el servicio «NexusTest».',
    });

    expect(errorDetail(err)).toBe('Set-Service : No se encuentra el servicio «NexusTest».');
  });

  it('lee el motivo del mensaje cuando PowerShell no usa stderr', () => {
    const err = Object.assign(
      new Error(`${wrapper}\nSet-Service : No se encuentra el servicio «NexusTest».\r\nAt line:1 char:1`),
      { code: 1, stderr: '' }
    );

    expect(errorDetail(err)).toBe('Set-Service : No se encuentra el servicio «NexusTest».');
  });

  it('limpia el comando de una herramienta nativa', () => {
    const err = Object.assign(
      new Error('Command failed: reg.exe delete HKLM\\X /v Y /f\nERROR: The system was unable to find the specified registry key or value.\r\n'),
      { code: 1, stderr: '' }
    );

    expect(errorDetail(err)).toBe(
      'ERROR: The system was unable to find the specified registry key or value.'
    );
  });

  it('manda una clave cuando no hay motivo y el comando no terminó', () => {
    const err = Object.assign(new Error(wrapper), { killed: true, signal: 'SIGTERM' });

    expect(errorDetail(err)).toEqual({ key: 'hostCommandTimeout' });
  });

  it('deja el texto de un error que no viene de PowerShell', () => {
    expect(errorDetail(new Error('The system cannot find the path specified.'))).toBe(
      'The system cannot find the path specified.'
    );
  });

  it('respeta la clave que ya trae el error', () => {
    const err = Object.assign(new Error(wrapper), {
      messageKey: 'hostPermissionDenied',
      messageParams: { name: 'x' },
    });

    expect(errorDetail(err)).toEqual({ key: 'hostPermissionDenied', params: { name: 'x' } });
  });
});

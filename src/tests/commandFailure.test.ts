import { describe, expect, it } from 'vitest';
import { commandFailure } from '../shared/commandFailure.js';

describe('commandFailure', () => {
  it('reconoce un tiempo agotado y guarda lo que Windows imprimió', () => {
    const err = Object.assign(
      new Error('Command failed: powershell.exe -NoProfile -File "C:\\Temp\\nexus-ps-1.ps1"'),
      {
        killed: true,
        signal: 'SIGTERM',
        stderr: 'Remove-AppxPackage : Deployment failed with HRESULT: 0x80073CF1\nAt line:1 char:1\n',
      }
    );

    expect(commandFailure(err)).toEqual({
      timedOut: true,
      reason: 'Remove-AppxPackage : Deployment failed with HRESULT: 0x80073CF1',
    });
  });

  it('lee el motivo que Node deja dentro del mensaje de una herramienta nativa', () => {
    const err = Object.assign(
      new Error('Command failed: taskkill /PID 999999 /F\nERROR: The process "999999" not found.\r\n'),
      { code: 128, stderr: '' }
    );

    expect(commandFailure(err)).toEqual({
      timedOut: false,
      reason: 'ERROR: The process "999999" not found.',
    });
  });

  it('lee el motivo que Node deja dentro del mensaje', () => {
    const err = Object.assign(
      new Error(
        'Command failed: powershell.exe -NoProfile -Command "Get-Service -Name NexusNoExiste"\nGet-Service : Cannot find any service with service name \'NexusNoExiste\'.\r\nAt line:1 char:1\r\n'
      ),
      { code: 1, stderr: '' }
    );

    expect(commandFailure(err)).toEqual({
      timedOut: false,
      reason: "Get-Service : Cannot find any service with service name 'NexusNoExiste'.",
    });
  });

  it('salta el banner de pnputil y muestra el motivo completo', () => {
    const err = Object.assign(new Error('Command failed: pnputil /scan-devices\n'), {
      code: 5,
      stdout: 'Microsoft PnP Utility\r\n\r\nFailed to scan for devices.\r\nAccess is denied.\r\n\r\n',
    });

    expect(commandFailure(err)).toEqual({
      timedOut: false,
      reason: 'Failed to scan for devices. Access is denied.',
    });
  });

  it('lee el motivo de netsh desde la salida', () => {
    const err = Object.assign(new Error('Command failed: netsh interface ip set dns\n'), {
      code: 1,
      stdout: 'The filename, directory name, or volume label syntax is incorrect.\r\n\r\n\r\n',
    });

    expect(commandFailure(err).reason).toBe(
      'The filename, directory name, or volume label syntax is incorrect.'
    );
  });

  it('no llama tiempo agotado a una salida distinta de cero', () => {
    const err = Object.assign(new Error('Command failed'), {
      code: 1,
      stderr: '\nAccess is denied.\n',
    });

    expect(commandFailure(err)).toEqual({ timedOut: false, reason: 'Access is denied.' });
  });

  it('sin salida no inventa un motivo', () => {
    expect(commandFailure(Object.assign(new Error('Command failed'), { code: 5 }))).toEqual({
      timedOut: false,
      reason: '',
    });
    expect(commandFailure(undefined)).toEqual({ timedOut: false, reason: '' });
  });

  it('recorta un bloque largo a una sola línea', () => {
    const err = { stderr: `x ${'y'.repeat(400)}` };

    const { reason } = commandFailure(err);

    expect(reason).not.toContain('\n');
    expect(reason.length).toBeLessThanOrEqual(240);
  });
});

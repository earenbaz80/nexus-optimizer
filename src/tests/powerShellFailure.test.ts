import { describe, expect, it } from 'vitest';
import { powerShellFailure } from '../shared/powerShellFailure.js';

describe('powerShellFailure', () => {
  it('reconoce un tiempo agotado y guarda lo que Windows imprimió', () => {
    const err = Object.assign(
      new Error('Command failed: powershell.exe -NoProfile -File "C:\\Temp\\nexus-ps-1.ps1"'),
      {
        killed: true,
        signal: 'SIGTERM',
        stderr: 'Remove-AppxPackage : Deployment failed with HRESULT: 0x80073CF1\nAt line:1 char:1\n',
      }
    );

    expect(powerShellFailure(err)).toEqual({
      timedOut: true,
      reason: 'Remove-AppxPackage : Deployment failed with HRESULT: 0x80073CF1',
    });
  });

  it('lee el motivo que Node deja dentro del mensaje', () => {
    const err = Object.assign(
      new Error(
        'Command failed: powershell.exe -NoProfile -Command "Get-Service -Name NexusNoExiste"\nGet-Service : Cannot find any service with service name \'NexusNoExiste\'.\r\nAt line:1 char:1\r\n'
      ),
      { code: 1, stderr: '' }
    );

    expect(powerShellFailure(err)).toEqual({
      timedOut: false,
      reason: "Get-Service : Cannot find any service with service name 'NexusNoExiste'.",
    });
  });

  it('no llama tiempo agotado a una salida distinta de cero', () => {
    const err = Object.assign(new Error('Command failed'), {
      code: 1,
      stderr: '\nAccess is denied.\n',
    });

    expect(powerShellFailure(err)).toEqual({ timedOut: false, reason: 'Access is denied.' });
  });

  it('sin salida no inventa un motivo', () => {
    expect(powerShellFailure(Object.assign(new Error('Command failed'), { code: 5 }))).toEqual({
      timedOut: false,
      reason: '',
    });
    expect(powerShellFailure(undefined)).toEqual({ timedOut: false, reason: '' });
  });

  it('recorta un bloque largo a una sola línea', () => {
    const err = { stderr: `x ${'y'.repeat(400)}` };

    const { reason } = powerShellFailure(err);

    expect(reason).not.toContain('\n');
    expect(reason.length).toBeLessThanOrEqual(240);
  });
});

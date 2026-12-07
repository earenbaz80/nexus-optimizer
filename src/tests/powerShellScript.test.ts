// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { wrapPowerShellScript } from '../shared/powerShellScript.js';

describe('wrapPowerShellScript', () => {
  it('convierte errores de cmdlet en terminantes', () => {
    const wrapped = wrapPowerShellScript('Set-ItemProperty -Path HKCU:\\X -Name Y -Value 1');

    expect(wrapped).toContain("$ErrorActionPreference = 'Stop'");
    expect(wrapped).toContain('catch');
    expect(wrapped).toContain('exit 1');
  });

  it('propaga el código de salida de un comando nativo', () => {
    const wrapped = wrapPowerShellScript('reg add "HKLM\\X" /v Y /d 1 /f');

    expect(wrapped).toContain('$LASTEXITCODE');
    expect(wrapped).toContain('exit $LASTEXITCODE');
  });

  it('devuelve vacío para un script vacío', () => {
    expect(wrapPowerShellScript('')).toBe('');
    expect(wrapPowerShellScript('   ')).toBe('');
  });

  // End-to-end con PowerShell real: comandos inocuos, sin tocar el sistema.
  it.skipIf(process.platform !== 'win32')(
    'un comando que falla adentro termina con código distinto de cero',
    async () => {
      const file = path.join(os.tmpdir(), `nexus-wrap-fail-${Date.now()}.ps1`);
      fs.writeFileSync(file, wrapPowerShellScript('& cmd.exe /c exit 3'), 'utf8');
      try {
        // execFile llama al callback con error cuando el código no es 0.
        const exitCode = await new Promise<number>((resolve) => {
          execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], (error) => {
            resolve(error ? (error as { code?: number }).code ?? -1 : 0);
          });
        });
        expect(exitCode).toBe(3);
      } finally {
        try { fs.unlinkSync(file); } catch { /* ignore */ }
      }
    }
  );

  it.skipIf(process.platform !== 'win32')(
    'un comando que funciona termina en cero',
    async () => {
      const file = path.join(os.tmpdir(), `nexus-wrap-ok-${Date.now()}.ps1`);
      fs.writeFileSync(file, wrapPowerShellScript('& cmd.exe /c exit 0'), 'utf8');
      try {
        const exitCode = await new Promise<number>((resolve) => {
          execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], (error) => {
            resolve(error ? (error as { code?: number }).code ?? -1 : 0);
          });
        });
        expect(exitCode).toBe(0);
      } finally {
        try { fs.unlinkSync(file); } catch { /* ignore */ }
      }
    }
  );
});

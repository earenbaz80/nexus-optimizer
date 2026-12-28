// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  POWER_SHELL_SCRIPT_BOM,
  cleanupPowerShellScripts,
  removePowerShellScript,
  sweepStalePowerShellScripts,
  wrapPowerShellScript,
  writePowerShellScript
} from '../shared/powerShellScript.js';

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
  // El arranque de Windows PowerShell en el CI midió hasta 6,7 s en otros
  // tests; estos llevan el mismo margen de 60 s.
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
    },
    60000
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
    },
    60000
  );
});

describe('writePowerShellScript', () => {
  it('escribe el .ps1 en UTF-8 con BOM, para que PowerShell no lo lea como ANSI', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-test-bom-'));
    const file = path.join(dir, 'restore.ps1');
    try {
      writePowerShellScript(
        file,
        "$items = [System.IO.File]::ReadAllLines('C:\\Users\\José\\Temp\\list.txt')"
      );

      const bytes = fs.readFileSync(file);
      // 0xEF 0xBB 0xBF: sin estos bytes, Windows PowerShell 5.1 lee ANSI y la
      // ruta con tilde llega corrupta.
      expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect(bytes.subarray(3).toString('utf8')).toContain('José');
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('deja el .ps1 temporal borrado y no se queja si ya no está', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-test-sweep-'));
    const file = path.join(dir, 'nexus-ps-1-abc.ps1');
    try {
      writePowerShellScript(file, 'exit 0');

      expect(removePowerShellScript(file)).toBe(true);
      expect(fs.existsSync(file)).toBe(false);
      // A second call has nothing to delete: that is still a clean result.
      expect(removePowerShellScript(file)).toBe(true);
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('borra los .ps1 viejos que dejó una corrida cortada y respeta el resto', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-test-sweep-'));
    const old = Date.now() - 60 * 60 * 1000;
    const stale = path.join(dir, 'nexus-ps-1000-abc.ps1');
    const fresh = path.join(dir, 'nexus-ps-2000-def.ps1');
    const foreign = path.join(dir, 'otra-cosa.ps1');
    try {
      for (const file of [stale, fresh, foreign]) writePowerShellScript(file, 'exit 0');
      fs.utimesSync(stale, new Date(old), new Date(old));
      fs.utimesSync(foreign, new Date(old), new Date(old));

      const removed = sweepStalePowerShellScripts({ dir, maxAgeMs: 10 * 60 * 1000 });

      expect(removed).toBe(1);
      expect(fs.existsSync(stale)).toBe(false);
      expect(fs.existsSync(fresh)).toBe(true);
      // Not this app's name: it is never touched.
      expect(fs.existsSync(foreign)).toBe(true);
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('acepta un script vacío y deja solo el BOM', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-test-bom-'));
    const file = path.join(dir, 'empty.ps1');
    try {
      writePowerShellScript(file, '');
      expect(fs.readFileSync(file).toString('utf8')).toBe(POWER_SHELL_SCRIPT_BOM);
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  it('borra al cerrar los scripts registrados que siguen en disco', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-test-close-'));
    const first = path.join(dir, 'nexus-ps-3000-abc.ps1');
    const second = path.join(dir, 'nexus-tweak-4000.ps1');
    try {
      writePowerShellScript(first, 'exit 0');
      writePowerShellScript(second, 'exit 0');
      expect(cleanupPowerShellScripts()).toBeGreaterThanOrEqual(2);
      expect(fs.existsSync(first)).toBe(false);
      expect(fs.existsSync(second)).toBe(false);
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });
});

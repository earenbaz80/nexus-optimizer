import { describe, it, expect } from 'vitest';
import { execFile } from 'child_process';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { buildStoreAppsScript } from '../shared/systemScanner.js';

function runPowerShell(script: string) {
  const file = path.join(os.tmpdir(), `nexus-store-test-${Date.now()}-${Math.random().toString(16).slice(2)}.ps1`);
  fs.writeFileSync(file, script, 'utf8');
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file],
      { timeout: 60000 },
      (error, stdout, stderr) => {
        try { fs.unlinkSync(file); } catch { /* ignore */ }
        resolve({ code: error ? ((error as { code?: number }).code ?? -1) : 0, stdout, stderr });
      }
    );
  });
}

describe('buildStoreAppsScript', () => {
  it('pide -AllUsers solo cuando la app está elevada', () => {
    expect(buildStoreAppsScript()).toContain('$readAll = $false');
    expect(buildStoreAppsScript({ allUsers: false })).toContain('$readAll = $false');
    expect(buildStoreAppsScript({ allUsers: true })).toContain('$readAll = $true');
    // La consulta global nunca corre fuera del bloque que la habilita.
    const script = buildStoreAppsScript({ allUsers: true });
    expect(script.indexOf('if ($readAll) {')).toBeLessThan(script.indexOf('Get-AppxPackage -AllUsers'));
  });

  it('sin elevación lee igual los paquetes del usuario actual', () => {
    const script = buildStoreAppsScript();
    // La lectura no puede quedar vacía porque el alcance sea el del usuario.
    expect(script).toContain('$readAll = $false');
    expect(script).toContain('Get-AppxPackage -ErrorAction Stop');
  });

  it('si -AllUsers se niega, repite la consulta sin el alcance global', () => {
    const script = buildStoreAppsScript({ allUsers: true });
    expect(script).toContain('catch { $packages = @(); $readAll = $false }');
    expect(script).toContain('if (-not $readAll) {');
  });

  it('si la consulta del usuario también falla, informa el fallo en vez de lista vacía', () => {
    const script = buildStoreAppsScript({ allUsers: true });
    expect(script).toContain('catch { $packages = @(); $failed = $true;');
    expect(script).toContain('ok = $false; reason = $reason');
  });

  it.skipIf(process.platform !== 'win32')(
    'sin elevación devuelve paquetes reales en JSON',
    async () => {
      const result = await runPowerShell(buildStoreAppsScript());
      expect(result.code).toBe(0);

      const parsed = JSON.parse(result.stdout.trim().split(/\r?\n/).pop() || '{}');
      expect(parsed.ok).toBe(true);
      const rows = parsed.apps;
      expect(Array.isArray(rows)).toBe(true);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.isUwp).toBe(true);
        expect(String(row.packageName)).toContain('.');
        // Un segmento numérico no se usa como nombre visible.
        expect(String(row.name)).not.toMatch(/^\d+ \(Windows Store App\)$/);
      }
      const names = rows.map((row: any) => String(row.name).toLowerCase());
      expect(new Set(names).size).toBe(rows.length);
      const packages = rows.map((row: any) => String(row.packageName));
      expect(new Set(packages).size).toBe(rows.length);
    },
    90000
  );
});

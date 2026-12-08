// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { TWEAKS } from '../shared/tweaks.js';
import { wrapPowerShellScript } from '../shared/powerShellScript.js';

/**
 * wu-pause-updates escribía `/f` como dato: `reg add … /d "" /f` se parsea mal
 * (PowerShell descarta el argumento vacío y `reg` toma `/f` como valor), así que
 * el tweak "pausaba" las actualizaciones con una cadena basura.
 *
 * El test ejecuta el script real del catálogo contra una clave temporal en HKCU:
 * misma forma que el apply, sin tocar HKLM ni el equipo.
 */

const REAL_KEY = 'HKLM:\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings';
const TEST_KEY = 'HKCU:\\Software\\NexusOptimizerTest\\TweakCatalog';
const VALUES = [
  'PauseFeatureUpdatesStartTime',
  'PauseFeatureUpdatesEndTime',
  'PauseQualityUpdatesStartTime',
  'PauseQualityUpdatesEndTime',
  'PauseUpdatesExpiryTime'
];

const PAUSE_TWEAK = TWEAKS.find((tweak) => (tweak as { id?: string }).id === 'wu-pause-updates') as
  | { id: string; applyScript?: unknown }
  | undefined;

const READ_VALUES = [
  `$k = Get-Item '${TEST_KEY}'`,
  '$out = [ordered]@{}',
  `foreach ($n in @('${VALUES.join("','")}')) {`,
  "  $val = $k.GetValue($n, 'NEXUS_MISSINGVALUE')",
  "  if ($val -is [string] -and $val -eq 'NEXUS_MISSINGVALUE') {",
  "    $out[$n] = 'MISSING'",
  '  } else {',
  "    $out[$n] = ([string]$k.GetValueKind($n)) + '|' + ([string]$val).Length + '|' + [string]$val",
  '  }',
  '}',
  '$out | ConvertTo-Json -Compress',
].join('\r\n');

function runPowerShell(script: string, tag: string) {
  const file = path.join(os.tmpdir(), `nexus-${tag}-${Date.now()}-${Math.random().toString(16).slice(2)}.ps1`);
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

describe('wu-pause-updates: pausa real de 35 días', () => {
  it('el catálogo ya no usa `reg add … /d "" /f`', () => {
    expect(PAUSE_TWEAK).toBeDefined();
    expect(String(PAUSE_TWEAK!.applyScript)).not.toContain('/d ""');
  });

  it.skipIf(process.platform !== 'win32')(
    'escribe fechas ISO de inicio y fin separadas por 35 días',
    async () => {
      const script = String(PAUSE_TWEAK!.applyScript).split(REAL_KEY).join(TEST_KEY);
      // Nunca contra HKLM: si la sustitución no aplicó, el test se planta.
      expect(script).not.toContain('HKLM:');
      expect(script).toContain(TEST_KEY);

      const prepare = await runPowerShell(`New-Item -Path '${TEST_KEY}' -Force | Out-Null`, 'catalog-prep');
      expect(prepare.code).toBe(0);

      try {
        const applied = await runPowerShell(wrapPowerShellScript(script), 'catalog-apply');
        expect(applied.code).toBe(0);
        expect(applied.stderr).toBe('');

        const read = await runPowerShell(READ_VALUES, 'catalog-read');
        expect(read.code).toBe(0);
        const printed = JSON.parse(read.stdout.trim().split(/\r?\n/).pop() || '{}');

        const valueOf = (name: string): string => {
          const [kind, , value] = String(printed[name]).split('|');
          expect(kind).toBe('String');
          expect(value).not.toContain('/f');
          return value;
        };

        for (const name of VALUES) {
          expect(Number.isFinite(Date.parse(valueOf(name))), `${name} debe ser una fecha ISO`).toBe(true);
        }

        const start = Date.parse(valueOf('PauseFeatureUpdatesStartTime'));
        const end = Date.parse(valueOf('PauseFeatureUpdatesEndTime'));
        expect(Math.round((end - start) / 86_400_000)).toBe(35);
      } finally {
        await runPowerShell(
          "Remove-Item -Path 'HKCU:\\Software\\NexusOptimizerTest' -Recurse -Force -ErrorAction SilentlyContinue",
          'catalog-clean'
        );
      }
    },
    60000
  );
});

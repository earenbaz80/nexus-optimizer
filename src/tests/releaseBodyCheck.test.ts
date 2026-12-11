// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compare } from '../../scripts/check-release-bodies';

/**
 * Feeds `compare` releases built here, so the checks on the table run without
 * the network and without touching a published release.
 */

const PORTABLE = 'Nexus.Optimizer.1.0.0.exe';
const SETUP = 'Nexus.Optimizer.Setup.1.0.0.exe';
const SUMS = 'SHA256SUMS.txt';
const SHOT = '01-inicio.png';
const HASH = 'a'.repeat(64);

function tableRow(name: string): string {
  return `| \`${name}\` | 1.000 bytes | \`${HASH}\` |`;
}

/** A release with `rows` in its table and one asset per row, unless a name is left out. */
function release(rows: string[], assets: string[] = rows) {
  const body = [
    'Versión 1.0.0 de Nexus Optimizer para Windows 10 u 11, 64 bits.',
    '',
    '## Archivos adjuntos',
    '',
    '| Archivo | Tamaño | SHA-256 |',
    '|---|---|---|',
    ...rows.map(tableRow),
    '',
    '## Cambios',
    '',
    '- Agrega el filtro de commits',
    '',
    '## Cómo verificar los checksums',
    '',
    'Bajá `SHA256SUMS.txt` junto con el `.exe` que vas a usar.',
    '',
    '## Requisitos',
    '',
    'Windows 10 u 11, 64 bits.'
  ].join('\n');

  return {
    tag_name: 'v1.0.0',
    name: 'v1.0.0',
    body,
    assets: assets.map((name) => ({ name, size: 1024 }))
  };
}

const model = release([PORTABLE, SETUP, SUMS]);

describe('control del cuerpo del release', () => {
  it('acepta el orden del workflow: los .exe, los checksums y el resto', () => {
    expect(compare(release([PORTABLE, SETUP, SUMS, SHOT]), model)).toEqual([]);
  });

  it('marca el SHA256SUMS.txt antes de los .exe', () => {
    const problems = compare(release([SUMS, PORTABLE, SETUP]), model);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('orden de las filas');
  });

  it('marca una captura antes de los .exe', () => {
    const problems = compare(release([SHOT, PORTABLE, SETUP, SUMS]), model);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('orden de las filas');
  });

  it('marca una fila repetida', () => {
    const problems = compare(release([PORTABLE, PORTABLE, SETUP, SUMS]), model);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('filas repetidas');
    expect(problems[0]).toContain(PORTABLE);
  });

  it('marca un release sin SHA256SUMS.txt', () => {
    const problems = compare(release([PORTABLE, SETUP, SHOT]), model);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`el release no tiene ${SUMS}`);
  });
});

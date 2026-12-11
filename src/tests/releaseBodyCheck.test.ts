// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compare, published, sizeText } from '../../scripts/check-release-bodies';

/**
 * Feeds `compare` releases built here, so the checks on the table run without
 * the network and without touching a published release.
 */

const PORTABLE = 'Nexus.Optimizer.1.0.0.exe';
const SETUP = 'Nexus.Optimizer.Setup.1.0.0.exe';
const SUMS = 'SHA256SUMS.txt';
const SHOT = '01-inicio.png';
const HASH = 'a'.repeat(64);
const SIZE = 1024;
// A real installer size, over 1 MiB, so the row carries the MiB in brackets.
const BIG = 131_721_455;
const BIG_TEXT = '131.721.455 bytes (125,6 MiB)';

type Options = {
  /** Hash the rows show, when it differs from the one the files carry. */
  hash?: string;
  /** Size text the rows show, when it differs from the real one. */
  size?: string;
  /** Size of the files the release holds. */
  fileSize?: number;
  /** Digest the files carry. `null` is a file GitHub computed none for. */
  digest?: string | null;
  /** Title of the release, when it differs from the one the workflow writes. */
  title?: string;
  /** Tag of the release, when it is not v1.0.0. */
  tag?: string;
};

/**
 * A release with `rows` in its table and one asset per row, unless a name is
 * left out. The files carry the size and digest the rows show, unless an
 * option breaks one of them.
 */
function release(rows: string[], assets: string[] = rows, options: Options = {}) {
  const tag = options.tag ?? 'v1.0.0';
  const version = tag.replace(/^v/, '');
  const hash = options.hash ?? HASH;
  const size = options.size ?? '1.024 bytes';
  const fileSize = options.fileSize ?? SIZE;
  const digest = options.digest === undefined ? `sha256:${HASH}` : options.digest;

  const body = [
    `Versión ${version} de Nexus Optimizer para Windows 10 u 11, 64 bits.`,
    '',
    '## Archivos adjuntos',
    '',
    '| Archivo | Tamaño | SHA-256 |',
    '|---|---|---|',
    ...rows.map((name) => `| \`${name}\` | ${size} | \`${hash}\` |`),
    '',
    '## Cambios',
    '',
    '- Agrega el filtro de commits',
    '',
    '## Cómo verificar los checksums',
    '',
    'Bajá `SHA256SUMS.txt` junto con el `.exe` que vas a usar.',
    // The real section names the setup file, so the version appears in the text
    // the control makes generic: a tag the substitution misses shows up here.
    `get-filehash -Algorithm SHA256 -LiteralPath "Nexus.Optimizer.Setup.${version}.exe"`,
    '',
    '## Requisitos',
    '',
    'Windows 10 u 11, 64 bits.'
  ].join('\n');

  return {
    tag_name: tag,
    name: options.title ?? `Nexus Optimizer ${version}`,
    body,
    assets: assets.map((name) => ({ name, size: fileSize, digest }))
  };
}

const model = release([PORTABLE, SETUP, SUMS]);

describe('tamaño de una fila', () => {
  it('escribe bytes solos abajo de 1 MiB', () => {
    expect(sizeText(1024)).toBe('1.024 bytes');
    expect(sizeText(190)).toBe('190 bytes');
  });

  it('agrega el MiB desde 1 MiB', () => {
    expect(sizeText(BIG)).toBe(BIG_TEXT);
  });

  it('deja en bytes solos el tamaño justo abajo de 1 MiB', () => {
    expect(sizeText(1_048_575)).toBe('1.048.575 bytes');
    expect(sizeText(999_999)).toBe('999.999 bytes');
  });

  it('agrupa el MiB desde 1.000 MiB, como PowerShell', () => {
    expect(sizeText(1_048_576)).toBe('1.048.576 bytes (1,0 MiB)');
    expect(sizeText(1_048_576_000)).toBe('1.048.576.000 bytes (1.000,0 MiB)');
    expect(sizeText(1_572_864_000)).toBe('1.572.864.000 bytes (1.500,0 MiB)');
  });
});

describe('control del cuerpo del release', () => {
  it('acepta el orden del workflow: los .exe, los checksums y el resto', () => {
    expect(compare(release([PORTABLE, SETUP, SUMS, SHOT]), model)).toEqual({ problems: [], notes: [] });
  });

  it('acepta una versión con sufijo en el título', () => {
    expect(compare(release([PORTABLE, SETUP, SUMS], undefined, { tag: 'v1.2.0-beta' }), model).problems).toEqual([]);
  });

  it('acepta una versión con metadata de build en el título', () => {
    expect(compare(release([PORTABLE, SETUP, SUMS], undefined, { tag: 'v1.2.0+meta' }), model).problems).toEqual([]);
  });

  it('dice «sin título» cuando el nombre está vacío', () => {
    const problems = compare(release([PORTABLE, SETUP, SUMS], undefined, { title: '' }), model).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('sin título');
  });

  it('descarta los drafts y completa el texto nulo al cargar', () => {
    const loaded = published([
      { tag_name: 'v9.0.0', name: null, body: null, draft: true, assets: [] },
      { tag_name: 'v1.0.0', name: null, body: null, assets: [] }
    ]);
    expect(loaded).toEqual([{ tag_name: 'v1.0.0', name: '', body: '', assets: [] }]);
    expect(() => compare(loaded[0], model)).not.toThrow();
  });

  it('marca un título que no es «Nexus Optimizer» y la versión', () => {
    const { problems } = compare(release([PORTABLE, SETUP, SUMS], undefined, { title: 'Nexus Optimizer beta' }), model);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('título');
    expect(problems[0]).toContain('Nexus Optimizer 1.0.0');
  });

  it('acepta un .EXE en mayúsculas, como el workflow de Windows', () => {
    const upper = 'Nexus.Optimizer.1.0.0.EXE';
    expect(compare(release([upper, SETUP, SUMS]), model).problems).toEqual([]);
  });

  it('marca el SHA256SUMS.txt antes de los .exe', () => {
    const problems = compare(release([SUMS, PORTABLE, SETUP]), model).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('orden de las filas');
  });

  it('marca una captura antes de los .exe', () => {
    const problems = compare(release([SHOT, PORTABLE, SETUP, SUMS]), model).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('orden de las filas');
  });

  it('marca una fila repetida', () => {
    const problems = compare(release([PORTABLE, PORTABLE, SETUP, SUMS]), model).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('filas repetidas');
    expect(problems[0]).toContain(PORTABLE);
  });

  it('marca una fila con un hash viejo', () => {
    const problems = compare(release([PORTABLE, SETUP, SUMS], undefined, { hash: 'b'.repeat(64) }), model).problems;
    expect(problems).toHaveLength(3);
    for (const problem of problems) expect(problem).toContain('la fila dice');
  });

  it('marca una fila con un tamaño en bytes viejo', () => {
    const problems = compare(release([PORTABLE, SETUP, SUMS], undefined, { size: '999 bytes' }), model).problems;
    expect(problems).toHaveLength(3);
    for (const problem of problems) expect(problem).toContain('el archivo tiene 1.024 bytes');
  });

  it('marca los bytes correctos con el MiB equivocado', () => {
    const problems = compare(
      release([PORTABLE, SETUP, SUMS], undefined, { size: '131.721.455 bytes (9,9 MiB)', fileSize: BIG }),
      model
    ).problems;
    expect(problems).toHaveLength(3);
    for (const problem of problems) expect(problem).toContain(`el archivo tiene ${BIG_TEXT}`);
  });

  it('marca una fila a la que le falta el MiB', () => {
    const problems = compare(
      release([PORTABLE, SETUP, SUMS], undefined, { size: '131.721.455 bytes', fileSize: BIG }),
      model
    ).problems;
    expect(problems).toHaveLength(3);
    for (const problem of problems) expect(problem).toContain(`el archivo tiene ${BIG_TEXT}`);
  });

  it('acepta un instalador de más de 1 GB con el MiB agrupado', () => {
    const big = 1_572_864_000;
    const body = release([PORTABLE, SETUP, SUMS], undefined, {
      size: '1.572.864.000 bytes (1.500,0 MiB)',
      fileSize: big
    });
    expect(compare(body, model)).toEqual({ problems: [], notes: [] });
  });

  it('marca un release con un solo .exe', () => {
    const problems = compare(release([PORTABLE, SUMS, SHOT]), model).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('instaladores .exe: 1');
  });

  it('muestra las notas aunque el release tenga problemas', () => {
    const { problems, notes } = compare(
      release([PORTABLE, SETUP, SUMS], undefined, { size: '999 bytes', digest: null }),
      model
    );
    expect(problems).toHaveLength(3);
    expect(notes).toHaveLength(3);
  });

  it('marca un release sin SHA256SUMS.txt', () => {
    const problems = compare(release([PORTABLE, SETUP, SHOT]), model).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`el release no tiene ${SUMS}`);
  });

  it('anota el hash que no se puede comparar cuando el archivo no tiene digest', () => {
    const { problems, notes } = compare(release([PORTABLE, SETUP, SUMS], undefined, { digest: null }), model);
    expect(problems).toEqual([]);
    expect(notes).toHaveLength(3);
    for (const note of notes) expect(note).toContain('no publica digest');
  });

  it('informa una sola vez la fila rota por un nombre con tubería', () => {
    const broken = 'a|b.exe';
    const problems = compare(release([broken, PORTABLE, SETUP, SUMS]), model).problems;
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('columnas');
    expect(problems[1]).toContain(`archivos sin fila: ${broken}`);
  });
});

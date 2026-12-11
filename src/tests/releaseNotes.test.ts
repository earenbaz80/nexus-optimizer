// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compare, sizeText } from '../../scripts/check-release-bodies';

/**
 * Runs the real "Write release notes" step from the release workflow against a
 * throwaway repo and a throwaway upload folder, and checks the markdown it
 * writes. Nothing is published: no network, no gh, no release.
 */

const ROOT = process.cwd();
const WORKFLOW = path.join(ROOT, '.github/workflows/release.yml');
const STEP = 'Write release notes';

/** PowerShell the test uses: pwsh when the machine has it, else Windows PowerShell. */
function powerShell(): string {
  for (const candidate of ['pwsh', 'powershell.exe']) {
    try {
      execFileSync(candidate, ['-NoProfile', '-Command', 'exit 0'], { stdio: 'ignore' });
      return candidate;
    } catch {
      /* try the next one */
    }
  }
  throw new Error('no hay PowerShell para correr el paso');
}

/** The `run: |` block of a step, with the YAML indentation removed. */
function stepScript(name: string): string {
  const lines = fs.readFileSync(WORKFLOW, 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  if (start < 0) throw new Error(`el workflow no tiene el paso ${name}`);

  const runAt = lines.findIndex((line, index) => index > start && line.trim() === 'run: |');
  if (runAt < 0) throw new Error(`el paso ${name} no tiene un bloque run`);

  const body: string[] = [];
  for (let index = runAt + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === '') {
      body.push('');
      continue;
    }
    if (!line.startsWith('          ')) break;
    body.push(line.slice(10));
  }
  return body.join('\n');
}

function sha256(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

const tempDirs: string[] = [];

function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function git(cwd: string, args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
    { cwd, encoding: 'utf8' }
  );
}

/**
 * Builds a repo that holds `commits` after the base tag, plus the upload folder
 * the previous step would leave: the two installers with dots in the name, any
 * extra file the release carries, and the checksum file in LF.
 */
function fixture(version: string, commits: string[], extra: string[] = []) {
  const repo = tempDir('nexus-notes-');
  const upload = path.join(repo, 'dist-electron-build', 'upload');
  fs.mkdirSync(upload, { recursive: true });

  // The step reads its Spanish subject table from the repo; the fixture needs it.
  const table = path.join(ROOT, '.github/release-notes-es.json');
  if (fs.existsSync(table)) {
    fs.mkdirSync(path.join(repo, '.github'), { recursive: true });
    fs.copyFileSync(table, path.join(repo, '.github/release-notes-es.json'));
  }

  const installers = [
    `Nexus.Optimizer.${version}.exe`,
    `Nexus.Optimizer.Setup.${version}.exe`
  ];
  const sums = [...installers, ...extra].map((name) => {
    const file = path.join(upload, name);
    fs.writeFileSync(file, `build ${name}`);
    return { name, size: fs.statSync(file).size, hash: sha256(file) };
  });
  const sumsPath = path.join(upload, 'SHA256SUMS.txt');
  fs.writeFileSync(sumsPath, `${sums.map((s) => `${s.hash}  ${s.name}`).join('\n')}\n`, 'ascii');

  git(repo, ['init', '-q']);
  fs.writeFileSync(path.join(repo, 'base.txt'), 'base\n');
  git(repo, ['add', '.']);
  git(repo, ['commit', '-q', '-m', 'Commit base']);
  git(repo, ['tag', 'v0.0.1']);

  commits.forEach((subject, index) => {
    fs.writeFileSync(path.join(repo, 'change.txt'), `${subject} ${index}\n`);
    git(repo, ['add', '.']);
    git(repo, ['commit', '-q', '-m', subject]);
  });
  git(repo, ['tag', `v${version}`]);

  return {
    repo,
    upload,
    sums,
    sumsSize: fs.statSync(sumsPath).size,
    sumsHash: sha256(sumsPath)
  };
}

/** Writes the step to a .ps1 and runs it in the fixture, returning the notes. */
function runNotes(repo: string, tag: string): string {
  const runnerTemp = tempDir('nexus-runner-');
  const script = path.join(runnerTemp, 'notes.ps1');
  const body = stepScript(STEP).replace('${{ github.ref_name }}', tag);
  // The BOM keeps Windows PowerShell reading the accented text as UTF-8.
  fs.writeFileSync(script, `\ufeff${body}`, 'utf8');

  execFileSync(
    powerShell(),
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
    { cwd: repo, env: { ...process.env, RUNNER_TEMP: runnerTemp }, stdio: 'pipe' }
  );

  return fs.readFileSync(path.join(runnerTemp, 'release-notes.md'), 'utf8');
}

function tableRows(body: string): string[][] {
  return body
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) => line.slice(1, -1).split('|').map((cell) => cell.trim()));
}

function changesSection(body: string): string[] {
  const section = body.split('## Cambios')[1]?.split('## Cómo')[0] ?? '';
  return section.split('\n').filter((line) => line.startsWith('- '));
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * The table only helps while it names subjects somebody wrote. An entry that
 * matches no commit is a leftover: the workflow passes it through untouched, so
 * nothing else fails, and the next reader trusts a word that never came up.
 */
describe('tabla de asuntos en inglés', () => {
  const tablePath = path.join(ROOT, '.github/release-notes-es.json');

  it('tiene una entrada por cada asunto real, sin traducciones muertas', () => {
    const shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
      cwd: ROOT,
      encoding: 'utf8'
    }).trim();
    if (shallow === 'true') {
      throw new Error(
        'el clon es superficial y no tiene los commits viejos: pedí el historial completo (fetch-depth: 0)'
      );
    }

    const table = JSON.parse(fs.readFileSync(tablePath, 'utf8')) as Record<string, string>;
    const subjects = new Set(
      git(ROOT, ['log', '--no-merges', '--pretty=format:%s'])
        .split(/\r?\n/)
        .filter((subject) => subject !== '')
    );

    const dead = Object.keys(table).filter((subject) => !subjects.has(subject));
    expect(dead, 'estas entradas no corresponden a ningún asunto de commit').toEqual([]);
  }, 30_000);
});

describe.skipIf(process.platform !== 'win32')('notas del release', () => {
  it('arma la portada, la tabla y los pasos de verificación', () => {
    const version = '1.2.3';
    const { repo, sums, sumsSize, sumsHash } = fixture(version, [
      'Agrega el control de celdas vacias',
      `Sube la version a ${version} para el release del tag`
    ]);

    const body = runNotes(repo, `v${version}`);

    expect(body.split('\n')[0]).toBe(
      `Versión ${version} de Nexus Optimizer para Windows 10 u 11, 64 bits.`
    );

    const headings = body.split('\n').filter((line) => line.startsWith('## '));
    expect(headings).toEqual([
      '## Archivos adjuntos',
      '## Cambios',
      '## Cómo verificar los checksums',
      '## Requisitos'
    ]);

    const rows = tableRows(body);
    expect(rows).toHaveLength(3);
    for (const cells of rows) {
      expect(cells).toHaveLength(3);
      expect(cells.some((cell) => cell === '')).toBe(false);
    }

    // Every installer row carries its real name, size and hash.
    for (const installer of sums) {
      const row = rows.find((cells) => cells[0] === `\`${installer.name}\``);
      expect(row, installer.name).toBeDefined();
      expect(row?.[1]).toContain(installer.size.toLocaleString('es-ES'));
      expect(row?.[2]).toBe(`\`${installer.hash}\``);
    }

    // The checksum file has its own hash, so no cell is left empty.
    const sumsRow = rows.find((cells) => cells[0] === '`SHA256SUMS.txt`');
    expect(sumsRow?.[1]).toBe(`${sumsSize} bytes`);
    expect(sumsRow?.[2]).toBe(`\`${sumsHash}\``);

    expect(body).toContain('get-filehash -Algorithm SHA256 -LiteralPath "Nexus.Optimizer.Setup.1.2.3.exe"');
    expect(body).toContain('sha256sum -c SHA256SUMS.txt');
    expect(body).toContain('## Requisitos');
  }, 30_000);

  it('escribe una tabla que el control compara contra cada archivo', () => {
    const version = '5.0.0';
    const { repo, upload, sums } = fixture(version, ['Agrega el filtro de commits'], ['01-inicio.png']);

    const body = runNotes(repo, `v${version}`);
    const sumsPath = path.join(upload, 'SHA256SUMS.txt');
    const assets = [
      ...sums.map((file) => ({ name: file.name, size: file.size, digest: `sha256:${file.hash}` })),
      { name: 'SHA256SUMS.txt', size: fs.statSync(sumsPath).size, digest: `sha256:${sha256(sumsPath)}` }
    ];
    const release = { tag_name: `v${version}`, name: `Nexus Optimizer ${version}`, body, assets };

    // The row shows the size and the hash the control reads from the file.
    for (const file of assets) {
      const row = tableRows(body).find((cells) => cells[0] === `\`${file.name}\``);
      expect(row, file.name).toBeDefined();
      expect(row?.[1]).toBe(sizeText(file.size));
      expect(row?.[2]).toBe(`\`${file.digest.replace('sha256:', '')}\``);
    }
    expect(compare(release, release)).toEqual({ problems: [], notes: [] });
  }, 30_000);

  it('ordena las filas como el control: los .exe, los checksums y el resto', () => {
    const version = '3.0.0';
    const { repo } = fixture(version, ['Agrega el filtro de commits'], ['01-inicio.png']);

    const rows = tableRows(runNotes(repo, `v${version}`));

    expect(rows.map((cells) => cells[0])).toEqual([
      `\`Nexus.Optimizer.${version}.exe\``,
      `\`Nexus.Optimizer.Setup.${version}.exe\``,
      '`SHA256SUMS.txt`',
      '`01-inicio.png`'
    ]);
  }, 30_000);

  it('deja afuera el commit que solo sube la versión', () => {
    const version = '4.5.6';
    const { repo } = fixture(version, [
      'Agrega el filtro de commits',
      `Sube la version a ${version} para el release del tag`
    ]);

    const changes = changesSection(runNotes(repo, `v${version}`));

    expect(changes).toEqual(['- Agrega el filtro de commits']);
  }, 30_000);

  it('traduce el asunto en inglés que figura en la tabla', () => {
    const version = '2.0.0';
    const { repo } = fixture(version, [
      'Add MIT License to the project',
      `Sube la version a ${version} para el release del tag`
    ]);

    const changes = changesSection(runNotes(repo, `v${version}`));

    expect(changes).toEqual(['- Agrega la licencia MIT al proyecto']);
  }, 30_000);

  it('deja el asunto como se escribió cuando no está en la tabla', () => {
    const version = '2.1.0';
    const { repo } = fixture(version, [
      'Fix the focus ring on the header',
      `Sube la version a ${version} para el release del tag`
    ]);

    const changes = changesSection(runNotes(repo, `v${version}`));

    expect(changes).toEqual(['- Fix the focus ring on the header']);
  }, 30_000);

  it('escribe una línea cuando lo único que cambió fue la versión', () => {
    const version = '7.8.9';
    const { repo } = fixture(version, [
      `Sube la version a ${version} para el release del tag`
    ]);

    const changes = changesSection(runNotes(repo, `v${version}`));

    expect(changes).toEqual(['- Solo el cambio de versión.']);
  }, 30_000);
});

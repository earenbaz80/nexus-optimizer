/**
 * Checks the published release bodies against the shape the Release workflow
 * writes today: four sections in order, a table with one filled row per asset,
 * and no line that the version filter would drop.
 *
 * It runs as its own command (`npm run check:releases`) instead of a vitest
 * test: it reads published releases from GitHub, so it needs the network and a
 * credential, and a release that was edited by hand must not paint every test
 * run red.
 *
 * Usage:
 *   npm run check:releases                 every release
 *   npm run check:releases -- v1.0.0 v1.0.1   only those tags
 *   npm run check:releases -- --model v1.0.9  compare against that tag
 *   npm run check:releases -- --repo owner/name
 *
 * Credential, in this order:
 *   1. `gh`, when it is installed and logged in (`gh auth login`).
 *   2. A token in GH_TOKEN or GITHUB_TOKEN.
 * Without either, it stops and says so.
 *
 * Exit code 1 when a release differs. The output names each problem.
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const HEADINGS = ['Archivos adjuntos', 'Cambios', 'Cómo verificar los checksums', 'Requisitos'];
// The workflow drops commit subjects that start with this text. In a body a
// subject shows up as a bullet, so both forms count.
const FILTER = /^(?:[-*]\s+)?Sube la versi[oó]n a /;
const SIZE = /^\d{1,3}(?:\.\d{3})* bytes(?: \([\d,]+ MiB\))?$/;
const HASH = /^`[0-9a-f]{64}`$/;
const SUMS = 'SHA256SUMS.txt';

type Asset = { name: string; size: number; digest?: string | null };
type Release = { tag_name: string; name: string; body: string; assets: Asset[] };

function fail(message: string): never {
  console.error(`[check:releases] ${message}`);
  process.exit(1);
}

function run(command: string, args: string[]): string {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function has(command: string): boolean {
  try {
    execFileSync(command, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** owner/name from --repo, or from the origin remote of the current clone. */
function repoFromArgs(args: string[]): string {
  const at = args.indexOf('--repo');
  if (at >= 0 && args[at + 1]) return args[at + 1];
  try {
    const url = run('git', ['remote', 'get-url', 'origin']).trim();
    const match = url.match(/[:/]([^/:]+)\/([^/]+?)(?:\.git)?$/);
    if (match) return `${match[1]}/${match[2]}`;
  } catch {
    /* fall through to the error below */
  }
  return fail('no repo: pass --repo owner/name or run this inside the clone');
}

async function fromGh(repo: string): Promise<Release[]> {
  // --slurp keeps every page an array, so the result is an array of arrays.
  const out = run('gh', ['api', `repos/${repo}/releases?per_page=100`, '--paginate', '--slurp']);
  return (JSON.parse(out) as Release[][]).flat();
}

async function fromToken(repo: string, token: string): Promise<Release[]> {
  const all: Release[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'cache-control': 'no-cache'
      }
    });
    if (!response.ok) fail(`la API respondió ${response.status} ${response.statusText}`);
    const releases = (await response.json()) as Release[];
    all.push(...releases);
    if (releases.length < 100) break;
  }
  return all;
}

async function loadReleases(repo: string): Promise<Release[]> {
  if (has('gh')) {
    try {
      return await fromGh(repo);
    } catch (error) {
      console.error(`[check:releases] gh falló (${(error as Error).message.trim()}), pruebo con el token`);
    }
  }
  const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
  if (!token) fail('sin credencial: instalá gh y corré gh auth login, o poné GH_TOKEN o GITHUB_TOKEN');
  return fromToken(repo, token);
}

function sections(body: string) {
  const parts = body.split(/^## /m);
  const intro = parts.shift()?.trim() ?? '';
  const map = new Map<string, string>();
  for (const part of parts) {
    const end = part.indexOf('\n');
    const name = (end < 0 ? part : part.slice(0, end)).trim();
    map.set(name, (end < 0 ? '' : part.slice(end + 1)).trim());
  }
  return { intro, map };
}

/** A text with versions, file names, sizes and hashes made generic, to compare. */
function generic(text: string, version: string): string {
  return text
    .replace(new RegExp(version.replace(/\./g, '\\.'), 'g'), 'X.Y.Z')
    .replace(/Nexus\.Optimizer(?:\.Setup)?\.X\.Y\.Z\.exe/g, 'FILE')
    .replace(/\d{1,3}(?:\.\d{3})* bytes/g, 'N bytes')
    .replace(/[0-9a-f]{64}/g, 'HASH');
}

/** The size a row states, in bytes, or null when the text is not a size. */
function bytesIn(text: string): number | null {
  const match = text.match(/^([\d.]+) bytes/);
  return match ? Number(match[1].replace(/\./g, '')) : null;
}

/**
 * Row order the workflow writes: installers first, then the checksum file,
 * then the rest. PowerShell compares names without case, so this does too.
 */
function rowRank(name: string): number {
  const lower = name.toLowerCase();
  if (lower.endsWith('.exe')) return 0;
  if (lower === SUMS.toLowerCase()) return 1;
  return 2;
}

function compare(release: Release, model: Release): string[] {
  const version = release.tag_name.replace(/^v/, '');
  const { intro, map } = sections(release.body);
  const problems: string[] = [];

  const expectedIntro = `Versión ${version} de Nexus Optimizer para Windows 10 u 11, 64 bits.`;
  if (intro !== expectedIntro) problems.push(`primera línea: ${JSON.stringify(intro)}`);

  const names = release.body.split(/^## /m).slice(1).map((part) => part.split('\n')[0].trim());
  if (names.join(' | ') !== HEADINGS.join(' | ')) {
    problems.push(`secciones: ${names.length > 0 ? names.join(', ') : 'ninguna'}`);
  }

  const table = map.get('Archivos adjuntos') ?? '';
  if (table.split('\n')[0] !== '| Archivo | Tamaño | SHA-256 |') {
    problems.push(`encabezado de tabla: ${JSON.stringify(table.split('\n')[0] ?? '')}`);
  }
  const rows = table.split('\n').filter((line) => line.startsWith('| `'));
  const listed: string[] = [];
  const values: { name: string; bytes: number | null; hash: string }[] = [];
  for (const row of rows) {
    const cells = row.slice(1, -1).split('|').map((cell) => cell.trim());
    if (cells.length !== 3 || cells.some((cell) => cell === '')) problems.push(`fila con celda vacía: ${row}`);
    const name = cells[0].replace(/`/g, '');
    listed.push(name);
    if (cells[1] && !SIZE.test(cells[1])) problems.push(`tamaño con otro formato: ${cells[1]}`);
    if (cells[2] && !HASH.test(cells[2])) problems.push(`hash con otro formato: ${cells[2]}`);
    values.push({ name, bytes: bytesIn(cells[1] ?? ''), hash: (cells[2] ?? '').replace(/`/g, '').toLowerCase() });
  }
  const assets = release.assets.map((asset) => asset.name);
  if (rows.length < 3) problems.push(`filas de tabla: ${rows.length}, faltan filas`);
  if (!assets.includes(SUMS)) problems.push(`el release no tiene ${SUMS}`);
  const missing = assets.filter((name) => !listed.includes(name));
  if (missing.length > 0) problems.push(`archivos sin fila: ${missing.join(', ')}`);
  const repeated = [...new Set(listed.filter((name, index) => listed.indexOf(name) !== index))];
  if (repeated.length > 0) problems.push(`filas repetidas: ${repeated.join(', ')}`);
  const extra = listed.filter((name) => !assets.includes(name));
  if (extra.length > 0) problems.push(`filas que no son archivos del release: ${extra.join(', ')}`);

  // A row that shows a size or a hash the file does not have is a stale body:
  // the file was replaced and the notes still point at the old build.
  const files = new Map(release.assets.map((asset) => [asset.name, asset]));
  for (const value of values) {
    const asset = files.get(value.name);
    if (!asset) continue;
    if (value.bytes !== null && value.bytes !== asset.size) {
      problems.push(`tamaño de ${value.name}: la fila dice ${value.bytes} bytes, el archivo tiene ${asset.size}`);
    }
    const digest = (asset.digest ?? '').replace(/^sha256:/, '').toLowerCase();
    if (digest === '') {
      problems.push(`hash de ${value.name}: el archivo no publica digest, no hay con qué comparar`);
    } else if (value.hash !== '' && value.hash !== digest) {
      problems.push(`hash de ${value.name}: la fila dice ${value.hash}, el archivo tiene ${digest}`);
    }
  }

  // The workflow writes the installers first, then the checksum file, then any
  // other file, so the downloads come first for the reader. Both sides follow
  // this order, so a reordered table and a reordered build agree.
  const ranks = listed.map(rowRank);
  if (ranks.some((value, index) => index > 0 && value < ranks[index - 1])) {
    problems.push(
      `orden de las filas: ${listed.join(', ')} | se espera los .exe, después ${SUMS}, después el resto`
    );
  }

  const dropped = release.body.split('\n').filter((line) => FILTER.test(line));
  if (dropped.length > 0) problems.push(`línea que el filtro sacaría: ${dropped.join(' / ')}`);

  // The first release has no previous tag, so its list starts with a bullet and
  // no "Cambios desde" line. Every other release carries that line first.
  const changes = (map.get('Cambios') ?? '').split('\n').filter((line) => line.trim() !== '');
  const headerLine = /^Cambios desde v\d+\.\d+\.\d+:$/.test(changes[0] ?? '');
  for (const line of changes.slice(headerLine ? 1 : 0)) {
    if (!line.startsWith('- ')) problems.push(`línea que no es viñeta en Cambios: ${JSON.stringify(line)}`);
  }
  if (!changes.some((line) => line.startsWith('- '))) problems.push('lista de cambios vacía');

  for (const name of ['Cómo verificar los checksums', 'Requisitos']) {
    const here = generic(map.get(name) ?? '', version);
    const there = generic(sections(model.body).map.get(name) ?? '', model.tag_name.replace(/^v/, ''));
    if (here !== there) {
      const a = here.split('\n');
      const b = there.split('\n');
      const at = a.findIndex((line, index) => line !== b[index]);
      problems.push(
        `sección ${name} distinta de ${model.tag_name} en la línea ${at + 1}: ` +
          `${JSON.stringify(a[at] ?? '')} vs ${JSON.stringify(b[at] ?? '')}`
      );
    }
  }

  return problems;
}

function byVersion(a: Release, b: Release): number {
  return a.tag_name.localeCompare(b.tag_name, undefined, { numeric: true });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const repo = repoFromArgs(args);
  const modelAt = args.indexOf('--model');
  const modelTag = modelAt >= 0 ? args[modelAt + 1] : undefined;
  const only = args.filter((arg, index) => !arg.startsWith('--') && args[index - 1] !== '--repo' && args[index - 1] !== '--model');

  const releases = (await loadReleases(repo)).sort(byVersion);
  if (releases.length === 0) fail(`el repo ${repo} no tiene releases`);

  const model = modelTag
    ? releases.find((release) => release.tag_name === modelTag)
    : releases[releases.length - 1];
  if (!model) fail(`no encontré el release ${modelTag}`);
  if (!sections(model.body).map.has('Cambios')) fail(`${model.tag_name} no tiene sección Cambios para usar de modelo`);

  const targets = only.length > 0
    ? only.map((tag) => releases.find((release) => release.tag_name === tag) ?? fail(`no existe el release ${tag}`))
    : releases;

  console.log(`[check:releases] modelo: ${model.tag_name} | ${targets.length} release(s) de ${repo}`);

  let failed = 0;
  for (const release of targets) {
    const problems = compare(release, model);
    if (problems.length === 0) {
      console.log(`[check:releases] ${release.tag_name}: ok`);
      continue;
    }
    failed += 1;
    console.log(`[check:releases] ${release.tag_name}: ${problems.length} problema(s)`);
    for (const problem of problems) console.log(`    - ${problem}`);
  }

  if (failed > 0) {
    console.error(`[check:releases] ${failed} de ${targets.length} release(s) distinto(s) del modelo`);
    process.exit(1);
  }
  console.log(`[check:releases] ok: los ${targets.length} release(s) siguen el modelo`);
}

// The comparison is exported so a test can feed it a broken body without
// touching a published release.
export { compare };

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entry) main().catch((error: unknown) => fail((error as Error).message));

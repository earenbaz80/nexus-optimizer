/**
 * Checks the published releases against the shape the Release workflow writes
 * today: the title, four sections in order, a table with one filled row per
 * asset and the size and hash that file has, and no line that the version
 * filter would drop.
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
 * Exit code 1 when a release differs. The output names each problem. A note
 * names something the check could not look at, such as a file that publishes no
 * digest, and does not fail the run.
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const HEADINGS = ['Archivos adjuntos', 'Cambios', 'Cómo verificar los checksums', 'Requisitos'];
// The workflow drops commit subjects that start with this text. In a body a
// subject shows up as a bullet, so both forms count.
const FILTER = /^(?:[-*]\s+)?Sube la versi[oó]n a /;
// Only the words around the number: the digits, the dots and the MiB come from
// sizeText, which is the one place that writes the format.
const SIZE = /^\d[\d.]* bytes(?: \(\d[\d.,]* MiB\))?$/;
const HASH = /^`[0-9a-f]{64}`$/;
const SUMS = 'SHA256SUMS.txt';
const MIB = 1024 * 1024;

type Asset = { name: string; size: number; digest?: string | null };
// What the API returns: a draft is not published, and the text can be null.
type ApiRelease = { tag_name: string; name?: string | null; body?: string | null; draft?: boolean; assets: Asset[] };
type Release = { tag_name: string; name: string; body: string; assets: Asset[] };
type Row = { name: string; size: string; hash: string };
type Result = { problems: string[]; notes: string[] };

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

async function fromGh(repo: string): Promise<ApiRelease[]> {
  // --slurp keeps every page an array, so the result is an array of arrays.
  const out = run('gh', ['api', `repos/${repo}/releases?per_page=100`, '--paginate', '--slurp']);
  return (JSON.parse(out) as ApiRelease[][]).flat();
}

async function fromToken(repo: string, token: string): Promise<ApiRelease[]> {
  const all: ApiRelease[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'cache-control': 'no-cache'
      }
    });
    if (!response.ok) fail(`la API respondió ${response.status} ${response.statusText}`);
    const releases = (await response.json()) as ApiRelease[];
    all.push(...releases);
    if (releases.length < 100) break;
  }
  return all;
}

/**
 * Drafts are not published, so they stay out: a draft with the highest version
 * would become the model and make every published release look wrong. The API
 * allows null text, and a release without notes must not stop the run.
 */
function published(releases: ApiRelease[]): Release[] {
  return releases
    .filter((release) => !release.draft)
    .map((release) => ({
      tag_name: release.tag_name,
      name: release.name ?? '',
      body: release.body ?? '',
      assets: release.assets
    }));
}

async function loadReleases(repo: string): Promise<Release[]> {
  if (has('gh')) {
    try {
      return published(await fromGh(repo));
    } catch (error) {
      console.error(`[check:releases] gh falló (${(error as Error).message.trim()}), pruebo con el token`);
    }
  }
  const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
  if (!token) fail('sin credencial: instalá gh y corré gh auth login, o poné GH_TOKEN o GITHUB_TOKEN');
  return published(await fromToken(repo, token));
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

/**
 * A text with versions, file names, sizes and hashes made generic, to compare.
 * The version is replaced as plain text: a tag such as v1.2.0+meta carries a
 * character a RegExp would read as its own, and the section would look wrong.
 */
function generic(text: string, version: string): string {
  return text
    .replaceAll(version, 'X.Y.Z')
    .replace(/Nexus\.Optimizer(?:\.Setup)?\.X\.Y\.Z\.exe/g, 'FILE')
    .replace(/\d{1,3}(?:\.\d{3})* bytes/g, 'N bytes')
    .replace(/[0-9a-f]{64}/g, 'HASH');
}

/** Puts the thousand dots in a number text: "1500,0" becomes "1.500,0". */
function withDots(value: string): string {
  const [whole, fraction] = value.split(',');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return fraction === undefined ? grouped : `${grouped},${fraction}`;
}

/**
 * The size text the workflow writes for a file of `bytes` bytes: bytes alone
 * under 1 MB, with the MiB in brackets from there up. PowerShell's {0:N0} and
 * {0:N1} put a dot every three digits, and toLocaleString does not: it leaves
 * 1024 as "1024" and 1500,0 as "1500,0".
 */
function sizeText(bytes: number): string {
  const whole = withDots(String(bytes));
  if (bytes < MIB) return `${whole} bytes`;
  const mib = (bytes / MIB).toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${whole} bytes (${withDots(mib)} MiB)`;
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

/** The checks on the table in "Archivos adjuntos": rows, files, order, values. */
function checkTable(table: string, assetsOf: Asset[]): Result {
  const problems: string[] = [];
  const notes: string[] = [];

  if (table.split('\n')[0] !== '| Archivo | Tamaño | SHA-256 |') {
    problems.push(`encabezado de tabla: ${JSON.stringify(table.split('\n')[0] ?? '')}`);
  }
  const lines = table.split('\n').filter((line) => line.startsWith('| `'));
  const entries: Row[] = [];
  for (const line of lines) {
    const cells = line.slice(1, -1).split('|').map((cell) => cell.trim());
    // A name with a pipe in it breaks the row apart. Report that row once and
    // move on, so one bad line does not fill the output with its pieces.
    if (cells.length !== 3) {
      problems.push(`fila con ${cells.length} columnas: ${line}`);
      continue;
    }
    if (cells.some((cell) => cell === '')) problems.push(`fila con celda vacía: ${line}`);
    if (cells[1] && !SIZE.test(cells[1])) problems.push(`tamaño con otro formato: ${cells[1]}`);
    if (cells[2] && !HASH.test(cells[2])) problems.push(`hash con otro formato: ${cells[2]}`);
    entries.push({
      name: cells[0].replace(/`/g, ''),
      size: cells[1],
      hash: cells[2].replace(/`/g, '').toLowerCase()
    });
  }

  const names = entries.map((entry) => entry.name);
  const assets = assetsOf.map((asset) => asset.name);
  if (!assets.includes(SUMS)) problems.push(`el release no tiene ${SUMS}`);
  const installers = assets.filter((name) => name.toLowerCase().endsWith('.exe'));
  if (installers.length < 2) problems.push(`instaladores .exe: ${installers.length}, se esperan dos`);
  const missing = assets.filter((name) => !names.includes(name));
  if (missing.length > 0) problems.push(`archivos sin fila: ${missing.join(', ')}`);
  const repeated = [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
  if (repeated.length > 0) problems.push(`filas repetidas: ${repeated.join(', ')}`);
  const extra = names.filter((name) => !assets.includes(name));
  if (extra.length > 0) problems.push(`filas que no son archivos del release: ${extra.join(', ')}`);

  // The workflow writes the installers first, then the checksum file, then any
  // other file, so the downloads come first for the reader. Both sides follow
  // this order, so a reordered table and a reordered build agree.
  const ranks = names.map(rowRank);
  if (ranks.some((value, index) => index > 0 && value < ranks[index - 1])) {
    problems.push(`orden de las filas: ${names.join(', ')} | se espera los .exe, después ${SUMS}, después el resto`);
  }

  // A row that shows a size or a hash the file does not have is a stale body:
  // the file was replaced and the notes still point at the old build.
  for (const entry of entries) {
    const asset = assetsOf.find((item) => item.name === entry.name);
    if (!asset) continue;
    const expectedSize = sizeText(asset.size);
    if (entry.size !== expectedSize) {
      problems.push(`tamaño de ${entry.name}: la fila dice ${entry.size || 'nada'}, el archivo tiene ${expectedSize}`);
    }
    const digest = (asset.digest ?? '').replace(/^sha256:/, '').toLowerCase();
    if (digest === '') {
      // An asset uploaded before GitHub computed digests: the body is not at
      // fault, so this is a note and not a problem.
      notes.push(`${entry.name} no publica digest: el hash de la fila no se pudo comparar`);
    } else if (entry.hash !== '' && entry.hash !== digest) {
      problems.push(`hash de ${entry.name}: la fila dice ${entry.hash}, el archivo tiene ${digest}`);
    }
  }

  return { problems, notes };
}

/** The two sections the workflow writes word for word, apart from the version. */
function checkFixed(map: Map<string, string>, model: Release, version: string): string[] {
  const problems: string[] = [];
  const modelVersion = model.tag_name.replace(/^v/, '');
  const modelSections = sections(model.body).map;
  for (const name of ['Cómo verificar los checksums', 'Requisitos']) {
    const here = generic(map.get(name) ?? '', version);
    const there = generic(modelSections.get(name) ?? '', modelVersion);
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

function compare(release: Release, model: Release): Result {
  const version = release.tag_name.replace(/^v/, '');
  const { intro, map } = sections(release.body);
  const problems: string[] = [];

  const expectedTitle = `Nexus Optimizer ${version}`;
  if (release.name !== expectedTitle) {
    problems.push(`título: ${JSON.stringify(release.name || 'sin título')} | se espera ${JSON.stringify(expectedTitle)}`);
  }

  const expectedIntro = `Versión ${version} de Nexus Optimizer para Windows 10 u 11, 64 bits.`;
  if (intro !== expectedIntro) problems.push(`primera línea: ${JSON.stringify(intro)}`);

  const names = release.body.split(/^## /m).slice(1).map((part) => part.split('\n')[0].trim());
  if (names.join(' | ') !== HEADINGS.join(' | ')) {
    problems.push(`secciones: ${names.length > 0 ? names.join(', ') : 'ninguna'}`);
  }

  const table = checkTable(map.get('Archivos adjuntos') ?? '', release.assets);
  problems.push(...table.problems);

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

  problems.push(...checkFixed(map, model, version));

  return { problems, notes: table.notes };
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
  if (releases.length === 0) fail(`el repo ${repo} no tiene releases publicados`);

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
    const { problems, notes } = compare(release, model);
    const ok = problems.length === 0;
    console.log(`[check:releases] ${release.tag_name}: ${ok ? 'ok' : `${problems.length} problema(s)`}`);
    for (const problem of problems) console.log(`    - ${problem}`);
    for (const note of notes) console.log(`    - nota: ${note}`);
    if (!ok) failed += 1;
  }

  if (failed > 0) {
    console.error(`[check:releases] ${failed} de ${targets.length} release(s) distinto(s) del modelo`);
    process.exit(1);
  }
  console.log(`[check:releases] ok: los ${targets.length} release(s) siguen el modelo`);
}

// Exported so a test can feed the checks a broken release without touching a
// published one.
export { compare, published, sizeText };

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entry) main().catch((error: unknown) => fail((error as Error).message));

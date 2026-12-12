/**
 * Program updates through `winget`.
 *
 * The module only reports what winget prints: the list of packages it found an
 * update for, and the result of the upgrade it ran. Nothing here guesses a
 * version, and every failure carries the reason the tool printed.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import { errorDetail } from './errorDetail.js';

const execFileAsync = promisify(execFile);

const WINGET_BIN = process.platform === 'win32' ? 'winget.exe' : 'winget';

/** Rows of winget that summarise the run, not a package. */
const SUMMARY_LINE =
  /^(?:\d+\s+)?(?:upgrades?|updates?|actualizaciones?|mises? à jour|aggiornamenti|atualizações)\s+(?:available|disponibles|verfügbar|disponibles|disponibili|disponíveis)|^packages?\(s\)|^paquetes?\(s\)|^pakete?\(s\)|^paquetes?\(s\)|^no (?:upgrades?|updates?|actualizaciones?|installed package)|^no se encontr|^the following packages?|^los siguientes paquetes/i;

/**
 * Column start positions from the header line of `winget upgrade`.
 * @param {string} header
 * @returns {{ name: number, id: number, current: number, available: number, source: number } | null}
 */
function headerPositions(header) {
  const labels = [
    ['name', 'Name'],
    ['id', 'Id'],
    ['current', 'Version'],
    ['available', 'Available'],
    ['source', 'Source']
  ];
  /** @type {Record<string, number>} */
  const found = {};
  for (const [key, label] of labels) {
    const at = header.indexOf(label);
    if (at < 0) continue;
    found[key] = at;
  }
  if (found.name === undefined || found.id === undefined) return null;
  // The columns must run left to right; a mixed header is not ours to slice.
  const ordered = ['name', 'id', 'current', 'available', 'source']
    .filter((key) => found[key] !== undefined)
    .map((key) => found[key]);
  for (let i = 1; i < ordered.length; i += 1) {
    if (ordered[i] <= ordered[i - 1]) return null;
  }
  return {
    name: found.name,
    id: found.id,
    current: found.current ?? found.id,
    available: found.available ?? found.current ?? found.id,
    source: found.source ?? Number.POSITIVE_INFINITY
  };
}

/**
 * Splits a row on runs of two or more spaces and keeps where each cell starts.
 * A single space stays inside the cell, so a name such as "7-Zip 23.01 (x64)"
 * remains one value.
 * @param {string} line
 * @returns {Array<{ text: string, start: number }>}
 */
function splitCells(line) {
  const cells = [];
  let offset = 0;
  for (const piece of line.split(/(\s{2,})/)) {
    const isSeparator = piece.length > 1 && /^\s+$/.test(piece);
    if (piece.length > 0 && !isSeparator) {
      cells.push({ text: piece.trim(), start: offset + piece.search(/\S/) });
    }
    offset += piece.length;
  }
  return cells;
}

/**
 * Reads the table `winget upgrade` prints.
 *
 * Columns have no fixed width, so the header supplies the positions and each
 * row is split on runs of two or more spaces. Lines that summarise the run
 * (counts, "package(s)", notes) and the dashed ruler are dropped, and so is
 * every row with no id or with an id that still holds a space; that means the
 * row did not follow the columns.
 *
 * @param {unknown} text
 * @returns {Array<{ id: string, name: string, current: string, available: string, source: string }>}
 */
export function parseWingetUpgradeTable(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const lines = text.split(/\r?\n/);

  const isHeader = (line) =>
    /\bName\b/.test(line) && /\bId\b/.test(line) && /\bVersion\b/.test(line);

  const headerIndex = lines.findIndex((line) => {
    const trimmed = line.trim();
    if (!trimmed || /^-+$/.test(trimmed)) return false;
    return isHeader(line);
  });
  if (headerIndex < 0) return [];

  const positions = headerPositions(lines[headerIndex]);
  const rows = [];

  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^-{3,}/.test(trimmed)) continue;
    if (SUMMARY_LINE.test(trimmed)) continue;
    // A second header (winget repeats it per source) starts the next block.
    if (isHeader(line)) continue;

    const cells = splitCells(line);
    if (cells.length === 0) continue;

    /** @type {Record<string, string>} */
    let row;
    if (positions) {
      const pick = (from, to) => {
        const found = cells.find((cell) => cell.start >= from && cell.start < to);
        return found ? found.text : '';
      };
      row = {
        name: pick(positions.name, positions.id),
        id: pick(positions.id, positions.current),
        current: pick(positions.current, positions.available),
        available: pick(positions.available, positions.source),
        source: pick(positions.source, Number.POSITIVE_INFINITY)
      };
    } else {
      row = {
        name: cells[0]?.text || '',
        id: cells[1]?.text || '',
        current: cells[2]?.text || '',
        available: cells[3]?.text || '',
        source: cells[4]?.text || ''
      };
    }

    if (!row.id || !row.name) continue;
    if (!/[A-Za-z0-9]/.test(row.id)) continue;
    // An id never holds a space: the row does not follow the columns.
    if (/\s/.test(row.id)) continue;
    rows.push({
      id: row.id,
      name: row.name,
      current: row.current,
      available: row.available,
      source: row.source
    });
  }

  return rows;
}

/** @type {Promise<boolean> | null} */
let availabilityCheck = null;

/**
 * Tells whether the winget client exists. The answer is cached for the process:
 * installing winget needs a restart either way.
 * @returns {Promise<boolean>}
 */
export function isWingetAvailable() {
  if (availabilityCheck) return availabilityCheck;
  availabilityCheck = (async () => {
    const finder = process.platform === 'win32' ? 'where.exe' : 'which';
    try {
      await execFileAsync(finder, [WINGET_BIN], { timeout: 10000, windowsHide: true });
      return true;
    } catch {
      try {
        await execFileAsync(WINGET_BIN, ['--version'], { timeout: 10000, windowsHide: true });
        return true;
      } catch {
        return false;
      }
    }
  })();
  return availabilityCheck;
}

/**
 * Packages winget reports an update for.
 * @returns {Promise<{ success: true, available: boolean, updates: Array<{ id: string, name: string, current: string, available: string, source: string }>, note?: string } | { success: false, error: string }>}
 */
export async function listUpdatableSoftware() {
  if (!(await isWingetAvailable())) {
    return { success: true, available: false, updates: [] };
  }

  try {
    const { stdout } = await execFileAsync(
      WINGET_BIN,
      ['upgrade', '--include-unknown', '--accept-source-agreements', '--disable-interactivity'],
      { timeout: 180000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }
    );
    return { success: true, available: true, updates: parseWingetUpgradeTable(stdout) };
  } catch (err) {
    // winget exits non-zero when it found nothing to do: the table it printed
    // is still the answer.
    const stdout = typeof err === 'object' && err !== null ? err.stdout : '';
    const updates = parseWingetUpgradeTable(stdout);
    if (updates.length > 0) {
      return { success: true, available: true, updates };
    }
    if (typeof stdout === 'string' && /no (?:upgrades?|updates?|installed package)|no se encontr/i.test(stdout)) {
      return { success: true, available: true, updates: [] };
    }
    const detail = errorDetail(err);
    return {
      success: false,
      error: typeof detail === 'string' ? detail : 'winget did not report a reason'
    };
  }
}

/**
 * Runs one upgrade. The id comes from the user's own list, but it is checked
 * here before it reaches the command line.
 * @param {unknown} id
 * @returns {Promise<{ success: true, id: string, output: string } | { success: false, id?: string, errorKey?: string, error?: string }>}
 */
export async function installSoftwareUpdate(id) {
  const value = typeof id === 'string' ? id.trim() : '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._+\-]{1,120}$/.test(value)) {
    return { success: false, errorKey: 'advInvalidPackage' };
  }

  try {
    const { stdout } = await execFileAsync(
      WINGET_BIN,
      [
        'upgrade',
        '--id',
        value,
        '-e',
        '--silent',
        '--accept-source-agreements',
        '--accept-package-agreements',
        '--disable-interactivity'
      ],
      { timeout: 900000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }
    );
    return { success: true, id: value, output: (stdout || '').trim() };
  } catch (err) {
    const detail = errorDetail(err);
    return {
      success: false,
      id: value,
      error: typeof detail === 'string' ? detail : 'winget did not report a reason'
    };
  }
}

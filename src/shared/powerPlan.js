/**
 * Performance profiles -> real Windows power schemes.
 *
 * The STD/GAME/MAX/ECO buttons used to be a label only and one of them (MAX)
 * pointed at a scheme id the host does not have, so choosing it failed
 * silently in the UI. Instead of guessing a GUID, the server asks Windows for
 * the schemes it actually has (`powercfg /list`) and matches the profile to a
 * scheme by name. A profile whose scheme is not installed stays unavailable
 * and says so; nothing is invented.
 *
 * Kept as plain ESM + JSDoc so the server and the tests share one
 * implementation.
 */

/** The profile ids the UI offers, in display order. */
export const POWER_PROFILE_IDS = ['balanced', 'gaming', 'performance', 'eco'];

/**
 * Scheme names each profile accepts, already normalized (lowercase, no
 * diacritics, single spaces). `powercfg` prints localized names, so the same
 * scheme can be "High performance" or "Alto rendimiento".
 */
const PROFILE_SCHEME_NAMES = {
  balanced: ['balanced', 'equilibrado', 'ausgeglichen', 'equilibre'],
  gaming: ['high performance', 'alto rendimiento', 'hohe leistung', 'hautes performances'],
  performance: ['ultimate performance', 'maximo rendimiento', 'maximale leistung', 'performances maximales'],
  eco: ['power saver', 'ahorro de energia', 'energiesparmodus', 'economiseur d energie']
};

/** What each profile asks for, for messages when the scheme is missing. */
export const PROFILE_SCHEME_LABEL = {
  balanced: 'Equilibrado (Balanced)',
  gaming: 'Alto rendimiento (High performance)',
  performance: 'Máximo rendimiento (Ultimate Performance)',
  eco: 'Ahorro de energía (Power saver)'
};

/**
 * @param {string} value
 * @returns {string}
 */
export function normalizeSchemeName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses `powercfg /list` output.
 *
 * Lines look like:
 *   Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance) *
 * The trailing `*` marks the active scheme.
 *
 * @param {string} stdout
 * @returns {{ schemes: { guid: string, name: string, active: boolean }[], active: { guid: string, name: string } | null }}
 */
export function parsePowerSchemeList(stdout) {
  const schemes = [];
  const lines = String(stdout || '').split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/GUID:\s*([0-9a-f-]{36})\s*\(([^)]*)\)\s*(\*?)\s*$/i);
    if (!match) continue;
    const active = match[3] === '*';
    schemes.push({ guid: match[1].toLowerCase(), name: match[2].trim(), active });
  }
  const activeScheme = schemes.find((scheme) => scheme.active) || null;
  return {
    schemes,
    active: activeScheme ? { guid: activeScheme.guid, name: activeScheme.name } : null
  };
}

/**
 * Finds the scheme a profile maps to. When the host has duplicates (Windows
 * lets you duplicate Ultimate Performance), the first one wins, so the result
 * is stable across calls.
 *
 * @param {{ guid: string, name: string }[]} schemes
 * @param {string} profile
 * @returns {{ guid: string, name: string } | null}
 */
export function matchProfilePlan(schemes, profile) {
  const wanted = PROFILE_SCHEME_NAMES[profile];
  if (!wanted || !Array.isArray(schemes)) return null;
  for (const scheme of schemes) {
    const name = normalizeSchemeName(scheme.name);
    if (wanted.includes(name)) return { guid: scheme.guid, name: scheme.name };
  }
  return null;
}

/**
 * Profiles the host can actually apply, with the scheme name when it has one.
 *
 * @param {{ guid: string, name: string }[]} schemes
 * @returns {{ id: string, available: boolean, plan: { guid: string, name: string } | null, expected: string }[]}
 */
export function describeProfiles(schemes) {
  return POWER_PROFILE_IDS.map((id) => ({
    id,
    available: matchProfilePlan(schemes, id) !== null,
    plan: matchProfilePlan(schemes, id),
    expected: PROFILE_SCHEME_LABEL[id]
  }));
}

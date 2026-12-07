/**
 * Value type names accepted by `reg.exe /t`.
 *
 * Only the canonical REG_* names work: `reg add ... /t DWord` (or `/t String`)
 * exits with "ERROR: Invalid syntax." and writes nothing. The catalog used those
 * aliases, so every registry tweak failed — invisibly, until the preset route
 * started reporting per-tweak failures. Normalise at the boundary so a typo can
 * never become a failed write again.
 */

const REG_TYPE_ALIASES = new Map([
  ['REG_SZ', 'REG_SZ'],
  ['SZ', 'REG_SZ'],
  ['STRING', 'REG_SZ'],
  ['REG_EXPAND_SZ', 'REG_EXPAND_SZ'],
  ['EXPAND_SZ', 'REG_EXPAND_SZ'],
  ['EXPANDSTRING', 'REG_EXPAND_SZ'],
  ['REG_MULTI_SZ', 'REG_MULTI_SZ'],
  ['MULTI_SZ', 'REG_MULTI_SZ'],
  ['MULTISTRING', 'REG_MULTI_SZ'],
  ['REG_DWORD', 'REG_DWORD'],
  ['DWORD', 'REG_DWORD'],
  ['REG_QWORD', 'REG_QWORD'],
  ['QWORD', 'REG_QWORD'],
  ['REG_BINARY', 'REG_BINARY'],
  ['BINARY', 'REG_BINARY'],
  ['REG_NONE', 'REG_NONE'],
  ['NONE', 'REG_NONE'],
]);

/** Every canonical name `normalizeRegistryType` can return. */
export const REG_VALUE_TYPES = Array.from(new Set(REG_TYPE_ALIASES.values()));

/**
 * Kept as DWORD rather than reg.exe's own REG_SZ default: every entry in the
 * catalog is a numeric flag, and an omitted type used to mean DWord.
 */
export const DEFAULT_REG_TYPE = 'REG_DWORD';

/**
 * @param {unknown} type
 * @returns {string} a canonical REG_* name
 */
export function normalizeRegistryType(type) {
  if (typeof type !== 'string') return DEFAULT_REG_TYPE;
  const key = type.trim().toUpperCase().replace(/[\s-]+/g, '_');
  return REG_TYPE_ALIASES.get(key) ?? DEFAULT_REG_TYPE;
}

/**
 * Compares the key set of every language against `es`.
 *
 * It runs as its own command (`npm run check:i18n`) instead of a vitest test:
 * a half-translated language should be visible when someone looks, but it must
 * not paint every unrelated test run red.
 *
 * Exit code 1 when a language lacks a key, has a key that `es` does not have,
 * or leaves a value empty. The output lists the keys.
 */
import { LANGUAGE_LABELS, TRANSLATIONS, type Language } from '../src/i18n/translations';

const REFERENCE: Language = 'es';
const OTHERS: Language[] = ['en', 'de', 'fr', 'it', 'pt', 'ja'];

const referenceKeys = Object.keys(TRANSLATIONS[REFERENCE]).sort();
const referenceSet = new Set(referenceKeys);

let failed = false;

console.log(`[check:i18n] ${REFERENCE}: ${referenceKeys.length} keys (reference)`);

if (referenceKeys.length === 0) {
  console.error('[check:i18n] the reference language has no keys');
  process.exit(1);
}

for (const language of OTHERS) {
  const keys = Object.keys(TRANSLATIONS[language]);
  const keySet = new Set(keys);
  const missing = referenceKeys.filter((key) => !keySet.has(key));
  const extra = keys.filter((key) => !referenceSet.has(key));
  const empty = keys.filter((key) => !String(TRANSLATIONS[language][key]).trim());
  const label = `${LANGUAGE_LABELS[language].name} (${language})`;

  if (!missing.length && !extra.length && !empty.length) {
    console.log(`[check:i18n] ${label}: ok, ${keys.length} keys`);
    continue;
  }

  failed = true;
  console.error(`[check:i18n] ${label}: ${missing.length} missing, ${extra.length} extra, ${empty.length} empty`);

  if (missing.length) {
    console.error(`[check:i18n]   missing (${missing.length}):`);
    for (const key of missing) console.error(`[check:i18n]     ${key}`);
  }
  if (extra.length) {
    console.error(`[check:i18n]   not in ${REFERENCE} (${extra.length}):`);
    for (const key of extra) console.error(`[check:i18n]     ${key}`);
  }
  if (empty.length) {
    console.error(`[check:i18n]   empty (${empty.length}):`);
    for (const key of empty) console.error(`[check:i18n]     ${key}`);
  }
}

if (failed) {
  console.error('[check:i18n] FAILED');
  process.exit(1);
}

console.log(`[check:i18n] ok: ${OTHERS.length + 1} languages, ${referenceKeys.length} keys each`);

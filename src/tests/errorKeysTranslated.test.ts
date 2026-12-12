import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES, TRANSLATIONS, type Language } from '../i18n/translations';

// An error key the server or the shared code sends to the panel must exist in
// every language: t() shows the raw key when it is missing, and neither tsc nor
// check:i18n looks at these literals.

const ROOTS = [path.resolve(__dirname, '../shared'), path.resolve(__dirname, '../../server')];

function listFiles(dir: string): string[] {
  const out: string[] = [];
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (/\.(ts|js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function errorKeys(): string[] {
  const keys = new Set<string>();
  for (const root of ROOTS) {
    for (const file of listFiles(root)) {
      const text = fs.readFileSync(file, 'utf8');
      for (const match of text.matchAll(/errorKey:\s*'([A-Za-z0-9_]+)'/g)) keys.add(match[1]);
    }
  }
  return [...keys].sort();
}

describe('error keys sent to the panel', () => {
  it('exist in the 7 languages', () => {
    const keys = errorKeys();

    expect(keys.length).toBeGreaterThan(0);
    for (const language of SUPPORTED_LANGUAGES) {
      const table: Record<string, string> = TRANSLATIONS[language as Language];
      const missing = keys.filter((key) => !String(table[key] ?? '').trim());
      expect({ language, missing }).toEqual({ language, missing: [] });
    }
  });
});

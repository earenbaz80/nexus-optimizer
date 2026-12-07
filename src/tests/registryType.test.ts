import { describe, expect, it } from 'vitest';
import {
  normalizeRegistryType,
  REG_VALUE_TYPES,
  DEFAULT_REG_TYPE
} from '../shared/registryType.js';
import { TWEAKS } from '../shared/tweaks.js';

describe('normalizeRegistryType', () => {
  it('mapea los alias que reg.exe rechaza con "Invalid syntax"', () => {
    expect(normalizeRegistryType('DWord')).toBe('REG_DWORD');
    expect(normalizeRegistryType('String')).toBe('REG_SZ');
    expect(normalizeRegistryType('QWord')).toBe('REG_QWORD');
    expect(normalizeRegistryType('ExpandString')).toBe('REG_EXPAND_SZ');
    expect(normalizeRegistryType('MultiString')).toBe('REG_MULTI_SZ');
    expect(normalizeRegistryType('Binary')).toBe('REG_BINARY');
  });

  it('deja intactos los nombres canónicos', () => {
    for (const type of REG_VALUE_TYPES) {
      expect(normalizeRegistryType(type)).toBe(type);
    }
  });

  it('ignora mayúsculas, espacios y guiones', () => {
    expect(normalizeRegistryType(' reg_dword ')).toBe('REG_DWORD');
    expect(normalizeRegistryType('reg-dword')).toBe('REG_DWORD');
    expect(normalizeRegistryType('Reg Sz')).toBe('REG_SZ');
  });

  it('cae al default cuando falta el tipo o no se reconoce', () => {
    expect(normalizeRegistryType(undefined)).toBe(DEFAULT_REG_TYPE);
    expect(normalizeRegistryType(null)).toBe(DEFAULT_REG_TYPE);
    expect(normalizeRegistryType('')).toBe(DEFAULT_REG_TYPE);
    expect(normalizeRegistryType('NoSuchType')).toBe(DEFAULT_REG_TYPE);
  });

  it('solo produce nombres REG_*', () => {
    expect(REG_VALUE_TYPES.length).toBeGreaterThan(0);
    for (const type of REG_VALUE_TYPES) expect(type).toMatch(/^REG_[A-Z_]+$/);
  });
});

describe('catálogo de tweaks', () => {
  const entries = TWEAKS.flatMap((tweak) => (tweak as { entries?: { name: string; type?: string }[] }).entries ?? []);

  it('declara los tipos ya canónicos, sin alias que reg.exe rechace', () => {
    expect(entries.length).toBeGreaterThan(40);
    const aliased = entries
      .filter((entry) => normalizeRegistryType(entry.type) !== entry.type)
      .map((entry) => `${entry.name}: ${entry.type}`);
    expect(aliased).toEqual([]);
  });

  it('usa únicamente tipos que el normalizador reconoce', () => {
    const types = new Set(entries.map((entry) => normalizeRegistryType(entry.type)));
    for (const type of types) expect(REG_VALUE_TYPES).toContain(type);
    expect(types.size).toBeGreaterThan(0);
  });
});

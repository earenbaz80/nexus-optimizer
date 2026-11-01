import { describe, it, expect } from 'vitest';

const PKG_RE = /^[a-z0-9][a-z0-9+.\-]+$/;
const UWP_RE = /^[A-Za-z0-9._+-]{1,128}$/;
const REG_KEY_RE = /^(HKEY_CURRENT_USER|HKEY_LOCAL_MACHINE|HKCU|HKLM)\\[A-Za-z0-9 _\-.\\{}(),+%#@]{1,512}$/;

describe('Linux package name validation', () => {
  it('accepts valid package names', () => {
    expect(PKG_RE.test('libc6')).toBe(true);
    expect(PKG_RE.test('python3.11')).toBe(true);
    expect(PKG_RE.test('libstdc++6')).toBe(true);
  });

  it('rejects shell injection', () => {
    expect(PKG_RE.test('foo; rm -rf /')).toBe(false);
    expect(PKG_RE.test('foo && bar')).toBe(false);
    expect(PKG_RE.test('foo`id`')).toBe(false);
  });

  it('rejects uppercase', () => {
    expect(PKG_RE.test('FooBar')).toBe(false);
  });
});

describe('UWP package name validation', () => {
  it('accepts valid UWP names', () => {
    expect(UWP_RE.test('Microsoft.WindowsCalculator')).toBe(true);
  });

  it('rejects injection', () => {
    expect(UWP_RE.test('foo; bar')).toBe(false);
  });
});
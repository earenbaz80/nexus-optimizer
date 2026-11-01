import { describe, it, expect } from 'vitest';
import { COMMAND_IDS, resolveCommandId, getCommandById } from '../shared/commandCatalog.js';

describe('commandCatalog', () => {
  it('has 12 command ids', () => {
    expect(COMMAND_IDS.length).toBe(12);
  });

  it('resolveCommandId matches exact id', () => {
    expect(resolveCommandId('sysinfo')).toBe('sysinfo');
  });

  it('resolveCommandId matches alias', () => {
    expect(resolveCommandId('uname')).toBe('sysinfo');
  });

  it('resolveCommandId is case-insensitive', () => {
    expect(resolveCommandId('HOSTNAME')).toBe('hostname');
  });

  it('resolveCommandId returns null for unknown', () => {
    expect(resolveCommandId('rm -rf /')).toBeNull();
  });

  it('resolveCommandId rejects injection attempts', () => {
    expect(resolveCommandId('hostname; whoami')).toBeNull();
  });

  it('getCommandById returns command spec', () => {
    const cmd = getCommandById('hostname');
    expect(cmd).not.toBeNull();
    expect(cmd!.id).toBe('hostname');
  });
});
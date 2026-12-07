import { describe, it, expect } from 'vitest';
import {
  isValidTaskName,
  isValidTaskPath,
  quotePowerShellLiteral,
  buildDisableScheduledTaskScript
} from '../shared/scheduledTask.js';

describe('scheduled task name validation', () => {
  it('accepts real Windows task names', () => {
    expect(isValidTaskName('ProgramDataUpdater')).toBe(true);
    expect(isValidTaskName('Adobe Acrobat Update Task')).toBe(true);
    expect(isValidTaskName('MicrosoftEdgeUpdateTaskMachineCore')).toBe(true);
    expect(isValidTaskName('Consolidator (2)')).toBe(true);
  });

  it('rejects a name containing a double quote', () => {
    expect(isValidTaskName('x"; Remove-Item C:\\ -Recurse; "')).toBe(false);
    expect(isValidTaskName('"].GetType()')).toBe(false);
  });

  it('rejects a name containing a single quote', () => {
    expect(isValidTaskName("O'Brien")).toBe(false);
  });

  it('rejects other PowerShell metacharacters and control chars', () => {
    expect(isValidTaskName('foo; bar')).toBe(false);
    expect(isValidTaskName('foo && bar')).toBe(false);
    expect(isValidTaskName('$(calc)')).toBe(false);
    expect(isValidTaskName('foo`id`')).toBe(false);
    expect(isValidTaskName('foo|bar')).toBe(false);
    expect(isValidTaskName('foo\nbar')).toBe(false);
    expect(isValidTaskName('..\\..\\evil')).toBe(false);
    expect(isValidTaskName('')).toBe(false);
    expect(isValidTaskName(' name')).toBe(false);
    expect(isValidTaskName(42)).toBe(false);
    expect(isValidTaskName(undefined)).toBe(false);
    expect(isValidTaskName('a'.repeat(201))).toBe(false);
  });
});

describe('scheduled task path validation', () => {
  it('accepts real task folders', () => {
    expect(isValidTaskPath('\\')).toBe(true);
    expect(isValidTaskPath('\\Microsoft\\Windows\\Application Experience\\')).toBe(true);
    expect(isValidTaskPath('\\Microsoft\\Windows\\Customer Experience Improvement Program\\')).toBe(true);
  });

  it('rejects paths with quotes or without a trailing backslash', () => {
    expect(isValidTaskPath('\\"; calc; "\\')).toBe(false);
    expect(isValidTaskPath("\\O'Brien\\")).toBe(false);
    expect(isValidTaskPath('\\Microsoft\\Windows')).toBe(false);
    expect(isValidTaskPath('Microsoft\\Windows\\')).toBe(false);
    expect(isValidTaskPath('\\..\\..\\')).toBe(false);
    expect(isValidTaskPath(undefined)).toBe(false);
  });
});

describe('disable-task script building', () => {
  it('embeds both values as single-quoted literals, never double-quoted', () => {
    const script = buildDisableScheduledTaskScript('ProgramDataUpdater', '\\Microsoft\\Windows\\');
    expect(script).toContain("-TaskName 'ProgramDataUpdater'");
    expect(script).toContain("-TaskPath '\\Microsoft\\Windows\\'");
    expect(script).not.toContain('-TaskName "');
  });

  it('defaults the path to the root folder', () => {
    expect(buildDisableScheduledTaskScript('Foo')).toContain("-TaskPath '\\'");
  });

  it('escapes single quotes by doubling them', () => {
    expect(quotePowerShellLiteral("O'Brien")).toBe("'O''Brien'");
    expect(buildDisableScheduledTaskScript("a'; calc; 'b")).toContain("'a''; calc; ''b'");
  });
});

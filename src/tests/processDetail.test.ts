import { describe, expect, it } from 'vitest';
import { isSafeTaskCommand, parseProcessList } from '../../src/shared/processDetail.js';

describe('isSafeTaskCommand', () => {
  it('acepta una ruta con espacios', () => {
    expect(isSafeTaskCommand('C:\\Program Files\\Notepad++\\notepad++.exe')).toBe(true);
  });

  it('acepta acentos y comillas dobles', () => {
    expect(isSafeTaskCommand('C:\\Programas\\Diseño "2024"\\app.exe')).toBe(true);
  });

  it('rechaza una cadena vacía y solo espacios', () => {
    expect(isSafeTaskCommand('')).toBe(false);
    expect(isSafeTaskCommand('   ')).toBe(false);
  });

  it('rechaza operadores y variables del shell', () => {
    expect(isSafeTaskCommand('cmd.exe & whoami')).toBe(false);
    expect(isSafeTaskCommand('a.exe | b.exe')).toBe(false);
    expect(isSafeTaskCommand('echo %PATH%')).toBe(false);
  });

  it('rechaza saltos de línea y textos de más de 260 caracteres', () => {
    expect(isSafeTaskCommand('a.exe\nb.exe')).toBe(false);
    expect(isSafeTaskCommand('a'.repeat(261))).toBe(false);
    expect(isSafeTaskCommand(42)).toBe(false);
  });
});

describe('parseProcessList', () => {
  it('lee una sola fila, que ConvertTo-Json devuelve como objeto', () => {
    const rows = parseProcessList({ Id: 4242, ProcessName: 'chrome', CPU: 12.34, WorkingSet64: 524288 });
    expect(rows).toEqual([{ pid: 4242, name: 'chrome', cpuSeconds: 12.3, workingSetBytes: 524288 }]);
  });

  it('lee una lista y descarta las filas sin pid o sin nombre', () => {
    const rows = parseProcessList(
      JSON.stringify([
        { Id: 8, ProcessName: 'svchost', CPU: null, WorkingSet64: 1048576 },
        { Id: 0, ProcessName: 'nulo' },
        { Id: 12, ProcessName: '' }
      ])
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({ pid: 8, name: 'svchost', cpuSeconds: null, workingSetBytes: 1048576 });
  });

  it('devuelve una lista vacía con texto vacío o dañado', () => {
    expect(parseProcessList('')).toEqual([]);
    expect(parseProcessList('no es json')).toEqual([]);
  });
});

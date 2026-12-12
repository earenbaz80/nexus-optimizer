import { describe, expect, it } from 'vitest';
import { parseWingetUpgradeTable } from '../shared/softwareUpdates.js';

/**
 * winget pads its columns: each one starts where the header label starts. The
 * rows below are built the same way, so the parser reads the same positions a
 * real `winget upgrade` prints.
 */
const COLUMNS = [
  { label: 'Name', width: 34 },
  { label: 'Id', width: 30 },
  { label: 'Version', width: 13 },
  { label: 'Available', width: 13 },
  { label: 'Source', width: 10 }
];

const pad = (text: string, width: number) => text.padEnd(width);

function row(cells: string[]): string {
  return cells.map((cell, index) => pad(cell, COLUMNS[index].width)).join('');
}

function header(withSource = true): string {
  const columns = withSource ? COLUMNS : COLUMNS.slice(0, 4);
  return columns.map((column) => pad(column.label, column.width)).join('');
}

const RULER = '-'.repeat(COLUMNS.reduce((total, column) => total + column.width, 0));

describe('parseWingetUpgradeTable', () => {
  it('lee las columnas por la posición del encabezado', () => {
    const text = [header(), RULER, row(['7-Zip 23.01 (x64)', '7zip.7zip', '23.01', '24.08', 'winget']), ''].join('\r\n');

    expect(parseWingetUpgradeTable(text)).toEqual([
      { id: '7zip.7zip', name: '7-Zip 23.01 (x64)', current: '23.01', available: '24.08', source: 'winget' }
    ]);
  });

  it('deja vacía la columna Available cuando winget no la informa', () => {
    const text = [header(), RULER, row(['Microsoft PowerToys', 'Microsoft.PowerToys', '0.85.0', '', 'winget']), ''].join('\n');
    const [first] = parseWingetUpgradeTable(text);

    expect(first).toEqual({
      id: 'Microsoft.PowerToys',
      name: 'Microsoft PowerToys',
      current: '0.85.0',
      available: '',
      source: 'winget'
    });
  });

  it('descarta la línea de resumen y la nota final con su fila', () => {
    const text = [
      header(),
      RULER,
      row(['7-Zip 23.01 (x64)', '7zip.7zip', '23.01', '24.08', 'winget']),
      '2 upgrades available.',
      'The following packages have an upgrade available, but require explicit targeting:',
      `  ${row(['Git.Git', 'Git.Git', '2.44.0', '2.45.1', 'winget'])}`,
      ''
    ].join('\n');

    expect(parseWingetUpgradeTable(text).map((item) => item.id)).toEqual(['7zip.7zip', 'Git.Git']);
  });

  it('no devuelve filas de un texto vacío o sin tabla', () => {
    expect(parseWingetUpgradeTable('')).toEqual([]);
    expect(parseWingetUpgradeTable('No installed package found matching input criteria.')).toEqual([]);
    expect(parseWingetUpgradeTable('No se encontró ningún paquete instalado.')).toEqual([]);
    expect(parseWingetUpgradeTable(null)).toEqual([]);
  });

  it('lee una tabla sin columna Source', () => {
    const text = [
      header(false),
      RULER,
      row(['Notepad++', 'Notepad++.Notepad++', '8.6.4', '8.6.9']),
      ''
    ].join('\n');

    expect(parseWingetUpgradeTable(text)).toEqual([
      { id: 'Notepad++.Notepad++', name: 'Notepad++', current: '8.6.4', available: '8.6.9', source: '' }
    ]);
  });

  it('descarta una fila que no sigue las columnas', () => {
    const text = [
      header(),
      RULER,
      '   solo un texto suelto',
      row(['VLC media player', 'VideoLAN.VLC', '3.0.20', '3.0.21', 'winget']),
      ''
    ].join('\n');

    const rows = parseWingetUpgradeTable(text);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('VideoLAN.VLC');
  });

  it('no repite filas si winget imprime el encabezado dos veces', () => {
    const text = [
      header(),
      RULER,
      row(['WinMerge', 'WinMerge.WinMerge', '2.16.40', '2.16.42', 'winget']),
      header(),
      RULER,
      row(['PuTTY', 'PuTTY.PuTTY', '0.80', '0.81', 'winget']),
      ''
    ].join('\n');

    expect(parseWingetUpgradeTable(text).map((item) => item.id)).toEqual(['WinMerge.WinMerge', 'PuTTY.PuTTY']);
  });

  it('mantiene nombres con paréntesis y espacios internos', () => {
    const text = [
      header(),
      RULER,
      row(['Visual Studio Code (User)', 'Microsoft.VisualStudioCode', '1.89.0', '1.90.0', 'winget']),
      ''
    ].join('\n');

    const [first] = parseWingetUpgradeTable(text);
    expect(first.name).toBe('Visual Studio Code (User)');
    expect(first.id).toBe('Microsoft.VisualStudioCode');
  });
});

import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isAllowedTaskPath,
  isSafeTaskCommand,
  parseProcessList,
  startTask
} from '../../src/shared/processDetail.js';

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

describe('isAllowedTaskPath', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-task-whitelist-'));
  const mkdir = (rel: string): string => {
    const full = path.join(root, rel);
    fs.mkdirSync(full, { recursive: true });
    return fs.realpathSync(full);
  };
  const mkfile = (rel: string): string => {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, 'MZ');
    return fs.realpathSync(full);
  };

  const programFiles = mkdir('Program Files');
  const programFilesX86 = mkdir('Program Files (x86)');
  const localAppData = mkdir('LocalAppData');
  const systemRoot = mkdir('Windows');
  const other = mkdir('Other');

  const env: NodeJS.ProcessEnv = {
    ProgramFiles: programFiles,
    'ProgramFiles(x86)': programFilesX86,
    LOCALAPPDATA: localAppData,
    SystemRoot: systemRoot
  };

  const appExe = mkfile('Program Files/Good App/app.exe');
  const legacyCom = mkfile('Program Files (x86)/Legacy/tool.com');
  const localExe = mkfile('LocalAppData/Programs/LocalTool/tool.exe');
  const notepad = mkfile('Windows/System32/notepad.exe');
  const unsafeSystem = mkfile('Windows/System32/evil.exe');
  const shellInProgramFiles = mkfile('Program Files/Good App/cmd.exe');
  const scriptInProgramFiles = mkfile('Program Files/Good App/run.bat');
  const outsideExe = mkfile('Other/tool.exe');
  const folderNamedExe = mkdir('Program Files/Folder.exe');

  const link = path.join(programFiles, 'LinkApp');
  let linkCreated = false;
  try {
    fs.symlinkSync(other, link, process.platform === 'win32' ? 'junction' : 'dir');
    linkCreated = true;
  } catch {
    linkCreated = false;
  }

  afterAll(() => {
    if (linkCreated) {
      try {
        fs.unlinkSync(link);
      } catch {
        try {
          fs.rmdirSync(link);
        } catch {
          // ya no existe
        }
      }
    }
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('acepta un .exe real dentro de Program Files, Program Files (x86) y Programas locales', () => {
    expect(isAllowedTaskPath(appExe, env)).toBe(true);
    expect(isAllowedTaskPath(legacyCom, env)).toBe(true);
    expect(isAllowedTaskPath(localExe, env)).toBe(true);
  });

  it('acepta solo los accesorios permitidos de System32', () => {
    expect(isAllowedTaskPath(notepad, env)).toBe(true);
    expect(isAllowedTaskPath(unsafeSystem, env)).toBe(false);
  });

  it('rechaza shells aunque estén dentro de Program Files', () => {
    expect(isAllowedTaskPath(shellInProgramFiles, env)).toBe(false);
  });

  it('rechaza extensiones que no son .exe ni .com y carpetas con nombre .exe', () => {
    expect(isAllowedTaskPath(scriptInProgramFiles, env)).toBe(false);
    expect(isAllowedTaskPath(folderNamedExe, env)).toBe(false);
  });

  it('rechaza rutas fuera de las raíces permitidas', () => {
    expect(isAllowedTaskPath(outsideExe, env)).toBe(false);
  });

  it('rechaza rutas relativas, con .., inexistentes, vacías o de más de 260 caracteres', () => {
    expect(isAllowedTaskPath('Program Files/Good App/app.exe', env)).toBe(false);
    expect(isAllowedTaskPath(path.join(programFiles, '..', 'Other', 'tool.exe'), env)).toBe(false);
    expect(isAllowedTaskPath(path.join(programFiles, 'Good App', 'missing.exe'), env)).toBe(false);
    expect(isAllowedTaskPath('', env)).toBe(false);
    expect(isAllowedTaskPath(42, env)).toBe(false);
    expect(isAllowedTaskPath(`${appExe}${'a'.repeat(261)}`, env)).toBe(false);
  });

  it('rechaza una ruta que sale de la raíz a través de un enlace', () => {
    if (!linkCreated) return;
    expect(isAllowedTaskPath(path.join(link, 'tool.exe'), env)).toBe(false);
  });

  it.skipIf(process.platform !== 'win32')('startTask rechaza una ruta prohibida sin ejecutar PowerShell', async () => {
    const result = await startTask('C:\\Windows\\System32\\cmd.exe');
    expect(result).toEqual({ success: false, errorKey: 'advTaskPathNotAllowed' });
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

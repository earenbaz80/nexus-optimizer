import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  executeKillProcess: vi.fn(async (pid: number) => ({ success: true, message: `Proceso con PID ${pid} terminado.` })),
}));

vi.mock('../../electron/systemEngine.js', () => ({
  executeKillProcess: mocks.executeKillProcess,
}));

import { handleKillProcess, registerKillProcessIpc } from '../../electron/killProcessIpc.js';
import { PROTECTED_PROCESSES } from '../shared/processKill.js';

/**
 * The packaged app killed any PID the renderer sent; only the local API had the
 * PROTECTED_PROCESSES list. These tests go through the registered IPC channel,
 * as the renderer does, and check that the .exe refuses lsass.exe and the rest
 * of the shared list before anything runs.
 */

type Handler = (event: unknown, pid: unknown) => unknown;

function createFakeIpcMain() {
  const handlers = new Map<string, Handler>();
  return {
    handlers,
    handle: (channel: string, handler: Handler) => {
      handlers.set(channel, handler);
    },
  };
}

function registerWith(name: string) {
  const ipcMain = createFakeIpcMain();
  const killProcess = vi.fn(async () => ({ success: true, message: 'terminado' }));
  registerKillProcessIpc(ipcMain, { getProcessName: async () => name, killProcess });
  const handler = ipcMain.handlers.get('system:kill-process');
  if (!handler) throw new Error('system:kill-process no quedó registrado');
  return { handler, killProcess };
}

describe('system:kill-process IPC', () => {
  beforeEach(() => {
    mocks.executeKillProcess.mockClear();
  });

  it('rejects lsass.exe before calling taskkill', async () => {
    const { handler, killProcess } = registerWith('lsass.exe');

    const result = (await handler({}, 744)) as {
      success: boolean;
      messageKey: string;
      messageParams: { name: string };
    };

    expect(result.success).toBe(false);
    expect(result.messageKey).toBe('hostCriticalProcess');
    expect(result.messageParams.name).toBe('lsass.exe');
    expect(killProcess).not.toHaveBeenCalled();
    expect(mocks.executeKillProcess).not.toHaveBeenCalled();
  });

  it('rejects the name regardless of case', async () => {
    const { handler, killProcess } = registerWith('LSASS.EXE');

    const result = (await handler({}, 744)) as { success: boolean };

    expect(result.success).toBe(false);
    expect(killProcess).not.toHaveBeenCalled();
  });

  it('rejects every name of the shared PROTECTED_PROCESSES list', async () => {
    expect(PROTECTED_PROCESSES.has('lsass.exe')).toBe(true);

    for (const name of PROTECTED_PROCESSES) {
      const { handler, killProcess } = registerWith(name);
      const result = (await handler({}, 1234)) as { success: boolean };
      expect(result.success).toBe(false);
      expect(killProcess).not.toHaveBeenCalled();
    }
  });

  it('still kills a normal process', async () => {
    const { handler, killProcess } = registerWith('notepad.exe');

    const result = (await handler({}, 4242)) as { success: boolean };

    expect(killProcess).toHaveBeenCalledWith(4242);
    expect(result.success).toBe(true);
  });

  it('rejects an invalid PID', async () => {
    const { handler, killProcess } = registerWith('notepad.exe');

    expect(((await handler({}, 4)) as { success: boolean }).success).toBe(false);
    expect(((await handler({}, 'x')) as { success: boolean }).success).toBe(false);
    expect(killProcess).not.toHaveBeenCalled();
  });

  it('reports an unknown PID instead of killing it', async () => {
    const ipcMain = createFakeIpcMain();
    const killProcess = vi.fn(async () => ({ success: true, message: 'terminado' }));
    registerKillProcessIpc(ipcMain, { getProcessName: async () => null, killProcess });
    const handler = ipcMain.handlers.get('system:kill-process') as Handler;

    const result = (await handler({}, 999999)) as {
      success: boolean;
      messageKey: string;
      messageParams: { pid: number };
    };

    expect(result.success).toBe(false);
    expect(result.messageKey).toBe('hostNoProcess');
    expect(result.messageParams.pid).toBe(999999);
    expect(killProcess).not.toHaveBeenCalled();
  });

  it('handleKillProcess defaults to the real executor when no dependencies are given', async () => {
    const result = await handleKillProcess(4242, { getProcessName: async () => 'notepad.exe' });

    expect(mocks.executeKillProcess).toHaveBeenCalledWith(4242);
    expect(result.success).toBe(true);
  });
});

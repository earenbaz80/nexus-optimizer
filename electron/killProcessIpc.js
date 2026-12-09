/**
 * Kill handler of the packaged app (`system:kill-process`).
 *
 * It used to call taskkill on any PID the renderer sent. It now resolves the
 * name first and refuses the shared PROTECTED_PROCESSES list, exactly like the
 * local API in server.ts.
 */

import { executeKillProcess } from './systemEngine.js';
import { isProtectedProcessName, readProcessName } from '../src/shared/processKill.js';

/**
 * Validates the request, then kills. Nothing runs for a critical process.
 *
 * @param {unknown} pid Raw value from the renderer.
 * @param {{ getProcessName?: (pid: number) => Promise<string | null>, killProcess?: (pid: number) => Promise<any> }} [deps]
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export async function handleKillProcess(pid, deps = {}) {
  const getProcessName = deps.getProcessName ?? readProcessName;
  const killProcess = deps.killProcess ?? executeKillProcess;

  const id = Number(pid);
  if (!Number.isInteger(id) || id <= 4) {
    return { success: false, messageKey: 'hostInvalidPid', messageParams: { pid: String(pid) } };
  }

  const name = await getProcessName(id);
  if (!name) {
    return { success: false, messageKey: 'hostNoProcess', messageParams: { pid: id } };
  }
  if (isProtectedProcessName(name)) {
    return { success: false, messageKey: 'hostCriticalProcess', messageParams: { name } };
  }

  return killProcess(id);
}

/**
 * @param {{ handle: (channel: string, handler: (event: unknown, pid: unknown) => unknown) => void }} ipcMain
 * @param {Parameters<typeof handleKillProcess>[1]} [deps] Only for tests.
 */
export function registerKillProcessIpc(ipcMain, deps = {}) {
  ipcMain.handle('system:kill-process', async (_event, pid) => handleKillProcess(pid, deps));
}

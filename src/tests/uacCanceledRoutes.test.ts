// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { resetAdminCache } from '../shared/privileges.js';

/**
 * Route-level proof that the elevated actions which were not covered by the
 * real UAC prompts answer with `hostElevationCanceled` when the person
 * dismisses the prompt, and that no change runs.
 *
 * child_process is stubbed end to end: every non-elevated attempt is denied,
 * the UAC launcher answers 1223 (canceled by the user), and no command that
 * changes state ever succeeds. The profile and the startup backup point to a
 * temporary folder, so the host is untouched.
 */

const control = vi.hoisted(() => ({
  launches: 0,
  deniedMutations: [] as string[]
}));

vi.mock('child_process', () => {
  const run = (...args: unknown[]) => {
    const command = String(args[0] ?? '');
    const callArgs = Array.isArray(args[1]) ? (args[1] as string[]) : [];
    const callback = args[args.length - 1] as
      | ((error: Error | null, stdout: unknown, stderr?: string) => void)
      | undefined;
    const reply = (error: Error | null, stdout = '', stderr = '') => {
      if (typeof callback === 'function') callback(error, { stdout, stderr }, stderr);
    };
    const lower = command.toLowerCase();
    const encodedAt = callArgs.indexOf('-EncodedCommand');
    const encodedScript =
      encodedAt !== -1
        ? Buffer.from(String(callArgs[encodedAt + 1] ?? ''), 'base64').toString('utf16le')
        : '';
    const commandAt = callArgs.indexOf('-Command');
    const psCommand = commandAt !== -1 ? String(callArgs[commandAt + 1] ?? '') : '';
    const fileAt = callArgs.indexOf('-File');
    const permissionDenied = (text: string) => {
      const denied = new Error('Command failed: Access is denied.') as Error & {
        stderr?: string;
        code?: number;
      };
      denied.stderr = text;
      denied.code = 5;
      return reply(denied);
    };

    if (lower.includes('whoami')) {
      return reply(null, 'S-1-16-8192'); // token no elevado
    }
    if (lower.includes('tasklist')) {
      return reply(null, ''); // ningún consent.exe abierto
    }
    if (lower.includes('reg.exe')) {
      if (callArgs[0] === 'query') {
        const key = String(callArgs[1] ?? '');
        // La lista de arranque devuelve un valor legible; el resto, vacío,
        // para no crear archivos de respaldo fuera del perfil temporal.
        if (key.toLowerCase().includes('currentversion\\run')) {
          return reply(
            null,
            '\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\r\n' +
              '    NexusTest    REG_SZ    C:\\Temp\\demo.exe\r\n'
          );
        }
        return reply(null, '');
      }
      // Cualquier escritura sin privilegios falla y dispara el aviso de UAC.
      control.deniedMutations.push(`${lower} ${callArgs.join(' ')}`);
      const denied = new Error('Command failed: Access is denied.') as Error & {
        stderr?: string;
        code?: number;
      };
      denied.stderr = 'Access is denied.';
      denied.code = 5;
      return reply(denied);
    }
    if (lower.includes('pnputil')) {
      control.deniedMutations.push(`${lower} ${callArgs.join(' ')}`);
      return permissionDenied('Access is denied.');
    }
    if (lower.includes('sc.exe') && callArgs[0] === 'config') {
      control.deniedMutations.push(`sc.exe ${callArgs.join(' ')}`);
      return permissionDenied('Access is denied.');
    }
    if (lower.includes('netsh')) {
      control.deniedMutations.push(`netsh ${callArgs.join(' ')}`);
      return permissionDenied('Access is denied.');
    }
    if (lower.includes('powercfg')) {
      if (callArgs.some((arg) => arg.toLowerCase() === '/setactive')) {
        control.deniedMutations.push(`powercfg ${callArgs.join(' ')}`);
        return permissionDenied('Access is denied.');
      }
      return reply(
        null,
        [
          'Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced) *',
          'Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)',
          'Power Scheme GUID: a1841308-3541-4fab-bc81-f71556f20b4a  (Power saver)'
        ].join('\n')
      );
    }
    if (lower.includes('powershell')) {
      if (callArgs.includes('-EncodedCommand')) {
        // Las rutas de características y AppX fallan con "requires elevation"
        // en el primer intento y entonces piden el aviso de UAC.
        if (/WindowsOptionalFeature|Remove-AppxPackage/i.test(encodedScript)) {
          return permissionDenied('The requested operation requires elevation.');
        }
        return reply(null, 'stub-output');
      }
      if (fileAt !== -1) {
        control.deniedMutations.push(`powershell -File ${callArgs[fileAt + 1] ?? ''}`);
        return permissionDenied('Access is denied.');
      }
      if (psCommand.includes('Start-Process')) {
        // Lanzador de UAC: el usuario cancela el aviso (1223).
        control.launches += 1;
        const canceled = new Error(
          'Command failed: powershell.exe -Command Start-Process (The operation was canceled by the user.)'
        ) as Error & { stdout?: string };
        canceled.stdout = 'The operation was canceled by the user.';
        return reply(canceled);
      }
      if (psCommand.includes('Get-NetAdapter')) {
        return reply(null, 'Ethernet');
      }
      return reply(null, 'stub-output');
    }
    return reply(null, 'stub-output');
  };

  return { exec: run, execFile: run };
});

// El perfil temporal se fija antes de cargar el servidor: la copia de arranque
// y la carpeta de respaldos de drivers se resuelven desde estas variables.
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-uac-routes-'));
const HOME = path.join(PROFILE, 'User');
const ORIGINAL_ENV = {
  APPDATA: process.env.APPDATA,
  USERPROFILE: process.env.USERPROFILE,
  HOME: process.env.HOME
};
process.env.APPDATA = path.join(PROFILE, 'Roaming');
process.env.USERPROFILE = HOME;
process.env.HOME = HOME;
fs.mkdirSync(process.env.APPDATA, { recursive: true });
fs.mkdirSync(HOME, { recursive: true });

const TOKEN = 'uac-canceled-routes-token';
const COOKIE = `nexus_session=${TOKEN}`;

let server: Server | undefined;
let base = '';

function post(route: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  return fetch(base + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
    body: JSON.stringify(body)
  }).then(async (res) => ({
    status: res.status,
    body: (await res.json().catch(() => ({}))) as Record<string, unknown>
  }));
}

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  process.env.NEXUS_API_TOKEN = TOKEN;

  const { createApp } = await import('../../server');
  const app = await createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server!.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
});

beforeEach(() => {
  resetAdminCache();
  control.launches = 0;
  control.deniedMutations.length = 0;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    fs.rmSync(PROFILE, { recursive: true, force: true });
  } catch {
    // Un perfil temporal que quede es inofensivo.
  }
});

describe('rutas elevadas con UAC cancelado', () => {
  it('registry/fix devuelve la clave de cancelación y no borra nada', async () => {
    const { status, body } = await post('/api/system/registry/fix', {
      key: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      valueName: 'NexusTest'
    });

    expect(status).toBe(200);
    expect(body.success).toBe(false);
    expect(body.messageKey).toBe('hostRegistryFixError');
    expect((body.messageParams as { message?: unknown })?.message).toEqual({
      key: 'hostElevationCanceled'
    });
    expect(JSON.stringify(body)).not.toContain('canceled by the user');
    expect(control.launches).toBe(1);
    expect(control.deniedMutations.some((line) => line.includes('reg.exe delete'))).toBe(true);
  });

  it('startup/toggle devuelve la clave de cancelación y no borra la entrada', async () => {
    const { status, body } = await post('/api/system/startup/toggle', {
      regKey: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
      valueName: 'NexusTest',
      enabled: false
    });

    expect(status).toBe(200);
    expect(body.success).toBe(false);
    expect(body.messageKey).toBe('hostStartupError');
    expect((body.messageParams as { message?: unknown })?.message).toEqual({
      key: 'hostElevationCanceled'
    });
    expect(JSON.stringify(body)).not.toContain('canceled by the user');
    expect(control.launches).toBe(1);
    expect(control.deniedMutations.some((line) => line.includes('reg.exe delete'))).toBe(true);
  });

  it('drivers/backup/export devuelve la clave de cancelación y limpia la carpeta vacía', async () => {
    const backupDir = path.join(HOME, 'Documents', 'NexusOptimizer', 'drivers-backup');

    const { status, body } = await post('/api/system/drivers/backup/export', {});

    expect(status).toBe(200);
    expect(body).toEqual({ success: false, errorKey: 'hostElevationCanceled' });
    expect(control.launches).toBe(1);
    expect(control.deniedMutations.some((line) => line.includes('pnputil'))).toBe(true);
    expect(fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : []).toEqual([]);
  });

  it('drivers/backup/restore devuelve la clave de cancelación y deja el respaldo igual', async () => {
    const folder = path.join(HOME, 'Documents', 'NexusOptimizer', 'drivers-backup', 'backup-uac');
    fs.mkdirSync(folder, { recursive: true });
    const inf = path.join(folder, 'oem1.inf');
    fs.writeFileSync(inf, 'not a real driver package');

    const { status, body } = await post('/api/system/drivers/backup/restore', { folder });

    expect(status).toBe(200);
    expect(body).toMatchObject({
      success: false,
      added: 0,
      failed: 0,
      canceled: true,
      errorKey: 'hostElevationCanceled'
    });
    expect(control.launches).toBe(1);
    expect(control.deniedMutations).toEqual([]);
    expect(fs.existsSync(inf)).toBe(true);
  });

  it('features/toggle devuelve la clave de cancelación sin cambiar la característica', async () => {
    const { status, body } = await post('/api/system/features/toggle', {
      featureName: 'NetFx3',
      enable: true
    });

    expect(status).toBe(500);
    expect(body).toEqual({ success: false, errorKey: 'hostElevationCanceled' });
    expect(control.launches).toBe(1);
  });

  it('appx/remove devuelve la clave de cancelación sin quitar el paquete', async () => {
    const { status, body } = await post('/api/system/appx/remove', {
      packageFullName: 'Microsoft.NexusTest_1.0.0.0_x64__test'
    });

    expect(status).toBe(500);
    expect(body).toEqual({ success: false, errorKey: 'hostElevationCanceled' });
    expect(control.launches).toBe(1);
  });

  it('scheduled-tasks/disable devuelve la clave de cancelación sin tocar la tarea', async () => {
    const { status, body } = await post('/api/system/scheduled-tasks/disable', {
      taskName: 'ProgramDataUpdater',
      taskPath: '\\'
    });

    expect(status).toBe(500);
    expect(body).toEqual({ success: false, errorKey: 'hostElevationCanceled' });
    expect(control.launches).toBe(1);
  });

  it('win-services/set devuelve la clave de cancelación sin cambiar el servicio', async () => {
    const { status, body } = await post('/api/system/win-services/set', {
      name: 'Spooler',
      startupType: 'Manual'
    });

    expect(status).toBe(500);
    expect(body).toEqual({ success: false, errorKey: 'hostElevationCanceled' });
    expect(control.launches).toBe(1);
    expect(control.deniedMutations.some((line) => line.includes('sc.exe config'))).toBe(true);
  });

  it('dns/set devuelve la clave de cancelación sin cambiar el DNS', async () => {
    const { status, body } = await post('/api/system/dns/set', { primary: '1.1.1.1' });

    expect(status).toBe(500);
    expect(body).toEqual({ success: false, errorKey: 'hostElevationCanceled' });
    expect(control.launches).toBe(1);
    expect(control.deniedMutations.some((line) => line.includes('netsh'))).toBe(true);
  });

  it('network/tcp-tune devuelve la clave de cancelación sin tocar el stack TCP', async () => {
    const { status, body } = await post('/api/system/network/tcp-tune', {});

    expect(status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.messageKey).toBe('hostTcpError');
    expect((body.messageParams as { message?: unknown })?.message).toEqual({
      key: 'hostElevationCanceled'
    });
    expect(control.launches).toBe(1);
    expect(control.deniedMutations.some((line) => line.includes('netsh'))).toBe(true);
  });

  it('drivers/scan devuelve la clave de cancelación sin escanear dispositivos', async () => {
    const { status, body } = await post('/api/system/drivers/scan', {});

    expect(status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.messageKey).toBe('hostScanError');
    expect((body.messageParams as { message?: unknown })?.message).toEqual({
      key: 'hostElevationCanceled'
    });
    expect(control.launches).toBe(1);
    expect(control.deniedMutations.some((line) => line.includes('pnputil'))).toBe(true);
  });

  it('power-plan devuelve la clave de cancelación sin cambiar el plan activo', async () => {
    const { status, body } = await post('/api/system/power-plan', { profile: 'gaming' });

    expect(status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.messageKey).toBe('hostPowerChangeError');
    expect((body.messageParams as { message?: unknown })?.message).toEqual({
      key: 'hostElevationCanceled'
    });
    expect(control.launches).toBe(1);
    expect(control.deniedMutations.some((line) => line.includes('powercfg') && line.includes('/setactive'))).toBe(
      true
    );
  });
});

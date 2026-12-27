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
      const denied = new Error('Command failed: Access is denied.') as Error & {
        stderr?: string;
        code?: number;
      };
      denied.stderr = 'Access is denied.';
      denied.code = 5;
      return reply(denied);
    }
    if (lower.includes('powershell') && callArgs.includes('-Command')) {
      // Lanzador de UAC: el usuario cancela el aviso (1223).
      control.launches += 1;
      const canceled = new Error(
        'Command failed: powershell.exe -Command Start-Process (The operation was canceled by the user.)'
      ) as Error & { stdout?: string };
      canceled.stdout = 'The operation was canceled by the user.';
      return reply(canceled);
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
});

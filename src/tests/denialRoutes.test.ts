// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { resetAdminCache } from '../shared/privileges.js';

/**
 * Route-level proof that a Windows denial on these two actions comes back as a
 * key, not as the OS sentence in the language of the machine: the body is
 * exactly `{ success: false, errorKey }`, so no raw text can reach the toast.
 *
 * Every command is stubbed: these tests never touch a task, a package or UAC.
 */

/** `denied` fails like German Windows does (code 5); otherwise a plain failure. */
const control = vi.hoisted(() => ({ denied: true }));

vi.mock('child_process', () => {
  const run = (file: string, _args: string[], _options: unknown, callback: (...args: unknown[]) => void) => {
    if (String(file).includes('whoami')) {
      // `promisify` has no custom handler here, so the result is one value:
      // the elevated answer, shaped as the helper expects it.
      return callback(null, { stdout: 'S-1-16-12288', stderr: '' });
    }
    const failed = new Error('Command failed') as Error & { code?: number; stderr?: string };
    if (control.denied) {
      // The sentence is localized; the code is the same on every language.
      failed.stderr = 'Zugriff verweigert.';
      failed.code = 5;
    } else {
      failed.code = 1;
      failed.message = 'Deployment failed with HRESULT: 0x80073CF1';
    }
    return callback(failed, '', failed.stderr ?? '');
  };

  return { exec: run, execFile: run };
});

const TOKEN = 'denial-routes-token';
const COOKIE = `nexus_session=${TOKEN}`;

let server: Server | undefined;
let base = '';

async function post(path: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
    body: JSON.stringify(body)
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body: payload };
}

/** The two actions that run PowerShell behind the elevation helper. */
const ROUTES = [
  {
    path: '/api/system/scheduled-tasks/disable',
    payload: { taskName: 'NexusTest', taskPath: '\\' }
  },
  {
    path: '/api/system/appx/remove',
    payload: { packageFullName: 'Microsoft.NexusTest_1.0.0.0_x64__test' }
  }
];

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
  control.denied = true;
  resetAdminCache();
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe('denegación de Windows en una ruta con elevación', () => {
  it.each(ROUTES)('$path devuelve solo la clave, sin el texto del sistema', async ({ path, payload }) => {
    const { status, body } = await post(path, payload);

    expect(status).toBe(500);
    expect(body).toEqual({ success: false, errorKey: 'hostElevationDenied' });
  });

  it('deja el texto cuando el fallo no es de permisos', async () => {
    control.denied = false;

    const { status, body } = await post(ROUTES[1].path, ROUTES[1].payload);

    expect(status).toBe(500);
    expect(body).toEqual({
      success: false,
      errorKey: undefined,
      errorParams: undefined,
      error: 'Deployment failed with HRESULT: 0x80073CF1'
    });
  });
});

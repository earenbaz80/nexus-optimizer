// @vitest-environment node
import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { resetAdminCache } from '../shared/privileges.js';

/**
 * `enable` used to be read as a truthy value: the string "false" turned a
 * feature ON. The route now accepts only a real boolean, and these tests prove
 * that a bad type is refused before any command runs.
 */

const control = vi.hoisted(() => ({
  /** Every PowerShell script the route built, decoded. */
  scripts: [] as string[],
  /** What `Get-WindowsOptionalFeature` answers. */
  state: 'Enabled'
}));

vi.mock('child_process', () => {
  const run = (file: string, args: string[], _options: unknown, callback: (...values: unknown[]) => void) => {
    const command = String(file);
    const list = Array.isArray(args) ? args : [];
    const encodedAt = list.indexOf('-EncodedCommand');
    const script = encodedAt !== -1 ? Buffer.from(String(list[encodedAt + 1] ?? ''), 'base64').toString('utf16le') : '';

    let stdout = 'ok';
    if (command.includes('whoami')) {
      // Elevated token: the helper runs the command directly, without UAC.
      stdout = 'S-1-16-12288';
    } else if (script) {
      control.scripts.push(script);
      if (script.includes('Get-WindowsOptionalFeature')) stdout = control.state;
    }

    return callback(null, { stdout, stderr: '' });
  };

  return { exec: run, execFile: run };
});

const TOKEN = 'feature-toggle-token';
const COOKIE = `nexus_session=${TOKEN}`;

let server: Server | undefined;
let base = '';

async function post(body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(base + '/api/system/features/toggle', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
    body: JSON.stringify(body)
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body: payload };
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
  control.scripts.length = 0;
  control.state = 'Enabled';
  resetAdminCache();
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe('features/toggle: enable tiene que ser booleano', () => {
  it('rechaza el texto "false" sin correr ningún comando', async () => {
    expect(process.platform).toBe('win32');

    const { status, body } = await post({ featureName: 'TelnetClient', enable: 'false' });

    expect(status).toBe(400);
    expect(body).toEqual({
      success: false,
      messageKey: 'hostInvalidFeatureState',
      message: 'Invalid enable value: it must be true or false.'
    });
    expect(control.scripts).toEqual([]);
  });

  it('rechaza un número y una ausencia', async () => {
    const zero = await post({ featureName: 'TelnetClient', enable: 0 });
    const missing = await post({ featureName: 'TelnetClient' });

    expect(zero.status).toBe(400);
    expect(missing.status).toBe(400);
    expect(control.scripts).toEqual([]);
  });

  it('con true habilita y con false deshabilita', async () => {
    control.state = 'Enabled';
    const on = await post({ featureName: 'TelnetClient', enable: true });

    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({ success: true });
    expect(control.scripts[0]).toContain('Enable-WindowsOptionalFeature');
    expect(control.scripts[0]).not.toContain('Disable-WindowsOptionalFeature');

    // La relectura tiene que devolver el estado nuevo, o la ruta informa 500.
    control.state = 'Disabled';
    const off = await post({ featureName: 'TelnetClient', enable: false });

    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ success: true });
    expect(control.scripts[1]).toContain('Disable-WindowsOptionalFeature');
  });
});

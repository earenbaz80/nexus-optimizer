// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { resetAdminCache } from '../shared/privileges.js';

/**
 * A preset applies its tweaks, and one of them can touch the registry and a
 * service. Undo used to answer `hostTweakNoOriginal` for those, because only
 * /tweaks/apply remembered the previous values.
 *
 * These tests apply `minimal` (telemetry-disable has registry entries and the
 * diagtrack / WerSvc services), then undo that tweak through /tweaks/apply. The
 * host is stubbed: the "previous" values are fixed answers, and every command
 * only records what it would have run.
 */

const control = vi.hoisted(() => ({
  /** Every command the routes ran, as `file args...`. */
  calls: [] as string[]
}));

const REGISTRY_ANSWER = 'PRESENT|DWord|1';
const SERVICE_QC = [
  'SERVICE_NAME: diagtrack',
  '        TYPE               : 10  WIN32_OWN_PROCESS',
  '        START_TYPE         : 2   AUTO_START'
].join('\r\n');

vi.mock('child_process', () => {
  const run = (file: string, args: string[], _options: unknown, callback: (...values: unknown[]) => void) => {
    const command = String(file);
    const list = Array.isArray(args) ? args : [];
    control.calls.push([command, ...list].join(' '));

    // The registry read travels as base64 UTF-16LE in -EncodedCommand.
    const encodedAt = list.indexOf('-EncodedCommand');
    const script = encodedAt !== -1
      ? Buffer.from(String(list[encodedAt + 1] ?? ''), 'base64').toString('utf16le')
      : '';

    let stdout = 'ok';
    if (command.includes('whoami')) {
      // Elevated token: no UAC prompt, the command runs directly.
      stdout = 'S-1-16-12288';
    } else if (command.includes('sc.exe') && list[0] === 'qc') {
      stdout = SERVICE_QC;
    } else if (script.includes('GetValueKind')) {
      stdout = REGISTRY_ANSWER;
    }

    return callback(null, { stdout, stderr: '' });
  };

  return { exec: run, execFile: run };
});

const TOKEN = 'preset-undo-token';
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
  control.calls.length = 0;
  resetAdminCache();
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe('deshacer un tweak aplicado por un preset', () => {
  it('usa el valor previo que guardó la ruta del preset', async () => {
    const applied = await post('/api/system/presets/apply', { presetId: 'minimal' });
    expect(applied.status).toBe(200);
    expect(applied.body).toMatchObject({ success: true, messageKey: 'hostPresetApplied' });

    control.calls.length = 0;
    const undone = await post('/api/system/tweaks/apply', { tweakId: 'telemetry-disable', action: 'undo' });

    expect(undone.status).toBe(200);
    expect(undone.body).toMatchObject({
      success: true,
      messageKey: 'hostTweakUndone',
      failedKeys: []
    });
    // The whole point: the previous values were there, so no step said this.
    expect(JSON.stringify(undone.body)).not.toContain('hostTweakNoOriginal');

    // Registry back to the value the host had (1), not the applied one (0).
    expect(control.calls.some((call) =>
      call.includes('reg.exe add') &&
      call.includes('AllowTelemetry') &&
      call.includes('/d 1')
    )).toBe(true);

    // Services back to their previous start type, as sc.exe accepts it.
    expect(control.calls.some((call) => call.includes('config diagtrack start=auto'))).toBe(true);
    expect(control.calls.some((call) => call.includes('config WerSvc start=auto'))).toBe(true);
  });
});

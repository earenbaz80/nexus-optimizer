// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Server } from 'http';
import type { AddressInfo } from 'net';

/**
 * Undo used to answer `hostTweakNoOriginal` after the app restarted, because
 * the previous values only lived in memory. This test applies a preset, closes
 * the server, loads a fresh copy of it (same as a restart), and undoes the
 * tweak: the originals must come from the journal on disk.
 *
 * The journal goes to a temp file and the host is stubbed: no registry, service
 * or UAC is touched.
 */

const control = vi.hoisted(() => ({ calls: [] as string[] }));
const STATE_FILE = path.join(os.tmpdir(), `nexus-tweak-state-${process.pid}-${Date.now()}.json`);
const TOKEN = 'tweak-persistence-token';
const COOKIE = `nexus_session=${TOKEN}`;

vi.mock('child_process', () => {
  const run = (file: string, args: string[], _options: unknown, callback: (...values: unknown[]) => void) => {
    const command = String(file);
    const list = Array.isArray(args) ? args : [];
    control.calls.push([command, ...list].join(' '));

    const encodedAt = list.indexOf('-EncodedCommand');
    const script = encodedAt !== -1
      ? Buffer.from(String(list[encodedAt + 1] ?? ''), 'base64').toString('utf16le')
      : '';

    let stdout = 'ok';
    if (command.includes('whoami')) {
      stdout = 'S-1-16-12288';
    } else if (command.includes('sc.exe') && list[0] === 'qc') {
      stdout = '        START_TYPE         : 2   AUTO_START';
    } else if (script.includes('GetValueKind')) {
      stdout = 'PRESENT|DWord|1';
    }

    return callback(null, { stdout, stderr: '' });
  };

  return { exec: run, execFile: run };
});

let server: Server | undefined;
let base = '';

async function startServer(): Promise<void> {
  // Each fresh import reads and clears the token, as a real restart does.
  process.env.NEXUS_API_TOKEN = TOKEN;
  const { createApp } = await import('../../server');
  const app = await createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server!.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
}

async function stopServer(): Promise<void> {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  server = undefined;
}

async function call(method: 'GET' | 'POST', apiPath: string, body?: unknown) {
  const res = await fetch(base + apiPath, {
    method,
    headers: {
      'content-type': 'application/json',
      origin: base,
      cookie: COOKIE
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, any> };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  process.env.NEXUS_API_TOKEN = TOKEN;
  process.env.NEXUS_STATE_FILE = STATE_FILE;
  fs.rmSync(STATE_FILE, { force: true });
  await startServer();
});

afterAll(async () => {
  await stopServer();
  fs.rmSync(STATE_FILE, { force: true });
});

describe('estado de tweaks después de cerrar la app', () => {
  it('deshace con los valores guardados en el archivo', async () => {
    const applied = await call('POST', '/api/system/presets/apply', { presetId: 'minimal' });
    expect(applied.body).toMatchObject({ success: true });

    const listed = await call('GET', '/api/system/tweaks');
    expect(listed.body.applied).toEqual(expect.arrayContaining(['telemetry-disable', 'activity-disable']));
    expect(fs.existsSync(STATE_FILE)).toBe(true);

    // A new server means new module state: only the file can answer now.
    await stopServer();
    vi.resetModules();
    await startServer();

    const afterRestart = await call('GET', '/api/system/tweaks');
    expect(afterRestart.body.applied).toEqual(expect.arrayContaining(['telemetry-disable']));

    const undone = await call('POST', '/api/system/tweaks/apply', {
      tweakId: 'telemetry-disable',
      action: 'undo'
    });

    expect(undone.status).toBe(200);
    expect(undone.body).toMatchObject({ success: true, messageKey: 'hostTweakUndone', failedKeys: [] });
    expect(JSON.stringify(undone.body)).not.toContain('hostTweakNoOriginal');
    expect(control.calls.some((c) => c.includes('config diagtrack start=auto'))).toBe(true);

    const afterUndo = await call('GET', '/api/system/tweaks');
    expect(afterUndo.body.applied).not.toContain('telemetry-disable');
  });
});

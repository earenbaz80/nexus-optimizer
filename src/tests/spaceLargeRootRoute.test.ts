// @vitest-environment node
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';

/**
 * The scan route is the level the panel uses. The unit test covers
 * `isAllowedScanRoot`; this one proves the route turns it into an answer the
 * panel can read and offers no file list, so the shredder never sees a path
 * under a forbidden folder.
 */

const TOKEN = 'space-root-token';
const COOKIE = `nexus_session=${TOKEN}`;

let server: Server | undefined;
let base = '';

async function get(path: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(base + path, { headers: { origin: base, cookie: COOKIE } });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body: payload };
}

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

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe('GET /api/system/space/large con una raíz no permitida', () => {
  it.runIf(process.platform === 'win32')('rechaza C:\\Windows y no devuelve lista', async () => {
    const { status, body } = await get(`/api/system/space/large?root=${encodeURIComponent('C:\\Windows')}&minMb=1`);

    expect(status).toBe(200);
    expect(body).toEqual({ success: false, errorKey: 'advScanRootNotAllowed' });
    expect(body).not.toHaveProperty('files');
  });

  it.runIf(process.platform === 'win32')('no deja triturar un archivo de esa carpeta', async () => {
    await get(`/api/system/space/large?root=${encodeURIComponent('C:\\Windows')}&minMb=1`);

    const { status, body } = await post('/api/system/space/shred', {
      path: 'C:\\Windows\\notepad.exe'
    });

    expect(status).toBe(403);
    expect(body).toEqual({ success: false, errorKey: 'advShredNotScanned' });
  });
});

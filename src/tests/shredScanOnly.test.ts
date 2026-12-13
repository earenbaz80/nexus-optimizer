// @vitest-environment node
import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';

/**
 * The shredder used to accept any path: one request could erase a file the
 * person never saw. Now the route accepts only the files a scan of this app
 * instance offered. These tests drive the two routes with the scan stubbed.
 */

const control = vi.hoisted(() => ({
  shredded: [] as string[],
  scanned: 'G:\\prueba\\sembrado.bin'
}));

vi.mock('../shared/spaceScan.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shared/spaceScan.js')>();
  return {
    ...actual,
    scanLargeFiles: async () => ({
      success: true,
      root: 'G:\\prueba',
      files: [{ path: control.scanned, sizeBytes: 10 }],
      truncated: false
    }),
    scanDuplicates: async () => ({ success: true, root: 'G:\\prueba', groups: [], truncated: false }),
    scanEmptyFolders: async () => ({ success: true, root: 'G:\\prueba', folders: [], truncated: false }),
    shredFile: async (target: string) => {
      control.shredded.push(target);
      return { success: true, path: target, passes: 3, sizeBytes: 10 };
    }
  };
});

const TOKEN = 'shred-scan-token';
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

async function get(path: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(base + path, { headers: { origin: base, cookie: COOKIE } });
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
  control.shredded.length = 0;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe('space/shred: solo archivos de un escaneo de esta sesión', () => {
  it('rechaza una ruta que no salió de un escaneo, sin tocar el archivo', async () => {
    const { status, body } = await post('/api/system/space/shred', {
      path: 'G:\\prueba\\otro-archivo.bin'
    });

    expect(status).toBe(403);
    expect(body).toEqual({ success: false, errorKey: 'advShredNotScanned' });
    expect(control.shredded).toEqual([]);
  });

  it('acepta el archivo que devolvió el escaneo', async () => {
    const scan = await get('/api/system/space/large?root=G%3A%5Cprueba');
    expect(scan.status).toBe(200);

    const { status, body } = await post('/api/system/space/shred', { path: control.scanned });

    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, path: control.scanned });
    expect(control.shredded).toEqual([control.scanned]);
  });

  it('no vuelve a aceptar el mismo archivo después de borrarlo', async () => {
    await get('/api/system/space/large?root=G%3A%5Cprueba');
    await post('/api/system/space/shred', { path: control.scanned });
    control.shredded.length = 0;

    const { status, body } = await post('/api/system/space/shred', { path: control.scanned });

    expect(status).toBe(403);
    expect(body).toMatchObject({ errorKey: 'advShredNotScanned' });
    expect(control.shredded).toEqual([]);
  });
});

// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';

/**
 * The web/server mode reads the registry and the Store through two routes.
 * A Store read that Windows refused (getStoreApps -> null) must answer
 * `unreadable: true`, not an empty list that looks like zero Store apps.
 */

const state = vi.hoisted(() => ({
  store: null as any[] | null,
  registered: [] as any[]
}));

vi.mock('../shared/systemScanner.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shared/systemScanner.js')>();
  return {
    ...actual,
    getRegisteredApps: vi.fn(async () => state.registered),
    getStoreApps: vi.fn(async () => state.store)
  };
});

const TOKEN = 'store-routes-token';
const COOKIE = `nexus_session=${TOKEN}`;

let server: Server | undefined;
let base = '';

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

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe('rutas separadas de inventario', () => {
  beforeEach(() => {
    state.registered = [{ name: '7-Zip', id: '7zip' }];
    state.store = null;
  });

  it('informa unreadable cuando la Store no se pudo leer', async () => {
    const store = await get('/api/system/store-apps');
    const registered = await get('/api/system/registered-apps');

    expect(store.status).toBe(200);
    expect(store.body).toEqual({ apps: [], unreadable: true });
    expect(registered.status).toBe(200);
    expect(registered.body).toEqual({ apps: [{ name: '7-Zip', id: '7zip' }] });
  });

  it('devuelve las apps de la Store cuando la lectura anduvo', async () => {
    state.store = [{ name: 'Misma App (Windows Store App)', packageName: 'Pkg.Uno' }];

    const store = await get('/api/system/store-apps');

    expect(store.status).toBe(200);
    expect(store.body).toEqual({
      apps: [{ name: 'Misma App (Windows Store App)', packageName: 'Pkg.Uno' }],
      unreadable: false
    });
  });
});

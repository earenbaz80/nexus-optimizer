// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'net';

/**
 * Every state-changing route shares a bucket of 60 actions per minute, and the
 * destructive ones have a tighter bucket of 10 per route. The real Express app
 * is mounted on an ephemeral loopback port with child_process stubbed, so no
 * request reaches the operating system.
 */

vi.mock('child_process', () => {
  const run = (...args: unknown[]) => {
    const callback = args[args.length - 1];
    if (typeof callback === 'function') {
      (callback as (error: null, result: { stdout: string; stderr: string }) => void)(null, {
        stdout: 'ok',
        stderr: ''
      });
    }
  };
  return { exec: run, execFile: run };
});

const TOKEN = 'rate-limit-token';
const COOKIE = `nexus_session=${TOKEN}`;

/** Fresh module instance, so each case starts with empty rate buckets. */
async function withServer(run: (base: string) => Promise<void>): Promise<void> {
  vi.resetModules();
  process.env.NODE_ENV = 'production';
  process.env.NEXUS_API_TOKEN = TOKEN;

  const { createApp } = await import('../../server');
  const app = await createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    await run(base);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function post(base: string, path: string, body: unknown = {}): Promise<Response> {
  return fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
    body: JSON.stringify(body)
  });
}

describe('limite de acciones por minuto', () => {
  it('permite 60 acciones y responde 429 en la 61, sin limitar las lecturas', async () => {
    await withServer(async (base) => {
      for (let i = 0; i < 60; i += 1) {
        const res = await post(base, '/api/system/dns/flush');
        expect(res.status).toBe(200);
      }

      const blocked = await post(base, '/api/system/dns/flush');
      expect(blocked.status).toBe(429);
      expect(blocked.headers.get('retry-after')).toBe('60');
      expect(await blocked.json()).toMatchObject({
        errorKey: 'hostRateLimited',
        code: 'NEXUS_RATE_LIMITED'
      });

      const read = await fetch(base + '/api/system/commands', {
        headers: { origin: base, cookie: COOKIE }
      });
      expect(read.status).toBe(200);
    });
  }, 30000);

  it('limita una ruta destructiva a 10 por minuto sin bloquear las demás', async () => {
    await withServer(async (base) => {
      for (let i = 0; i < 10; i += 1) {
        const res = await post(base, '/api/system/ram/purge');
        expect(res.status).toBe(200);
      }

      const blocked = await post(base, '/api/system/ram/purge');
      expect(blocked.status).toBe(429);
      expect(await blocked.json()).toMatchObject({
        errorKey: 'hostRateLimited',
        code: 'NEXUS_RATE_LIMITED'
      });

      // Otra ruta destructiva tiene su propio contador: llega al handler (400
      // por el id inválido), no al 429 del límite.
      const otherDestructive = await post(base, '/api/system/exec', { commandId: 'no-existe' });
      expect(otherDestructive.status).toBe(400);

      // Y la acción no destructiva todavía tiene cupo en el balde general.
      const otherAction = await post(base, '/api/system/dns/flush');
      expect(otherAction.status).toBe(200);
    });
  }, 30000);

  it('vuelve a permitir acciones cuando pasa la ventana de un minuto', async () => {
    await withServer(async (base) => {
      const realNow = Date.now();
      let offset = 0;
      const spy = vi.spyOn(Date, 'now').mockImplementation(() => realNow + offset);
      try {
        for (let i = 0; i < 10; i += 1) {
          expect((await post(base, '/api/system/ram/purge')).status).toBe(200);
        }
        expect((await post(base, '/api/system/ram/purge')).status).toBe(429);

        offset = 61_000;
        expect((await post(base, '/api/system/ram/purge')).status).toBe(200);
      } finally {
        spy.mockRestore();
      }
    });
  }, 30000);
});

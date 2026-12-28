// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiServerHandle } from '../../server';

/**
 * Electron hands the session token to the server in code and the renderer
 * sends it in X-Nexus-Token. In that mode no session cookie is issued, and a
 * cookie alone does not open /api/*.
 */

const TOKEN = 'header-token-integration-test-0123456789abcdef';
const SERVER = 'http://127.0.0.1';

let handle: ApiServerHandle | undefined;
let base = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.NEXUS_API_TOKEN;
  const { startApiServer } = await import('../../server');
  handle = await startApiServer(0, { sessionToken: TOKEN });
  base = `${SERVER}:${handle.port}`;
});

afterAll(async () => {
  await handle?.close();
});

describe('gate con X-Nexus-Token (modo app empaquetada)', () => {
  it('no emite cookie de sesión ni siquiera en una navegación de la app', async () => {
    const res = await fetch(`${base}/`, {
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'sec-fetch-mode': 'navigate',
        'sec-fetch-site': 'none'
      }
    });

    // CI runs the tests before the build, so dist/index.html may not exist and
    // the shell route answers 404. What matters here is that no cookie is set.
    expect([200, 404]).toContain(res.status);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('exige el header X-Nexus-Token en /api/*', async () => {
    const missing = await fetch(`${base}/api/system/apps/catalog`, {
      headers: { origin: base }
    });
    expect(missing.status).toBe(401);
    expect(await missing.json()).toMatchObject({ code: 'NEXUS_AUTH_REQUIRED' });

    const wrong = await fetch(`${base}/api/system/apps/catalog`, {
      headers: { origin: base, 'x-nexus-token': 'not-the-token' }
    });
    expect(wrong.status).toBe(401);
  });

  it('rechaza una cookie de sesión sin el header', async () => {
    const res = await fetch(`${base}/api/system/apps/catalog`, {
      headers: { origin: base, cookie: `nexus_session=${TOKEN}` }
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: 'NEXUS_AUTH_REQUIRED' });
  });

  it('acepta el header con el token correcto', async () => {
    const res = await fetch(`${base}/api/system/apps/catalog`, {
      headers: { origin: base, 'x-nexus-token': TOKEN }
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { apps?: unknown[] };
    expect(Array.isArray(body.apps)).toBe(true);
  });
});

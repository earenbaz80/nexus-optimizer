// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A 403 with a JSON body is the host answering, not a wrong port. `apiFetch`
 * used to drop it and keep probing, so the shredder notice showed up seconds
 * later. These tests fix that behaviour.
 */

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

describe('apiFetch y las respuestas de error', () => {
  beforeEach(() => {
    // `discoveredApiBase` lives in the module: each test starts fresh.
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('devuelve el 403 JSON del mismo origen y no prueba otros puertos', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return jsonResponse(403, { success: false, errorKey: 'advShredNotScanned' });
      })
    );

    const { apiFetch } = await import('../utils/realSystemEngine');
    const res = await apiFetch('/api/system/space/shred', { method: 'POST' });

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ success: false, errorKey: 'advShredNotScanned' });
    expect(calls).toEqual(['/api/system/space/shred']);
  });

  it('recarga una vez cuando el host responde 401', async () => {
    const reload = vi.fn();
    const store = new Map<string, string>();
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key)
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(401, { errorKey: 'hostUnauthorized', code: 'NEXUS_AUTH_REQUIRED' })
      )
    );

    const { apiFetch } = await import('../utils/realSystemEngine');
    const res = await apiFetch('/api/system/space/large');

    expect(res.status).toBe(401);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(store.get('nexus_session_reload')).toBe('1');
  });

  it('no vuelve a recargar si el 401 sigue después de recargar', async () => {
    const reload = vi.fn();
    const store = new Map<string, string>([['nexus_session_reload', '1']]);
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key)
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(401, { errorKey: 'hostUnauthorized', code: 'NEXUS_AUTH_REQUIRED' })
      )
    );

    const { apiFetch } = await import('../utils/realSystemEngine');
    const res = await apiFetch('/api/system/space/large');

    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ errorKey: 'hostUnauthorized' });
    expect(reload).not.toHaveBeenCalled();
  });

  it('no recarga si el 401 no trae el código del host', async () => {
    const reload = vi.fn();
    const store = new Map<string, string>();
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key)
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(401, { errorKey: 'otraApp', code: 'OTRA_APP' }))
    );

    const { apiFetch } = await import('../utils/realSystemEngine');
    const res = await apiFetch('/api/system/privileges');

    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: 'OTRA_APP' });
    expect(reload).not.toHaveBeenCalled();
    expect(store.has('nexus_session_reload')).toBe(false);
  });

  it('vuelve a permitir la recarga después de una respuesta buena', async () => {
    const reload = vi.fn();
    const store = new Map<string, string>([['nexus_session_reload', '1']]);
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key)
    });
    let answer = 200;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        answer === 200
          ? jsonResponse(200, { isAdmin: false })
          : jsonResponse(401, { errorKey: 'hostUnauthorized', code: 'NEXUS_AUTH_REQUIRED' })
      )
    );

    const { apiFetch } = await import('../utils/realSystemEngine');
    await apiFetch('/api/system/privileges');
    expect(store.has('nexus_session_reload')).toBe(false);

    answer = 401;
    await apiFetch('/api/system/privileges');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('no recarga cuando el navegador no tiene sessionStorage', async () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('sessionStorage', undefined);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(401, { errorKey: 'hostUnauthorized', code: 'NEXUS_AUTH_REQUIRED' })
      )
    );

    const { apiFetch } = await import('../utils/realSystemEngine');
    const res = await apiFetch('/api/system/privileges');

    expect(res.status).toBe(401);
    expect(reload).not.toHaveBeenCalled();
  });

  it('no recarga cuando el almacenamiento falla', async () => {
    const reload = vi.fn();
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(401, { errorKey: 'hostUnauthorized', code: 'NEXUS_AUTH_REQUIRED' })
      )
    );

    const { apiFetch } = await import('../utils/realSystemEngine');
    const res = await apiFetch('/api/system/privileges');

    expect(res.status).toBe(401);
    expect(reload).not.toHaveBeenCalled();
  });

  it('sigue probando cuando el origen contesta HTML', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return new Response('<html>404</html>', {
          status: 404,
          headers: { 'content-type': 'text/html' }
        });
      })
    );

    const { apiFetch } = await import('../utils/realSystemEngine');
    await apiFetch('/api/system/privileges');

    expect(calls.length).toBeGreaterThan(1);
  });
});

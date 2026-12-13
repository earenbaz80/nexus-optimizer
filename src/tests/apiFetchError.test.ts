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

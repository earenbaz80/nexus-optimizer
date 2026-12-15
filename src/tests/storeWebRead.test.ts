// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Web/server mode has no electronAPI: the split reads hit the host's own
 * endpoints. A Store read that Windows refused must come back as null, not as
 * an empty list, so the uninstaller keeps its "could not read" warning.
 */

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

describe('lectura de la Store en modo web/servidor', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('devuelve null cuando el servidor informa que la Store no se pudo leer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/system/store-apps')) {
          return jsonResponse({ apps: [], unreadable: true });
        }
        if (url.includes('/api/system/registered-apps')) {
          return jsonResponse({ apps: [{ name: '7-Zip', id: '7zip' }] });
        }
        throw new Error('unexpected ' + url);
      })
    );

    const { readHostStoreApps, readHostRegisteredApps } = await import('../utils/realSystemEngine');
    expect(await readHostStoreApps()).toBeNull();
    expect(await readHostRegisteredApps()).toEqual([{ name: '7-Zip', id: '7zip' }]);
  });

  it('devuelve las apps de la Store cuando el servidor las lee bien', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/system/store-apps')) {
          return jsonResponse({ apps: [{ name: 'Misma App (Windows Store App)', packageName: 'Pkg.Uno' }], unreadable: false });
        }
        throw new Error('unexpected ' + url);
      })
    );

    const { readHostStoreApps } = await import('../utils/realSystemEngine');
    expect(await readHostStoreApps()).toEqual([
      { name: 'Misma App (Windows Store App)', packageName: 'Pkg.Uno' }
    ]);
  });

  it('trata un error del endpoint de la Store como ilegible, no como cero apps', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ errorKey: 'hostOsUnsupported' }, 500))
    );

    const { readHostStoreApps } = await import('../utils/realSystemEngine');
    expect(await readHostStoreApps()).toBeNull();
  });
});

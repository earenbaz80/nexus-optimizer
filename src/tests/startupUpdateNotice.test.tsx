import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Startup update check: the header asks for the release status once when it
 * mounts, shows a discreet dot on the Settings button when a newer version
 * exists, and never downloads or installs until the person presses the button
 * inside Settings.
 */

const m = vi.hoisted(() => {
  const es: Record<string, string> = {
    configMenuTitle: 'Configuración',
    updaterGearTitle: 'Configuración: hay una actualización disponible',
    updaterTitle: 'Actualizaciones',
    updaterChecking: 'Buscando actualizaciones...',
    updaterCheckBtn: 'Buscar actualización',
    updaterUpToDate: 'No hay una versión más nueva publicada.',
    updaterAvailable: 'Hay una versión nueva disponible: {version}.',
    updaterVerifyNote: 'Se descarga el instalador y se verifica su hash SHA-256.',
    updaterInstallBtn: 'Descargar e instalar',
    updaterInstalling: 'Descargando y verificando...',
    updaterApplied: 'Instalador verificado lanzado.'
  };
  return { apiFetch: vi.fn(), es };
});

vi.mock('../utils/realSystemEngine', () => ({ apiFetch: m.apiFetch }));
vi.mock('../context/SystemContext', () => ({
  useSystem: () => ({
    setActiveTab: () => {},
    boostProfile: 'balanced',
    setBoostProfile: () => {},
    powerProfiles: [],
    activePowerPlan: null,
    purgeRamNow: () => {},
    isPurgingRam: false,
    language: 'es',
    setLanguage: () => {},
    soundBeepEnabled: false,
    setSoundBeepEnabled: () => {},
    theme: 'dark',
    setTheme: () => {},
    crtTheme: 'commander',
    setCrtTheme: () => {},
    t: (key: string) => m.es[key] ?? key,
    realReport: { hardware: { deviceMemoryGb: 32 } },
    hostInfo: null,
    healthScore: 0,
    registryItems: [],
    startupItems: [],
    totalPurgeFreedMb: 0,
    totalCleanFreedMb: 0,
    totalIssuesRepaired: 0,
    lastOptimizationDate: null,
    telemetry: {
      ramTotalGb: 32,
      ramUsedGb: 0,
      ramPercentage: 0,
      cpuTotal: 0,
      cpuCores: [],
      cpuTemp: null,
      cpuDetails: null,
      gpuUsage: 0,
      diskReadMbps: null,
      diskWriteMbps: null,
      netDownMbps: null,
      netUpMbps: null,
      history: { cpu: [], ram: [], disk: [], net: [] }
    }
  })
}));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const { Header } = await import('../components/layout/Header');
const { resetAppUpdateCacheForTests, fetchAppUpdate } = await import('../utils/appUpdateClient');

let root: Root | null = null;
let container: HTMLElement;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mountHeader() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<Header />);
  });
  await settle();
  await settle();
}

function gearButton(): HTMLButtonElement {
  const labels = ['configMenuTitle', 'updaterGearTitle', m.es.updaterGearTitle, m.es.configMenuTitle];
  const found = Array.from(container.querySelectorAll('button')).find((item) =>
    labels.includes(item.getAttribute('aria-label') || '')
  );
  return found as HTMLButtonElement;
}

function findButton(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((item) =>
    item.textContent?.includes(text)
  ) as HTMLButtonElement | undefined;
}

describe('aviso de actualización al iniciar', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    m.apiFetch.mockReset();
    resetAppUpdateCacheForTests();
  });

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    container?.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('consulta una sola vez al iniciar, muestra el punto y no descarga ni instala', async () => {
    m.apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        supported: true,
        available: true,
        installable: true,
        currentVersion: '1.1.0',
        latestVersion: '1.2.0'
      })
    });

    await mountHeader();

    expect(m.apiFetch).toHaveBeenCalledTimes(1);
    expect(m.apiFetch.mock.calls[0][0]).toBe('/api/system/app-update');
    const init = m.apiFetch.mock.calls[0][1] as RequestInit | undefined;
    expect(init?.method ?? 'GET').toBe('GET');
    expect(container.querySelector('[data-testid="update-badge"]')).toBeTruthy();
    expect(gearButton().getAttribute('aria-label')).toBe('Configuración: hay una actualización disponible');

    await act(async () => {
      gearButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await settle();
    await settle();

    expect(container.textContent).toContain('Hay una versión nueva disponible: 1.2.0.');
    expect(m.apiFetch).toHaveBeenCalledTimes(1);
    expect(
      m.apiFetch.mock.calls.some(([url]) =>
        String(url).includes('/app-update/download') || String(url).includes('/app-update/install')
      )
    ).toBe(false);
  });

  it('sin versión nueva no muestra el punto ni cambia la etiqueta del botón', async () => {
    m.apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        supported: true,
        available: false,
        currentVersion: '1.1.0',
        latestVersion: '1.1.0'
      })
    });

    await mountHeader();

    expect(container.querySelector('[data-testid="update-badge"]')).toBeNull();
    expect(gearButton().getAttribute('aria-label')).toBe('Configuración');
  });

  it('si la consulta falla no muestra el punto ni rompe el encabezado', async () => {
    m.apiFetch.mockRejectedValue(new Error('offline'));

    await mountHeader();

    expect(container.querySelector('[data-testid="update-badge"]')).toBeNull();
    expect(gearButton().getAttribute('aria-label')).toBe('Configuración');
  });

  it('el botón Buscar actualización fuerza una consulta nueva y actualiza el punto', async () => {
    m.apiFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          supported: true,
          available: false,
          currentVersion: '1.1.0',
          latestVersion: '1.1.0'
        })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          supported: true,
          available: true,
          installable: true,
          currentVersion: '1.1.0',
          latestVersion: '1.3.0'
        })
      });

    await mountHeader();

    expect(container.querySelector('[data-testid="update-badge"]')).toBeNull();

    await act(async () => {
      gearButton().dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await settle();

    const check = findButton('Buscar actualización');
    expect(check).toBeTruthy();
    await act(async () => {
      check!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await settle();
    await settle();

    expect(m.apiFetch).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Hay una versión nueva disponible: 1.3.0.');
    expect(container.querySelector('[data-testid="update-badge"]')).toBeTruthy();
  });
});

describe('caché del estado de actualización', () => {
  beforeEach(() => {
    m.apiFetch.mockReset();
    resetAppUpdateCacheForTests();
  });

  afterEach(() => {
    resetAppUpdateCacheForTests();
    vi.restoreAllMocks();
  });

  it('reutiliza la respuesta y solo vuelve a consultar con force', async () => {
    m.apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        supported: true,
        available: true,
        latestVersion: '1.2.0'
      })
    });

    const first = await fetchAppUpdate();
    const second = await fetchAppUpdate();
    expect(second).toBe(first);
    expect(m.apiFetch).toHaveBeenCalledTimes(1);

    await fetchAppUpdate({ force: true });
    expect(m.apiFetch).toHaveBeenCalledTimes(2);
  });

  it('dos consultas simultáneas comparten un solo pedido, también con force', async () => {
    let resolveFetch!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveFetch = resolve;
    });
    m.apiFetch.mockReturnValue(pending);

    const startup = fetchAppUpdate();
    const secondStartup = fetchAppUpdate();
    const forced = fetchAppUpdate({ force: true });

    expect(m.apiFetch).toHaveBeenCalledTimes(1);

    resolveFetch({
      ok: true,
      json: async () => ({
        success: true,
        supported: true,
        available: true,
        latestVersion: '1.2.0'
      })
    });

    const [a, b, c] = await Promise.all([startup, secondStartup, forced]);
    expect(a).toBe(b);
    expect(b).toBe(c);
    expect(a).toMatchObject({ available: true, latestVersion: '1.2.0' });
    expect(m.apiFetch).toHaveBeenCalledTimes(1);
  });
});

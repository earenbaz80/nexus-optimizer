import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The update block in Settings checks the release automatically when it opens,
 * shows honest states for portable and network errors, and only downloads and
 * installs after the person presses the button.
 */

const m = vi.hoisted(() => {
  const es: Record<string, string> = {
    updaterTitle: 'Actualizaciones',
    updaterChecking: 'Buscando actualizaciones...',
    updaterCheckBtn: 'Buscar actualización',
    updaterUpToDate: 'No hay una versión más nueva publicada.',
    updaterAvailable: 'Hay una versión nueva disponible: {version}.',
    updaterVerifyNote: 'Se descarga el instalador y se verifica su hash SHA-256.',
    updaterInstallBtn: 'Descargar e instalar',
    updaterInstalling: 'Descargando y verificando...',
    updaterApplied: 'Instalador verificado lanzado.',
    updaterOpenRelease: 'Abrir release',
    updaterPortableManual: 'El build portable no se actualiza solo.',
    updaterNetworkError: 'Sin conexión con GitHub.'
  };
  return { apiFetch: vi.fn(), es };
});

vi.mock('../utils/realSystemEngine', () => ({ apiFetch: m.apiFetch }));
vi.mock('../context/SystemContext', () => ({
  useSystem: () => ({
    language: 'es',
    setLanguage: () => {},
    soundBeepEnabled: false,
    setSoundBeepEnabled: () => {},
    theme: 'dark',
    setTheme: () => {},
    crtTheme: 'commander',
    setCrtTheme: () => {},
    t: (key: string) => m.es[key] ?? key
  })
}));

const { resetAppUpdateCacheForTests } = await import('../utils/appUpdateClient');
const { SettingsMenu } = await import('../components/layout/SettingsMenu');

let root: Root | null = null;
let container: HTMLElement;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mount() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<SettingsMenu isOpen onClose={() => {}} onOpenGuide={() => {}} />);
  });
  await settle();
  await settle();
}

function button(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((item) =>
    item.textContent?.includes(text)
  ) as HTMLButtonElement | undefined;
}

describe('actualizador en Configuración', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    m.apiFetch.mockReset();
    resetAppUpdateCacheForTests();
  });

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    container?.remove();
    vi.restoreAllMocks();
  });

  it('consulta al abrir si no hubo comprobación previa y descarga e instala solo al pulsar el botón', async () => {
    m.apiFetch.mockImplementation((url: string) => {
      if (url === '/api/system/app-update') {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            success: true,
            supported: true,
            available: true,
            installable: true,
            currentVersion: '1.0.0',
            latestVersion: '1.2.0'
          })
        });
      }
      if (url === '/api/system/app-update/download') {
        return Promise.resolve({ ok: true, json: async () => ({ success: true, version: '1.2.0' }) });
      }
      if (url === '/api/system/app-update/install') {
        return Promise.resolve({ ok: true, json: async () => ({ success: true, launched: true }) });
      }
      return Promise.resolve({ ok: false, json: async () => ({}) });
    });

    await mount();

    expect(container.textContent).toContain('Hay una versión nueva disponible: 1.2.0.');
    expect(m.apiFetch).toHaveBeenCalledTimes(1);
    expect(m.apiFetch.mock.calls[0][0]).toBe('/api/system/app-update');

    const install = button('Descargar e instalar');
    expect(install).toBeTruthy();
    await act(async () => {
      install!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await settle();

    expect(m.apiFetch).toHaveBeenCalledTimes(3);
    const downloadCall = m.apiFetch.mock.calls[1];
    expect(downloadCall[0]).toBe('/api/system/app-update/download');
    expect((downloadCall[1] as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((downloadCall[1] as RequestInit).body))).toEqual({ version: '1.2.0' });
    const installCall = m.apiFetch.mock.calls[2];
    expect(installCall[0]).toBe('/api/system/app-update/install');
    expect(JSON.parse(String((installCall[1] as RequestInit).body))).toEqual({ version: '1.2.0' });
    expect(container.textContent).toContain('Instalador verificado lanzado.');
  });

  it('en portable explica que la actualización es manual y abre el release', async () => {
    m.apiFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        supported: false,
        reason: 'portable',
        currentVersion: '1.0.0',
        releaseUrl: 'https://github.com/earenbaz80/nexus-optimizer/releases/latest'
      })
    });
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    await mount();

    expect(container.textContent).toContain('El build portable no se actualiza solo.');
    expect(button('Descargar e instalar')).toBeUndefined();
    const release = button('Abrir release');
    expect(release).toBeTruthy();
    await act(async () => {
      release!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(openSpy).toHaveBeenCalledWith(
      'https://github.com/earenbaz80/nexus-optimizer/releases/latest',
      '_blank',
      'noopener,noreferrer'
    );
  });

  it('sin conexión muestra el error y no dice que está al día', async () => {
    m.apiFetch.mockRejectedValue(new Error('offline'));

    await mount();

    expect(container.textContent).toContain('Sin conexión con GitHub.');
    expect(container.textContent).not.toContain('No hay una versión más nueva publicada.');
    expect(button('Descargar e instalar')).toBeUndefined();
  });
});

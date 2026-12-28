import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The configuration backup was implemented in the context but had no control
 * on screen. These tests mount Settings and check that both buttons reach the
 * real export/import handlers and that the file input restores after an import.
 */

const m = vi.hoisted(() => ({
  exportConfig: vi.fn(),
  importConfig: vi.fn(async () => {}),
  t: (key: string) => key
}));

vi.mock('../context/SystemContext', () => ({
  useSystem: () => ({
    showToast: () => {},
    soundBeepEnabled: false,
    setSoundBeepEnabled: () => {},
    theme: 'dark',
    setTheme: () => {},
    language: 'es',
    setLanguage: () => {},
    t: m.t,
    crtTheme: 'commander',
    setCrtTheme: () => {},
    telemetryAlertsEnabled: true,
    setTelemetryAlertsEnabled: () => {},
    telemetryAlertThreshold: 85,
    setTelemetryAlertThreshold: () => {},
    desktopNotifPermission: 'default',
    requestDesktopNotificationPermission: async () => 'default',
    exportConfig: m.exportConfig,
    importConfig: m.importConfig
  })
}));

const { SystemSettings } = await import('../components/settings/SystemSettings');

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
    root!.render(<SystemSettings />);
  });
  await settle();
}

describe('respaldo de configuración en Configuración', () => {
  beforeEach(() => {
    m.exportConfig.mockReset();
    m.importConfig.mockReset();
  });

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    container?.remove();
    vi.restoreAllMocks();
  });

  it('exporta con el botón visible', async () => {
    await mount();
    const button = Array.from(container.querySelectorAll('button')).find((item) =>
      item.textContent?.includes('configBackupExport')
    ) as HTMLButtonElement | undefined;

    expect(button).toBeTruthy();
    await act(async () => {
      button!.click();
    });
    expect(m.exportConfig).toHaveBeenCalledTimes(1);
  });

  it('importa el archivo elegido y limpia el input', async () => {
    await mount();
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({ theme: 'light' })], 'nexus.json', {
      type: 'application/json'
    });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });

    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();

    expect(m.importConfig).toHaveBeenCalledWith(file);
    expect(input.value).toBe('');
  });
});

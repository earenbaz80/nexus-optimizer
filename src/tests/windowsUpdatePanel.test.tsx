import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Pausing updates goes through the host. An error used to show the same text as
 * a good pause, so the panel must tell the two apart.
 */

const m = vi.hoisted(() => ({ apiFetch: vi.fn(), showToast: vi.fn() }));

vi.mock('../utils/realSystemEngine', () => ({ apiFetch: m.apiFetch }));
vi.mock('../context/SystemContext', () => ({
  useSystem: () => ({ showToast: m.showToast, t: (key: string) => key })
}));

const { WindowsUpdatePanel } = await import('../components/windows/WindowsUpdatePanel');

/** Answer of the POST: set per test. */
let reply: { ok: boolean; body: Record<string, unknown> } = { ok: true, body: {} };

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
    root!.render(<WindowsUpdatePanel />);
  });
  await settle();
}

async function pause() {
  const button = [...container.querySelectorAll('button')].find(
    (item) => item.textContent === 'winUpdatePause35'
  );
  expect(button).toBeTruthy();
  await act(async () => {
    button!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await settle();
}

describe('WindowsUpdatePanel', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    m.apiFetch.mockReset();
    m.showToast.mockReset();
    m.apiFetch.mockImplementation(() =>
      Promise.resolve({ ok: reply.ok, json: async () => reply.body })
    );
  });

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    container?.remove();
    vi.restoreAllMocks();
  });

  it('muestra el error cuando la pausa falla sin clave', async () => {
    await mount();

    reply = { ok: false, body: { success: false } };
    await pause();

    expect(m.showToast).toHaveBeenCalledWith('winUpdateError', true);
  });

  it('muestra el texto del host cuando la pausa falla con texto', async () => {
    await mount();

    reply = { ok: false, body: { success: false, error: 'Access is denied.' } };
    await pause();

    expect(m.showToast).toHaveBeenCalledWith('Access is denied.', true);
  });

  it('muestra que se pausó cuando el host confirma', async () => {
    await mount();

    reply = { ok: true, body: { success: true } };
    await pause();

    expect(m.showToast).toHaveBeenCalledWith('winUpdatePaused', true);
  });
});

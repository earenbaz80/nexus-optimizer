import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Changing a service start type goes through a Windows prompt. When the host
 * reports an error, the row used to show the requested type as if it had been
 * applied. The row must move only on a confirmed change.
 */

const m = vi.hoisted(() => ({ apiFetch: vi.fn(), showToast: vi.fn() }));

vi.mock('../utils/realSystemEngine', () => ({ apiFetch: m.apiFetch }));
vi.mock('../context/SystemContext', () => ({
  useSystem: () => ({ showToast: m.showToast, t: (key: string) => key })
}));

const { ServiceManager } = await import('../components/services/ServiceManager');

/** Answer of the POST: set per test. */
let reply: { ok: boolean; body: Record<string, unknown> } = { ok: true, body: {} };

const services = [
  {
    Name: 'Spooler',
    DisplayName: 'Print Spooler',
    Status: 'Running',
    StartType: 'Automatic'
  }
];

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
    root!.render(<ServiceManager />);
  });
  await settle();
}

function select(): HTMLSelectElement {
  return container.querySelector('select') as HTMLSelectElement;
}

async function choose(value: string) {
  await act(async () => {
    const element = select();
    element.value = value;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

describe('ServiceManager', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    m.apiFetch.mockReset();
    m.showToast.mockReset();
    reply = { ok: true, body: { success: true, messageKey: 'hostServiceUpdated' } };
    m.apiFetch.mockImplementation((url: string) =>
      Promise.resolve(
        url === '/api/system/win-services'
          ? { ok: true, json: async () => ({ services }) }
          : { ok: reply.ok, json: async () => reply.body }
      )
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

  it('deja la fila como estaba cuando el host devuelve un error', async () => {
    await mount();
    expect(select().value).toBe('Automatic');

    reply = { ok: false, body: { success: false, errorKey: 'hostElevationCanceled' } };
    await choose('Disabled');

    expect(select().value).toBe('Automatic');
    expect(m.showToast).toHaveBeenCalled();
  });

  it('mueve la fila cuando el host confirma el cambio', async () => {
    await mount();
    expect(select().value).toBe('Automatic');

    await choose('Disabled');

    expect(select().value).toBe('Disabled');
  });
});

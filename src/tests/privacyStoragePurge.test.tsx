import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The purge waits for every cache delete before it reports a result. A failed
 * delete used to show the same text as a good purge, so the two must differ.
 */

const m = vi.hoisted(() => ({ showToast: vi.fn() }));

vi.mock('../context/SystemContext', () => ({
  useSystem: () => ({
    showToast: m.showToast,
    soundBeepEnabled: false,
    t: (key: string) => key
  })
}));

vi.mock('../utils/audioBeep', () => ({ soundEffects: { actionSuccess: vi.fn() } }));

const { PrivacySecurityModal } = await import('../components/security/PrivacySecurityModal');

let root: Root | null = null;
let container: HTMLElement;
const originalCaches = (globalThis as { caches?: unknown }).caches;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function setCaches(stub: { keys: () => Promise<string[]>; delete: (name: string) => Promise<boolean> }) {
  Object.defineProperty(globalThis, 'caches', { value: stub, configurable: true, writable: true });
}

async function mount() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<PrivacySecurityModal isOpen onClose={() => {}} />);
  });
  await settle();
}

async function purge() {
  const button = [...container.querySelectorAll('button')].find(
    (item) => item.textContent?.includes('privStoragePurge')
  );
  expect(button).toBeTruthy();
  await act(async () => {
    button!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await settle();
}

describe('PrivacySecurityModal purgeStorage', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    m.showToast.mockReset();
  });

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    container?.remove();
    if (originalCaches === undefined) {
      delete (globalThis as { caches?: unknown }).caches;
    } else {
      Object.defineProperty(globalThis, 'caches', {
        value: originalCaches,
        configurable: true,
        writable: true
      });
    }
    vi.restoreAllMocks();
  });

  it('confirma la purga cuando las cachés se borran', async () => {
    const deleted: string[] = [];
    setCaches({
      keys: async () => ['nexus-shell', 'nexus-assets'],
      delete: async (name: string) => {
        deleted.push(name);
        return true;
      }
    });

    await mount();
    await purge();

    expect(deleted).toEqual(['nexus-shell', 'nexus-assets']);
    expect(m.showToast).toHaveBeenCalledWith('privToastStoragePurged');
    expect(m.showToast).not.toHaveBeenCalledWith('privToastStorageFailed');
  });

  it('avisa el fallo cuando una caché no se borra', async () => {
    setCaches({
      keys: async () => ['nexus-shell', 'nexus-assets'],
      delete: async (name: string) => name === 'nexus-shell'
    });

    await mount();
    await purge();

    expect(m.showToast).toHaveBeenCalledWith('privToastStorageFailed');
    expect(m.showToast).not.toHaveBeenCalledWith('privToastStoragePurged');
    expect(container.textContent).not.toContain('privStoragePurged');
  });

  it('cuenta como purgado cuando el navegador no tiene caches', async () => {
    // The real check is `'caches' in window`, so the property must not exist.
    delete (globalThis as { caches?: unknown }).caches;

    await mount();
    await purge();

    expect(m.showToast).toHaveBeenCalledWith('privToastStoragePurged');
    expect(m.showToast).not.toHaveBeenCalledWith('privToastStorageFailed');
  });
});

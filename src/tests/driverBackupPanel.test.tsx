import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRANSLATIONS } from '../i18n/translations';

/**
 * The panel lists 144 packages in one backup, so the picker has a filter, a
 * MARK ALL that must stay inside what the filter shows, marks that survive a
 * reload, and two steps before a backup is deleted or a batch is installed.
 */

const m = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  showToast: vi.fn(),
  state: { language: 'es' as 'es' | 'en', progressRunning: false }
}));

vi.mock('../utils/realSystemEngine', () => ({ apiFetch: m.apiFetch }));
vi.mock('../context/SystemContext', () => {
  // One translator for every render: a new one each time would restart the
  // load effects on every state change.
  const translate = (key: string) => (TRANSLATIONS[m.state.language] as Record<string, string>)[key] ?? key;
  return {
    useSystem: () => ({ showToast: m.showToast, language: m.state.language, t: translate })
  };
});

const { DriverBackupPanel } = await import('../components/advanced/DriverBackupPanel');

const FOLDER = 'C:\\Nexus\\drivers-backup\\2026-12-12T13-08-28';
const BACKUPS = [
  {
    path: FOLDER,
    name: '2026-12-12T13-08-28',
    fileCount: 3,
    sizeBytes: 1024,
    createdAt: '2026-12-12T13:08:28.000Z'
  }
];
const FILES = [
  { name: 'oem1.inf', relative: 'oem1.inf' },
  { name: 'oem10.inf', relative: 'sub/oem10.inf' },
  { name: 'net2.inf', relative: 'net2.inf' }
];

const PROGRESS = '/api/system/drivers/backup/restore/progress';
const RESTORE = '/api/system/drivers/backup/restore';

function answer(path: string): unknown {
  if (path.startsWith('/api/system/drivers/backup/files')) return { success: true, files: FILES };
  if (path === PROGRESS) {
    return m.state.progressRunning ? { running: true, total: 5, done: 1 } : { running: false };
  }
  if (path === '/api/system/drivers/backup/delete') return { success: true };
  if (path === RESTORE) return { success: true, added: 1, failed: 0 };
  if (path.startsWith('/api/system/apps/leftovers/backups')) return { backups: [] };
  if (path.startsWith('/api/system/drivers/backups')) {
    return { backups: BACKUPS, dir: 'C:\\Nexus\\drivers-backup' };
  }
  return {};
}

let root: Root | null = null;
let container: HTMLElement;

async function settle() {
  await act(async () => {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
    else await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Moves the clock forward and lets the promises it wakes up finish. */
async function flush(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function mount() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<DriverBackupPanel />);
  });
  await settle();
}

async function unmount() {
  if (!root) return;
  act(() => root!.unmount());
  root = null;
  container.remove();
}

function buttons(): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('button')];
}

function button(label: string): HTMLButtonElement {
  const found = buttons().find((item) => (item.textContent ?? '').trim() === label);
  if (!found) throw new Error(`No hay botón "${label}"`);
  return found;
}

function hasButton(label: string): boolean {
  return buttons().some((item) => (item.textContent ?? '').trim() === label);
}

async function click(target: Element) {
  await act(async () => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await settle();
}

async function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
}

/** Visible files of the picker, read from the checkboxes. */
function listed(): string[] {
  return [...container.querySelectorAll('li label')].map((label) => (label.textContent ?? '').trim());
}

function checked(): string[] {
  return [...container.querySelectorAll<HTMLInputElement>('li input[type="checkbox"]')]
    .filter((box) => box.checked)
    .map((box) => (box.parentElement?.textContent ?? '').trim());
}

function stored(): Record<string, string[]> {
  const raw = localStorage.getItem('nexus_driver_pick');
  return raw ? JSON.parse(raw) : {};
}

function calls(path: string): unknown[][] {
  return m.apiFetch.mock.calls.filter(([sent]) => sent === path);
}

async function openPicker() {
  await click(button('ELEGIR'));
}

describe('DriverBackupPanel', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    m.apiFetch.mockReset();
    m.showToast.mockReset();
    m.state.language = 'es';
    m.state.progressRunning = false;
    localStorage.clear();
    m.apiFetch.mockImplementation((path: string) =>
      Promise.resolve({ ok: true, json: async () => answer(path) })
    );
  });

  afterEach(async () => {
    await unmount();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('filtra los .inf por nombre y avisa cuando ninguno coincide', async () => {
    await mount();
    await openPicker();

    expect(listed()).toEqual(['oem1.inf', 'sub/oem10.inf', 'net2.inf']);

    const filter = container.querySelector<HTMLInputElement>('input[type="search"]')!;
    await type(filter, 'oem1');

    expect(listed()).toEqual(['oem1.inf', 'sub/oem10.inf']);

    await type(filter, 'zzz');

    expect(listed()).toEqual([]);
    expect(container.textContent).toContain('Ningún .inf coincide con el filtro.');
  });

  it('MARCAR TODOS marca solo los .inf que muestra el filtro', async () => {
    await mount();
    await openPicker();
    const filter = container.querySelector<HTMLInputElement>('input[type="search"]')!;
    await type(filter, 'oem1');

    await click(button('MARCAR TODOS'));

    expect(checked()).toEqual(['oem1.inf', 'sub/oem10.inf']);
    expect(stored()).toEqual({ [FOLDER]: ['oem1.inf', 'sub/oem10.inf'] });
    expect(hasButton('RESTAURAR MARCADOS (2)')).toBe(true);
  });

  it('guarda las marcas y las muestra al volver a abrir el panel', async () => {
    await mount();
    await openPicker();

    const net = container.querySelectorAll<HTMLInputElement>('li input[type="checkbox"]')[2];
    await click(net!);

    expect(stored()).toEqual({ [FOLDER]: ['net2.inf'] });

    await unmount();
    await mount();
    await openPicker();

    expect(checked()).toEqual(['net2.inf']);
  });

  it('descarta la marca de un .inf que ya no está en el respaldo', async () => {
    localStorage.setItem('nexus_driver_pick', JSON.stringify({ [FOLDER]: ['old.inf', 'net2.inf'] }));
    await mount();
    await openPicker();

    expect(checked()).toEqual(['net2.inf']);
    expect(stored()).toEqual({ [FOLDER]: ['net2.inf'] });
  });

  it('pide confirmación antes de borrar y no borra si se cancela', async () => {
    await mount();

    await click(button('BORRAR'));
    expect(hasButton('CONFIRMAR')).toBe(true);
    expect(calls('/api/system/drivers/backup/delete')).toHaveLength(0);

    await click(button('CANCELAR'));
    expect(hasButton('BORRAR')).toBe(true);
    expect(calls('/api/system/drivers/backup/delete')).toHaveLength(0);

    await click(button('BORRAR'));
    await click(button('CONFIRMAR'));

    const sent = calls('/api/system/drivers/backup/delete');
    expect(sent).toHaveLength(1);
    expect(JSON.parse(String((sent[0][1] as RequestInit).body))).toEqual({ folder: FOLDER });
  });

  it('pide confirmación antes de restaurar y no restaura si se cancela', async () => {
    await mount();

    await click(button('RESTAURAR'));
    expect(hasButton('CONFIRMAR')).toBe(true);
    expect(calls('/api/system/drivers/backup/restore')).toHaveLength(0);

    await click(button('CANCELAR'));
    expect(hasButton('RESTAURAR')).toBe(true);
    expect(calls('/api/system/drivers/backup/restore')).toHaveLength(0);

    await click(button('RESTAURAR'));
    await click(button('CONFIRMAR'));

    const sent = calls('/api/system/drivers/backup/restore');
    expect(sent).toHaveLength(1);
    expect(JSON.parse(String((sent[0][1] as RequestInit).body))).toEqual({ folder: FOLDER });
  });

  it('lee el progreso al montar y no sondea más si nadie restaura', async () => {
    vi.useFakeTimers();
    await mount();

    expect(calls(PROGRESS)).toHaveLength(1);

    await flush(5000);

    expect(calls(PROGRESS)).toHaveLength(1);
  });

  it('sondea cada 1 s solo mientras dura la restauración', async () => {
    vi.useFakeTimers();
    let finishRestore: (() => void) | null = null;
    m.apiFetch.mockImplementation((path: string) => {
      if (path === RESTORE) {
        // The batch stays open: the panel keeps the restore running.
        return new Promise((resolve) => {
          finishRestore = () => resolve({ ok: true, json: async () => ({ success: true, added: 1, failed: 0 }) });
        });
      }
      return Promise.resolve({ ok: true, json: async () => answer(path) });
    });

    await mount();
    expect(calls(PROGRESS)).toHaveLength(1);

    m.state.progressRunning = true;
    await click(button('RESTAURAR'));
    await click(button('CONFIRMAR'));
    const afterStart = calls(PROGRESS).length;
    expect(container.textContent).toContain('Instalados 1 de 5');

    await flush(1000);
    expect(calls(PROGRESS)).toHaveLength(afterStart + 1);

    await flush(1000);
    expect(calls(PROGRESS)).toHaveLength(afterStart + 2);

    m.state.progressRunning = false;
    await act(async () => {
      finishRestore!();
    });
    await settle();
    const afterEnd = calls(PROGRESS).length;

    await flush(5000);

    expect(calls(PROGRESS)).toHaveLength(afterEnd);
    expect(container.textContent).not.toContain('Instalados 1 de 5');
  });

  it('confirma los marcados y restaura solo esos .inf', async () => {
    await mount();
    await openPicker();
    const filter = container.querySelector<HTMLInputElement>('input[type="search"]')!;
    await type(filter, 'oem1');
    await click(button('MARCAR TODOS'));

    const restorePicked = button('RESTAURAR MARCADOS (2)');
    await click(restorePicked);

    expect(hasButton('CONFIRMAR')).toBe(true);
    expect(calls('/api/system/drivers/backup/restore')).toHaveLength(0);

    await click(button('CONFIRMAR'));

    const sent = calls('/api/system/drivers/backup/restore');
    expect(sent).toHaveLength(1);
    expect(JSON.parse(String((sent[0][1] as RequestInit).body))).toEqual({
      folder: FOLDER,
      files: ['oem1.inf', 'sub/oem10.inf']
    });
  });
});

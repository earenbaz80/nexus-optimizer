import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  hostUnreachableMessage,
  useHostInspection,
  type HostInspection
} from '../hooks/useHostInspection';

/**
 * The host read used to live inside SystemContext: a failed read left
 * isDesktopEnvironment at false, and App showed "computers only". The hook
 * keeps a phase instead, so the screens can tell a failed read from a phone.
 *
 * The read goes in three steps (host, client probes, inventories), and each
 * inventory is published as it arrives: a screen stops saying "reading" when
 * its own list lands, not when the slowest one does.
 */

const m = vi.hoisted(() => ({
  getFullSystemReport: vi.fn(),
  auditRealClientStorage: vi.fn(),
  fetchRealHostInfo: vi.fn(),
  fetchRealHostProcesses: vi.fn(),
  fetchRealHostDrivers: vi.fn(),
  fetchRealHostRegisteredApps: vi.fn(),
  fetchRealHostStoreApps: vi.fn(),
  fetchRealHostServices: vi.fn(),
  fetchRealHostConfiguration: vi.fn(),
  measureRealPing: vi.fn()
}));

vi.mock('../utils/hardwareDetector', () => ({
  getFullSystemReport: m.getFullSystemReport
}));

vi.mock('../utils/realSystemEngine', () => ({
  auditRealClientStorage: m.auditRealClientStorage,
  fetchRealHostInfo: m.fetchRealHostInfo,
  fetchRealHostProcesses: m.fetchRealHostProcesses,
  fetchRealHostDrivers: m.fetchRealHostDrivers,
  fetchRealHostRegisteredApps: m.fetchRealHostRegisteredApps,
  fetchRealHostStoreApps: m.fetchRealHostStoreApps,
  mergeHostApps: (registered: any[], store: any[] | null) => {
    const names = new Set(registered.map((app: any) => String(app?.name || '').toLowerCase()));
    const seen = new Set<string>();
    const extra = (store ?? []).filter((app: any) => {
      const name = String(app?.name || '').toLowerCase();
      if (!name || names.has(name)) return false;
      const pkg = String(app?.packageName || app?.id || name).toLowerCase();
      if (seen.has(pkg)) return false;
      seen.add(pkg);
      return true;
    });
    return [...registered, ...extra];
  },
  fetchRealHostServices: m.fetchRealHostServices,
  fetchRealHostConfiguration: m.fetchRealHostConfiguration,
  measureRealPing: m.measureRealPing
}));

const host = { platform: 'win32', cpuCoresCount: 8 } as any;
const report = { software: { isDesktop: true }, hardware: { isDesktop: true } } as any;

let latest: ReturnType<typeof useHostInspection> | null = null;
let root: Root | null = null;

function Harness({ apply }: { apply: (inspection: HostInspection) => void }) {
  latest = useHostInspection(apply);
  return <p>{latest.phase}</p>;
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mount(apply: (inspection: HostInspection) => void) {
  const container = document.createElement('div');
  root = createRoot(container);
  await act(async () => {
    root!.render(<Harness apply={apply} />);
  });
  await flush();
}

function resolveHostReads() {
  m.getFullSystemReport.mockResolvedValue(report);
  m.auditRealClientStorage.mockResolvedValue({} as any);
  m.fetchRealHostProcesses.mockResolvedValue([]);
  m.fetchRealHostDrivers.mockResolvedValue([]);
  m.fetchRealHostRegisteredApps.mockResolvedValue([]);
  m.fetchRealHostStoreApps.mockResolvedValue([]);
  m.fetchRealHostServices.mockResolvedValue([]);
  m.fetchRealHostConfiguration.mockResolvedValue([]);
  m.measureRealPing.mockResolvedValue({ latencyMs: 4, jitterMs: 1 });
}

/** The last state the provider would have applied. */
const lastApplied = (apply: ReturnType<typeof vi.fn>) => apply.mock.calls.at(-1)![0] as HostInspection;

describe('useHostInspection', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.values(m).forEach((fn) => fn.mockReset());
    resolveHostReads();
    latest = null;
  });

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    vi.restoreAllMocks();
  });

  it('reaches ready and applies the inspection when the host answers', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    const apply = vi.fn();

    await mount(apply);

    expect(latest?.phase).toBe('ready');
    expect(latest?.error).toBeNull();
    // Host first, with no report and no inventory.
    expect(apply.mock.calls[0][0].host).toBe(host);
    expect(apply.mock.calls[0][0].report).toBeNull();
    expect(apply.mock.calls[0][0].listsReady).toBe(false);
    // The last state carries the report and every inventory.
    const last = lastApplied(apply);
    expect(last.report).toBe(report);
    expect(last.listsReady).toBe(true);
    expect(last.inventoryReady).toEqual({
      processes: true,
      drivers: true,
      software: true,
      storeApps: true,
      services: true,
      configs: true
    });
    expect(last.storeAppsUnreadable).toBe(false);
  });

  it('reaches ready before the client report answers', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    let releaseReport: (value: any) => void = () => {};
    m.getFullSystemReport.mockReturnValue(new Promise((resolve) => { releaseReport = resolve; }));
    const apply = vi.fn();

    await mount(apply);

    expect(latest?.phase).toBe('ready');
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][0].report).toBeNull();

    await act(async () => {
      releaseReport(report);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(lastApplied(apply).report).toBe(report);
    expect(lastApplied(apply).listsReady).toBe(true);
  });

  it('reaches ready before the inventories answer, without publishing them', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    let releaseSoftware: (value: any) => void = () => {};
    m.fetchRealHostRegisteredApps.mockReturnValue(new Promise((resolve) => { releaseSoftware = resolve; }));
    const apply = vi.fn();

    await mount(apply);

    expect(latest?.phase).toBe('ready');
    // The software list has not arrived: its flag stays false, so the screen
    // keeps saying "reading" instead of showing an empty list.
    expect(lastApplied(apply).inventoryReady.software).toBe(false);
    expect(lastApplied(apply).software).toEqual([]);

    await act(async () => {
      releaseSoftware([{ name: 'uno' }]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(lastApplied(apply).inventoryReady.software).toBe(true);
    expect(lastApplied(apply).inventoryReady.storeApps).toBe(true);
    expect(lastApplied(apply).software).toEqual([{ name: 'uno' }]);
  });

  it('publishes the registry list, then adds the Store apps when they arrive', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    let releaseStore: (value: any) => void = () => {};
    m.fetchRealHostRegisteredApps.mockResolvedValue([{ name: 'uno' }]);
    m.fetchRealHostStoreApps.mockReturnValue(new Promise((resolve) => { releaseStore = resolve; }));
    const apply = vi.fn();

    await mount(apply);

    // The registry list is on screen while the packages are still coming, and
    // the flag says so: the count is real and will grow.
    expect(lastApplied(apply).inventoryReady.software).toBe(true);
    expect(lastApplied(apply).inventoryReady.storeApps).toBe(false);
    expect(lastApplied(apply).software).toEqual([{ name: 'uno' }]);
    expect(lastApplied(apply).listsReady).toBe(false);

    await act(async () => {
      releaseStore([{ name: 'Uno (Windows Store App)' }, { name: 'dos' }]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(lastApplied(apply).inventoryReady.storeApps).toBe(true);
    // The Store entry keeps its own name and comes after the registry ones.
    expect(lastApplied(apply).software.map((app: any) => app.name)).toEqual([
      'uno',
      'Uno (Windows Store App)',
      'dos'
    ]);
    expect(lastApplied(apply).listsReady).toBe(true);
  });

  it('ends the Store wait and marks it unreadable when the package read fails', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    m.fetchRealHostRegisteredApps.mockResolvedValue([{ name: 'uno' }]);
    m.fetchRealHostStoreApps.mockRejectedValue(new Error('paquetes caídos'));
    const apply = vi.fn();

    await mount(apply);

    expect(lastApplied(apply).inventoryReady.storeApps).toBe(true);
    expect(lastApplied(apply).storeAppsUnreadable).toBe(true);
    expect(lastApplied(apply).software).toEqual([{ name: 'uno' }]);
  });

  it('marks the Store list unreadable when the read is refused (null)', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    m.fetchRealHostRegisteredApps.mockResolvedValue([{ name: 'uno' }]);
    m.fetchRealHostStoreApps.mockResolvedValue(null);
    const apply = vi.fn();

    await mount(apply);

    expect(lastApplied(apply).inventoryReady.storeApps).toBe(true);
    expect(lastApplied(apply).storeAppsUnreadable).toBe(true);
    expect(lastApplied(apply).software).toEqual([{ name: 'uno' }]);
    expect(lastApplied(apply).listsReady).toBe(true);
  });

  it('keeps two Store packages that share a visible name but are different packages', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    m.fetchRealHostRegisteredApps.mockResolvedValue([{ name: 'uno' }]);
    m.fetchRealHostStoreApps.mockResolvedValue([
      { name: 'Misma App (Windows Store App)', packageName: 'Pkg.Uno_1.0' },
      { name: 'Misma App (Windows Store App)', packageName: 'Pkg.Dos_2.0' }
    ]);
    const apply = vi.fn();

    await mount(apply);

    expect(lastApplied(apply).software.map((app: any) => app.packageName)).toEqual([
      undefined,
      'Pkg.Uno_1.0',
      'Pkg.Dos_2.0'
    ]);
  });

  it('publishes each inventory as it arrives instead of waiting for all', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    let releaseSoftware: (value: any) => void = () => {};
    m.fetchRealHostRegisteredApps.mockReturnValue(new Promise((resolve) => { releaseSoftware = resolve; }));
    m.fetchRealHostDrivers.mockResolvedValue([{ name: 'driver' }]);
    const apply = vi.fn();

    await mount(apply);

    // Drivers are here while software is still in flight.
    const last = lastApplied(apply);
    expect(last.inventoryReady.drivers).toBe(true);
    expect(last.drivers).toEqual([{ name: 'driver' }]);
    expect(last.inventoryReady.software).toBe(false);
    expect(last.listsReady).toBe(false);

    await act(async () => {
      releaseSoftware([{ name: 'uno' }]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(lastApplied(apply).listsReady).toBe(true);
  });

  it('reaches error, with a reason, when the server returns no host', async () => {
    m.fetchRealHostInfo.mockResolvedValue(null);
    const apply = vi.fn();

    await mount(apply);

    expect(latest?.phase).toBe('error');
    expect(latest?.error).toBe(hostUnreachableMessage());
    expect(apply).not.toHaveBeenCalled();
  });

  it('reaches error when the host read throws', async () => {
    m.fetchRealHostInfo.mockRejectedValue(new Error('lectura del host caída'));
    const apply = vi.fn();

    await mount(apply);

    expect(latest?.phase).toBe('error');
    expect(latest?.error).toContain('lectura del host caída');
    expect(apply).not.toHaveBeenCalled();
  });

  it('keeps the host reading when the client probe fails', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    m.getFullSystemReport.mockRejectedValue(new Error('sonda del cliente caída'));
    const apply = vi.fn();

    await mount(apply);

    expect(latest?.phase).toBe('ready');
    expect(latest?.error).toBeNull();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][0].host).toBe(host);
  });

  it('shows loading during the retry and ready when the host answers it', async () => {
    m.fetchRealHostInfo.mockResolvedValueOnce(null);
    const apply = vi.fn();
    await mount(apply);
    expect(latest?.phase).toBe('error');

    let release: (value: any) => void = () => {};
    m.fetchRealHostInfo.mockReturnValueOnce(new Promise((resolve) => { release = resolve; }));

    act(() => { void latest!.reload(); });
    expect(latest?.phase).toBe('loading');

    await act(async () => {
      release(host);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(latest?.phase).toBe('ready');
    expect(latest?.error).toBeNull();
    expect(lastApplied(apply).listsReady).toBe(true);
  });
});

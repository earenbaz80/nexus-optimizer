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
 */

const m = vi.hoisted(() => ({
  getFullSystemReport: vi.fn(),
  auditRealClientStorage: vi.fn(),
  fetchRealHostInfo: vi.fn(),
  fetchRealHostProcesses: vi.fn(),
  fetchRealHostDrivers: vi.fn(),
  fetchRealHostSoftware: vi.fn(),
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
  fetchRealHostSoftware: m.fetchRealHostSoftware,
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
  m.fetchRealHostSoftware.mockResolvedValue([]);
  m.fetchRealHostServices.mockResolvedValue([]);
  m.fetchRealHostConfiguration.mockResolvedValue([]);
  m.measureRealPing.mockResolvedValue({ latencyMs: 4, jitterMs: 1 });
}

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
    // Host first, then the client probes, then the lists.
    expect(apply).toHaveBeenCalledTimes(3);
    expect(apply.mock.calls[0][0].host).toBe(host);
    expect(apply.mock.calls[0][0].report).toBeNull();
    expect(apply.mock.calls[2][0].report).toBe(report);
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

    expect(apply).toHaveBeenCalledTimes(3);
    expect(apply.mock.calls[1][0].report).toBe(report);
  });

  it('reaches ready before the inventories answer', async () => {
    m.fetchRealHostInfo.mockResolvedValue(host);
    let releaseSoftware: (value: any) => void = () => {};
    m.fetchRealHostSoftware.mockReturnValue(new Promise((resolve) => { releaseSoftware = resolve; }));
    const apply = vi.fn();

    await mount(apply);

    expect(latest?.phase).toBe('ready');
    expect(apply).toHaveBeenCalledTimes(2);
    expect(apply.mock.calls[1][0].software).toEqual([]);

    await act(async () => {
      releaseSoftware([{ name: 'uno' }]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(apply).toHaveBeenCalledTimes(3);
    expect(apply.mock.calls[2][0].software).toEqual([{ name: 'uno' }]);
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
    expect(apply).toHaveBeenCalledTimes(3);
  });
});

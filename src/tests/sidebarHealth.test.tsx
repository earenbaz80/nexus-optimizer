import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SidebarNav } from '../components/layout/SidebarNav';

/**
 * The sidebar used to print the raw `healthScore` (a context default) while the
 * header and the dashboard used the shared provenance rule. All three must show
 * the same reading: a score only when the host answered and there is at least
 * one sample, and its coverage next to it.
 */

const { systemMock } = vi.hoisted(() => {
  const es: Record<string, string> = {
    measurementUnavailable: 'no disponible',
    healthCoverageOne: '1 lectura',
    healthCoverageMany: '{count} lecturas',
    healthNoCoverage: 'sin lecturas'
  };

  return {
    systemMock: {
    activeTab: 'dashboard',
    setActiveTab: () => {},
    drivers: [],
    software: [],
    registryItems: [] as Array<unknown>,
    startupItems: [] as Array<unknown>,
    installedApps: [],
    healthScore: 85,
    hostInfo: null as unknown,
    realReport: null,
    startSystemScan: () => {},
    scanState: 'idle',
    boostProfile: 'balanced',
    setBoostProfile: () => {},
    isSidebarCollapsed: false,
    toggleSidebarCollapse: () => {},
    t: (key: string) => es[key] ?? key
    }
  };
});

vi.mock('../context/SystemContext', () => ({
  useSystem: () => systemMock
}));

vi.mock('../components/common/PWAInstallButton', () => ({
  PWAInstallButton: () => null
}));

describe('salud en el sidebar', () => {
  it('no muestra el 85% por defecto cuando no hay lecturas del host', () => {
    systemMock.hostInfo = null;
    systemMock.registryItems = [];
    systemMock.startupItems = [];
    systemMock.isSidebarCollapsed = false;

    const html = renderToStaticMarkup(<SidebarNav />);

    expect(html).toContain('no disponible');
    expect(html).not.toContain('85%');
    expect(html).toContain('sin lecturas');
  });

  it('muestra el puntaje y su cobertura cuando el host respondió', () => {
    systemMock.hostInfo = {};
    systemMock.registryItems = [1, 2, 3];
    systemMock.startupItems = [1, 2];
    systemMock.isSidebarCollapsed = false;

    const html = renderToStaticMarkup(<SidebarNav />);

    expect(html).toContain('85%');
    expect(html).toContain('5 lecturas');
    expect(html).not.toContain('sin lecturas');
  });

  it('mantiene el criterio en el badge plegado', () => {
    systemMock.hostInfo = null;
    systemMock.registryItems = [];
    systemMock.startupItems = [];
    systemMock.isSidebarCollapsed = true;

    const html = renderToStaticMarkup(<SidebarNav />);

    expect(html).not.toContain('85%');
    expect(html).toContain('no disponible');
  });
});

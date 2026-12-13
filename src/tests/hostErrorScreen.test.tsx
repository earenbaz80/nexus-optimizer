import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TRANSLATIONS } from '../i18n/translations';
import App from '../App';
import type { HostPhase } from '../hooks/useHostInspection';

/**
 * A host read that fails must not look like a phone. App has to show the host
 * notice with its retry button, and keep the mobile guard for real mobile
 * clients only (the host answered and said it is not a desktop).
 */

const { systemMock } = vi.hoisted(() => ({
  systemMock: {
    activeTab: 'dashboard',
    setActiveTab: () => {},
    startSystemScan: () => {},
    scanState: 'idle',
    boostProfile: 'balanced',
    setBoostProfile: () => {},
    isInspectingHardware: false,
    isSupportedOS: false,
    isRealHardwareDetected: false,
    isDesktopEnvironment: false,
    hasCheckedSystem: false,
    hostPhase: 'error' as HostPhase,
    hostError: null as string | null,
    realReport: null,
    hostInfo: null,
    telemetry: {
      cpuTotal: null,
      cpuCores: [],
      cpuTemp: null,
      gpuTemp: null,
      ramUsedGb: 0,
      ramTotalGb: 0,
      ramPercentage: null,
      diskReadMbps: null,
      diskWriteMbps: null,
      diskPercentage: null,
      gpuUsage: 0,
      gpuMemoryTotalGb: 0,
      netDownMbps: null,
      netUpMbps: null,
      cpuDetails: null,
      ramDetails: null,
      gpuDetails: null,
      history: { cpu: [], ram: [], disk: [], net: [] },
      historyTimeSeries: []
    },
    registryItems: [],
    startupItems: [],
    installedApps: [],
    drivers: [],
    software: [],
    processes: [],
    services: [],
    scanCategories: [],
    scanProgress: 0,
    isSidebarCollapsed: false,
    toggleSidebarCollapse: () => {},
    toastMessage: null,
    showToast: () => {},
    powerProfiles: [],
    activePowerPlan: null,
    isAdmin: null,
    healthScore: Number.NaN,
    totalPurgeFreedMb: 0,
    totalCleanFreedMb: 0,
    lastOptimizationDate: null,
    refreshRealHardwareReport: () => {},
    t: (key: string) => (TRANSLATIONS.es as Record<string, string>)[key] ?? key
  }
}));

vi.mock('../context/SystemContext', () => ({
  SystemProvider: ({ children }: { children: React.ReactNode }) => children,
  useSystem: () => systemMock
}));

function render(overrides: Partial<typeof systemMock>) {
  Object.assign(systemMock, {
    hostPhase: 'ready',
    hostError: null,
    isDesktopEnvironment: true,
    hasCheckedSystem: true
  }, overrides);
  return renderToStaticMarkup(<App />);
}

describe('host failure screen', () => {
  it('shows the host notice with a retry, not the mobile guard', () => {
    const html = render({ hostPhase: 'error', hostError: 'El servidor local no devolvió datos del sistema.' });

    expect(html).toContain('NO SE PUDO LEER EL HOST');
    expect(html).toContain('Reintentar lectura del host');
    expect(html).toContain('El servidor local no devolvió datos del sistema.');
    expect(html).not.toContain('ACCESO RESTRINGIDO: SOLO ORDENADORES');
    expect(html).not.toContain('DISPOSITIVO MÓVIL O TABLET DETECTADO');
  });

  it('keeps the mobile guard when the host answered and the client is not a desktop', () => {
    const html = render({ hostPhase: 'ready', isDesktopEnvironment: false, hasCheckedSystem: true });

    expect(html).toContain('ACCESO RESTRINGIDO: SOLO ORDENADORES');
    expect(html).not.toContain('NO SE PUDO LEER EL HOST');
  });

  it('draws the shell while the host read is in progress', () => {
    const html = render({ hostPhase: 'loading', isInspectingHardware: true, hasCheckedSystem: false });

    // The boot card used to hold the whole window; now the app draws and the
    // readings arrive behind it. "Not read yet" must not trip a guard either.
    expect(html).toContain('NEXUS');
    expect(html).not.toContain('NEXUS BIOS / POST TELEMETRY');
    expect(html).not.toContain('ACCESO RESTRINGIDO: SOLO ORDENADORES');
    expect(html).not.toContain('NO SE PUDO LEER EL HOST');
  });
});

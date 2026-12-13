import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Header } from '../components/layout/Header';

/**
 * The header total is the host reading. navigator.deviceMemory (32, 8, 4...) is
 * a rounded hint: before the host answers, the header shows a dash and no total.
 */

const { systemMock } = vi.hoisted(() => ({
  systemMock: {
    setActiveTab: () => {},
    boostProfile: 'balanced',
    setBoostProfile: () => {},
    powerProfiles: [],
    activePowerPlan: null,
    purgeRamNow: () => {},
    isPurgingRam: false,
    language: 'en',
    t: (key: string) => key,
    realReport: { hardware: { deviceMemoryGb: 32 } },
    hostInfo: null as any,
    healthScore: 0,
    registryItems: [],
    startupItems: [],
    totalPurgeFreedMb: 0,
    totalCleanFreedMb: 0,
    totalIssuesRepaired: 0,
    lastOptimizationDate: null,
    telemetry: {
      ramTotalGb: 32,
      ramUsedGb: 0,
      ramPercentage: 0,
      cpuTotal: 0,
      cpuCores: [],
      cpuTemp: null,
      cpuDetails: null,
      gpuUsage: 0,
      diskReadMbps: null,
      diskWriteMbps: null,
      netDownMbps: null,
      netUpMbps: null,
      history: { cpu: [], ram: [], disk: [], net: [] }
    }
  }
}));

vi.mock('../context/SystemContext', () => ({
  useSystem: () => systemMock
}));

describe('total de RAM en el header', () => {
  it('muestra un guion y no el total del navegador mientras el host no contestó', () => {
    systemMock.hostInfo = null;

    const html = renderToStaticMarkup(<Header />);

    expect(html).toContain('(—/— GB)');
    expect(html).not.toContain('/32 GB');
  });

  it('muestra el total del host cuando la lectura llegó', () => {
    systemMock.hostInfo = {
      totalMemMb: 65414,
      usedMemMb: 32707,
      memPercentage: 50,
      ramDetails: { totalGb: 63.9 }
    };

    const html = renderToStaticMarkup(<Header />);

    expect(html).toContain('63.9');
    expect(html).not.toContain('(—/— GB)');
    systemMock.hostInfo = null;
  });
});

import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SmartCareDashboard } from '../components/dashboard/SmartCareDashboard';
import { RealTimeMonitor } from '../components/monitor/RealTimeMonitor';
import { readCpuIdentity } from '../shared/cpuReading';

/**
 * The detector starts cores at 0 and architecture at "" and marks them as read
 * only through cpuCoresDetected / cpuArchitectureDetected. Without those flags,
 * a number on screen ("0 Cores", the old "4 Cores" default, "x86_64") is a
 * default, not a measurement.
 */

const { systemMock } = vi.hoisted(() => {
  const es: Record<string, string> = {
    measurementUnavailable: 'no disponible',
    rtmCoresThreads: '{cores} CORES · {threads} HILOS'
  };

  return {
    systemMock: {
      healthScore: 92,
      lastOptimizationDate: 'Hoy',
    totalPurgeFreedMb: 0,
    totalCleanFreedMb: 0,
      totalIssuesRepaired: 0,
      scanState: 'idle',
      scanProgress: 0,
      currentScanningCategory: null,
      scanCategories: [],
      toggleScanCategory: () => {},
      startSystemScan: () => {},
      executeOptimization: () => {},
      resetScan: () => {},
      setActiveTab: () => {},
      registryItems: [],
      startupItems: [],
      hostInfo: null,
      processes: [],
      killProcess: () => {},
      purgeRamNow: () => {},
      isPurgingRam: false,
      boostProfile: 'balanced',
      setBoostProfile: () => {},
      refreshRealHardwareReport: () => {},
      isInspectingHardware: false,
      probeAudio: async () => ({ available: false as const }),
      isProbingAudio: false,
      t: (key: string) => es[key] ?? key,
      telemetry: {
        cpuCores: [],
        cpuTemp: 0,
        cpuTotal: 12,
        gpuUsage: 0,
        gpuTemp: 0,
        gpuMemoryTotalGb: 0,
        ramPercentage: 60,
        ramUsedGb: 12,
        diskReadMbps: 0,
        diskWriteMbps: 0,
        netDownMbps: 0,
        netUpMbps: 0,
        cpuDetails: undefined,
        ramDetails: undefined,
        history: { cpu: [], ram: [], disk: [], net: [] }
      },
      realReport: {
        hardware: {
          cpuCores: 0,
          cpuCoresDetected: false,
          cpuArchitecture: 'x86_64',
          cpuArchitectureDetected: false,
          cpuBenchmarkIpcScore: 0,
          gpuRenderer: 'NVIDIA GeForce RTX 4070',
          gpuVendor: 'NVIDIA Corporation',
          webglVersion: 'WebGL 2.0',
          maxTextureSize: 16384,
          heapMemoryLimitMb: 4096,
          heapMemoryUsedMb: 512,
          screenWidth: 2560,
          screenHeight: 1440,
          pixelRatio: 1,
          colorDepth: 24,
          colorGamutP3: false,
          refreshRateHz: 165,
          screenDetected: true,
          colorGamutDetected: true,
          refreshRateDetected: true,
          connectionType: 'ethernet',
          downlinkSpeedMbps: 940,
          rttLatencyMs: 12,
          audioSampleRate: null,
          audioOutputLatencyMs: null,
          speakersCount: 2,
          microphonesCount: 1,
          camerasCount: 1,
          gamepadsCount: 0,
          storageQuotaGb: 512,
          storageUsedGb: 40,
          hasWebAssembly: true,
          hasWebGPU: true,
          hasBluetooth: true,
          hasUsb: true
        },
        software: {
          osName: 'Microsoft Windows 11 Pro',
          osVersion: '10.0.22631',
          browserName: 'Firefox',
          engineName: 'Gecko',
          is64Bit: true
        },
        isRealHardwareDetected: true,
        isSupportedDesktop: true,
        inspectionTimestamp: '2026-12-08T00:00:00.000Z'
      } as any
    }
  };
});

vi.mock('../context/SystemContext', () => ({
  useSystem: () => systemMock
}));

describe('núcleos y arquitectura sin medición', () => {
  it('readCpuIdentity ignora los valores por defecto sin flag', () => {
    expect(readCpuIdentity({ cpuCores: 0, cpuCoresDetected: false, cpuArchitecture: 'x86_64', cpuArchitectureDetected: false }))
      .toEqual({ cores: null, architecture: null });
    expect(readCpuIdentity({ cpuCores: 0, cpuArchitecture: '' })).toEqual({ cores: null, architecture: null });
    expect(readCpuIdentity(null)).toEqual({ cores: null, architecture: null });
    expect(readCpuIdentity({ cpuCores: 16, cpuCoresDetected: true, cpuArchitecture: 'x86_64', cpuArchitectureDetected: true }))
      .toEqual({ cores: 16, architecture: 'x86_64' });
  });

  it('el dashboard no imprime Cores ni arquitectura por defecto', () => {
    const html = renderToStaticMarkup(<SmartCareDashboard />);

    expect(html).not.toMatch(/0 Cores/);
    expect(html).not.toMatch(/4 Cores/);
    expect(html).not.toContain('(x86_64)');
    expect(html).toContain('no disponible');
  });

  it('telemetría no imprime Cores ni arquitectura por defecto', () => {
    const html = renderToStaticMarkup(<RealTimeMonitor />);

    expect(html).not.toMatch(/0 Cores/);
    expect(html).not.toMatch(/4 Cores/);
    expect(html).not.toContain('x86_64');
    expect(html).toContain('no disponible');
  });

  it('telemetría no imprime la concurrencia del navegador como núcleos', () => {
    // hardwareConcurrency cuenta hilos: con 8 núcleos y 16 hilos el navegador
    // informa 16. Ese número no es un conteo de núcleos.
    systemMock.realReport.hardware.cpuCores = 16;
    systemMock.realReport.hardware.cpuCoresDetected = true;
    systemMock.realReport.hardware.cpuArchitecture = 'x86_64';
    systemMock.realReport.hardware.cpuArchitectureDetected = true;

    const html = renderToStaticMarkup(<RealTimeMonitor />);

    expect(html).not.toContain('16 CORES');
    expect(html).toContain('no disponible');
    expect(html).toContain('x86_64');
  });

  it('telemetría imprime los núcleos que informa el host', () => {
    systemMock.hostInfo = { cpuCoresCount: 8 } as any;

    const html = renderToStaticMarkup(<RealTimeMonitor />);

    expect(html).toContain('8 CORES');
    systemMock.hostInfo = null;
  });
});

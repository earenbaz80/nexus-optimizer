import { describe, it, expect } from 'vitest';
import { generateAsciiReport } from '../utils/reportExporter';
import { buildSysInfoText } from '../shared/sysinfoReport';
import { NO_READING, measured } from '../shared/measurement';

// The app starts in English now; these cases check the Spanish texts.
localStorage.setItem('nexus_lang', 'es');

/**
 * Guard across both text surfaces: with nothing read, the report and `sysinfo`
 * must not print any of the values the app used to invent. If a fallback comes
 * back, these tests fail.
 */

const INVENTED = [
  'Windows',
  '4 Cores',
  'Generic WebGL',
  '1920x1080',
  '60Hz',
  '60 Hz',
  '32-Bit',
  'sRGB',
  'WebGL 1.0',
  'Desktop PC',
  '16 GB',
  'Generic Graphics Adapter',
  'Standard WebGL Rasterizer'
];

const unreadReport = () =>
  generateAsciiReport({
    healthScore: 85,
    healthSampleCount: 0,
    totalPurgeFreedMb: 0,
    totalCleanFreedMb: 0,
    totalIssuesRepaired: 0,
    lastOptimizationDate: 'Hoy',
    report: null,
    hostInfo: undefined
  });

const unreadSysInfo = () =>
  buildSysInfoText({
    hardware: null,
    software: null,
    ram: NO_READING,
    health: NO_READING,
    labels: { detected: 'detectado', indexLabel: 'ÍNDICE' }
  });

describe('unread values', () => {
  it('the report prints no invented value when nothing was read', () => {
    const text = unreadReport();

    for (const invented of INVENTED) {
      expect(text).not.toContain(invented);
    }
    expect(text).toContain('no disponible');
  });

  it('the CLI prints no invented value when nothing was read', () => {
    const text = unreadSysInfo();

    for (const invented of INVENTED) {
      expect(text).not.toContain(invented);
    }
    expect(text.match(/no disponible/g)).toHaveLength(7);
  });

  it('still prints the values that were actually read', () => {
    const sysinfo = buildSysInfoText({
      hardware: {
        cpuCores: 12,
        cpuCoresDetected: true,
        cpuArchitecture: 'x86_64',
        cpuArchitectureDetected: true,
        cpuBenchmarkIpcScore: 3000,
        gpuDetected: true,
        gpuRenderer: 'AMD Radeon RX 7900',
        webglVersion: 'WebGL 2.0',
        screenDetected: true,
        screenWidth: 3440,
        screenHeight: 1440,
        refreshRateDetected: true,
        refreshRateHz: 100
      },
      software: { osName: 'Microsoft Windows 11 Pro', osVersion: '10.0.26100', is64Bit: true },
      ram: measured({ gb: 32, source: 'host' }),
      health: measured({ score: 90, sampleCount: 4 }),
      labels: { detected: 'detectado', indexLabel: 'ÍNDICE' }
    } as Parameters<typeof buildSysInfoText>[0]);

    expect(sysinfo).toContain('12 Cores');
    expect(sysinfo).toContain('3440x1440 px @ 100 Hz');
    expect(sysinfo).toContain('32 GB detectado');
    expect(sysinfo).toContain('90% · 4 lecturas');
  });
});

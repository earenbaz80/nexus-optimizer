import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { generateAsciiReport, type AuditReportData } from '../utils/reportExporter';
import { carryAudioReading, withAudioReading } from '../shared/audioReading';
import { NO_READING, measured } from '../shared/measurement';
import { buildSysInfoText } from '../shared/sysinfoReport';
import type { FullSystemReport } from '../utils/hardwareDetector';
import { RealTimeMonitor } from '../components/monitor/RealTimeMonitor';

// The app starts in English now; these cases check the Spanish texts.
localStorage.setItem('nexus_lang', 'es');
import { TRANSLATIONS } from '../i18n/translations';

/**
 * Audio is read on demand only. Until `probeAudioOutput` runs, the detector
 * leaves `audioSampleRate` and `audioOutputLatencyMs` as null, and neither the
 * ASCII report nor the monitor may print a frequency or a latency in that
 * state.
 */

type Hardware = FullSystemReport['hardware'];

const hardware: Hardware = {
  cpuCores: 16,
  cpuCoresDetected: true,
  cpuArchitecture: 'x86_64',
  cpuArchitectureDetected: true,
  cpuBenchmarkIpcScore: 4210,
  gpuVendor: 'NVIDIA Corporation',
  gpuRenderer: 'NVIDIA GeForce RTX 4070',
  webglVersion: 'WebGL 2.0',
  maxTextureSize: 16384,
  deviceMemoryGb: 8,
  heapMemoryLimitMb: 4096,
  heapMemoryUsedMb: 512,
  storageQuotaGb: 512,
  storageUsedGb: 40,
  screenWidth: 2560,
  screenHeight: 1440,
  pixelRatio: 1,
  colorDepth: 24,
  colorGamutP3: true,
  refreshRateHz: 165,
  screenDetected: true,
  colorGamutDetected: true,
  refreshRateDetected: true,
  gpuDetected: true,
  isDesktop: true,
  networkOnline: true,
  connectionType: 'ethernet',
  downlinkSpeedMbps: 940,
  rttLatencyMs: 12,
  audioSampleRate: null,
  audioOutputLatencyMs: null,
  microphonesCount: 1,
  speakersCount: 2,
  camerasCount: 1,
  gamepadsCount: 0,
  hasWebAssembly: true,
  hasWebGPU: true,
  hasWebRTC: true,
  hasBluetooth: true,
  hasUsb: true
} as Hardware;

const software: FullSystemReport['software'] = {
  osName: 'Microsoft Windows 11 Pro',
  osVersion: '10.0.22631',
  platform: 'Win32',
  browserName: 'Firefox',
  browserVersion: '129.0',
  engineName: 'Gecko',
  timezone: 'America/Argentina/Buenos_Aires',
  primaryLanguage: 'es-AR',
  languages: ['es-AR'],
  is64Bit: true,
  isDesktop: true,
  isSupportedOS: true,
  userAgent: 'Mozilla/5.0'
} as FullSystemReport['software'];

const fullReport: FullSystemReport = {
  hardware,
  software,
  isRealHardwareDetected: true,
  isSupportedDesktop: true,
  inspectionTimestamp: '2026-12-08T00:00:00.000Z'
};

const baseData: AuditReportData = {
  healthScore: 92,
  healthSampleCount: 8,
    totalPurgeFreedMb: 4096,
    totalCleanFreedMb: 0,
  totalIssuesRepaired: 3,
  lastOptimizationDate: 'Hoy',
  report: fullReport,
  hostInfo: {
    cpuDetails: { modelName: 'AMD Ryzen 9 7950X' },
    ramDetails: { totalGb: 31.8 },
    gpuDetails: { name: 'NVIDIA GeForce RTX 4070', vendor: 'NVIDIA Corporation' }
  }
};

const lineWith = (text: string, label: string): string =>
  text.split('\n').find((line) => line.includes(label)) ?? '';

const { systemMock } = vi.hoisted(() => ({
  systemMock: {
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
    processes: [],
    killProcess: () => {},
    purgeRamNow: () => {},
    isPurgingRam: false,
    boostProfile: 'balanced',
    setBoostProfile: () => {},
    refreshRealHardwareReport: () => {},
    isInspectingHardware: false,
    hostInfo: null,
    t: (key: string) => (key === 'measurementUnavailable' ? 'no disponible' : key),
    probeAudio: async () => ({ available: false as const }),
    isProbingAudio: false,
    realReport: {
      hardware: {
        cpuCores: 16,
        cpuArchitecture: 'x86_64',
        cpuBenchmarkIpcScore: 4210,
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
}));

vi.mock('../context/SystemContext', () => ({
  useSystem: () => systemMock
}));

// The monitor prints translation keys now: resolve them in Spanish, as the app does.
Object.assign(systemMock, { t: (key: string) => TRANSLATIONS.es[key] ?? key });

describe('sin lectura de audio (audioSampleRate y audioOutputLatencyMs en null)', () => {
  it('el reporte ASCII no imprime Hz ni latencia y marca "no disponible" cuando no hay lectura de audio', () => {
    const text = generateAsciiReport(baseData);
    const audioLine = lineWith(text, '* Periféricos Audio');

    expect(audioLine).not.toMatch(/Hz/);
    expect(audioLine).not.toMatch(/Latencia/);
    expect(lineWith(text, 'Audio       :')).toContain('no leído (bajo demanda)');

    const withoutDeviceReadings = generateAsciiReport({
      ...baseData,
      report: {
        ...fullReport,
        hardware: { ...hardware, speakersCount: null, microphonesCount: null } as unknown as Hardware
      }
    });

    expect(lineWith(withoutDeviceReadings, '* Periféricos Audio')).toContain('no disponible');
  });

  it('el monitor muestra "no disponible" en la tarjeta de audio', () => {
    const html = renderToStaticMarkup(<RealTimeMonitor />);

    expect(html).toContain('DSP Audio:');
    expect(html).toContain('frecuencia no disponible · Latencia: no disponible');
    expect(html).not.toContain('48000');
    expect(html).not.toContain('Hz · Latencia:');
  });

  it('el sondeo bajo demanda completa frecuencia y latencia en el reporte y en el monitor', () => {
    const reading = measured({ sampleRate: 48000, latencyMs: 5 });
    const probed = withAudioReading(fullReport, reading) as FullSystemReport;

    expect(probed.hardware.audioSampleRate).toBe(48000);
    expect(probed.hardware.audioOutputLatencyMs).toBe(5);
    expect(withAudioReading(fullReport, { available: false })).toBe(fullReport);

    const text = generateAsciiReport({ ...baseData, report: probed });
    expect(lineWith(text, '* Periféricos Audio')).toContain('Frecuencia: 48000 Hz');
    expect(lineWith(text, '* Periféricos Audio')).toContain('Latencia: 5 ms');
    expect(lineWith(text, 'Audio       :')).toContain('navegador (AudioContext)');

    const sysinfoLabels = { detected: 'detectado', indexLabel: 'ÍNDICE' };
    const sysinfoBefore = buildSysInfoText({
      hardware: fullReport.hardware,
      software: fullReport.software,
      ram: NO_READING,
      health: NO_READING,
      labels: sysinfoLabels
    });
    expect(lineWith(sysinfoBefore, 'AUDIO')).toContain('no disponible');

    const sysinfoAfter = buildSysInfoText({
      hardware: probed.hardware,
      software: probed.software,
      ram: NO_READING,
      health: NO_READING,
      labels: sysinfoLabels
    });
    expect(lineWith(sysinfoAfter, 'AUDIO')).toContain('48000 Hz · Latencia: 5 ms');

    // A later "Re-escanear PC" builds a fresh report without audio; the probed
    // value must survive instead of falling back to null.
    const freshInspection = {
      ...fullReport,
      hardware: { ...hardware, audioSampleRate: null, audioOutputLatencyMs: null }
    };
    expect(carryAudioReading(freshInspection, probed).hardware.audioOutputLatencyMs).toBe(5);

    systemMock.realReport.hardware.audioSampleRate = 48000;
    systemMock.realReport.hardware.audioOutputLatencyMs = 5;
    const html = renderToStaticMarkup(<RealTimeMonitor />);

    expect(html).toContain('48000 Hz · Latencia: 5 ms');
  });
});

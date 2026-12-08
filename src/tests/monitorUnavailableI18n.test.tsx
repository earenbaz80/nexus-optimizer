import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TRANSLATIONS } from '../i18n/translations';
import { RealTimeMonitor } from '../components/monitor/RealTimeMonitor';

/**
 * The monitor used to hardcode 'no disponible' in every card. Each surface must
 * use the same `measurementUnavailable` key, so switching language changes all
 * of them.
 */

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
    probeAudio: async () => ({ available: false as const }),
    isProbingAudio: false,
    t: (key: string) => key,
    realReport: {
      hardware: {
        cpuCores: 0,
        cpuCoresDetected: false,
        cpuArchitecture: 'x86_64',
        cpuArchitectureDetected: false,
        gpuRenderer: '',
        gpuDetected: false,
        screenDetected: false,
        colorGamutDetected: false,
        refreshRateDetected: false,
        connectionType: '',
        connectionTypeDetected: false,
        downlinkSpeedDetected: false,
        rttDetected: false,
        audioSampleRate: null,
        audioOutputLatencyMs: null,
        speakersCount: null,
        microphonesCount: null,
        camerasCount: null,
        gamepadsCount: null,
        storageQuotaGb: null,
        storageUsedGb: null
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

const useLanguage = (language: 'en' | 'ja') => {
  systemMock.t = (key: string) => TRANSLATIONS[language][key] ?? TRANSLATIONS.es[key] ?? key;
};

describe('textos sin lectura del monitor', () => {
  it('en inglés usa la clave compartida y no deja español', () => {
    useLanguage('en');

    const html = renderToStaticMarkup(<RealTimeMonitor />);

    expect(html).toContain('not available');
    expect(html).toContain('frecuencia not available · Latencia: not available');
    expect(html).not.toContain('no disponible');
  });

  it('en japonés usa la clave compartida y no deja español', () => {
    useLanguage('ja');

    const html = renderToStaticMarkup(<RealTimeMonitor />);

    expect(html).toContain('利用不可');
    expect(html).toContain('frecuencia 利用不可 · Latencia: 利用不可');
    expect(html).not.toContain('no disponible');
  });
});

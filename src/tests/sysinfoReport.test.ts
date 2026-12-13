import { describe, it, expect } from 'vitest';
import { buildSysInfoText } from '../shared/sysinfoReport';
import { NO_READING, measured } from '../shared/measurement';
import type { RealHardwareInfo, RealSoftwareInfo } from '../utils/hardwareDetector';

// The app starts in English now; these cases check the Spanish texts.
localStorage.setItem('nexus_lang', 'es');

const labels = { detected: 'detectado', indexLabel: 'ÍNDICE' };

const baseHardware = {
  cpuCores: 16,
  cpuCoresDetected: true,
  cpuArchitecture: 'x86_64',
  cpuArchitectureDetected: true,
  cpuBenchmarkIpcScore: 4210,
  gpuDetected: true,
  gpuRenderer: 'NVIDIA GeForce RTX 4070',
  webglVersion: 'WebGL 2.0',
  screenDetected: true,
  screenWidth: 2560,
  screenHeight: 1440,
  refreshRateDetected: true,
  refreshRateHz: 165,
  audioSampleRate: 48000,
  audioOutputLatencyMs: 5
} as unknown as RealHardwareInfo;

const baseSoftware = {
  osName: 'Microsoft Windows 11 Pro',
  osVersion: '10.0.22631',
  is64Bit: true
} as unknown as RealSoftwareInfo;

const lineWith = (text: string, label: string): string =>
  text.split('\n').find((line) => line.startsWith(label)) ?? '';

describe('buildSysInfoText', () => {
  it('prints "no disponible" instead of invented OS, CPU, GPU or monitor values', () => {
    const text = buildSysInfoText({
      hardware: null,
      software: null,
      ram: NO_READING,
      health: NO_READING,
      labels
    });

    for (const invented of [
      'Windows',
      '4 Cores',
      'Generic WebGL',
      '1920x1080',
      '60Hz',
      '60 Hz',
      '32-Bit',
      'WebGL 1.0',
      'Generic Graphics Adapter'
    ]) {
      expect(text).not.toContain(invented);
    }

    expect(text.match(/no disponible/g)).toHaveLength(7);
  });

  it('does not print a core count or architecture that were not read', () => {
    const text = buildSysInfoText({
      hardware: { ...baseHardware, cpuCores: 0, cpuCoresDetected: false, cpuArchitectureDetected: false },
      software: baseSoftware,
      ram: NO_READING,
      health: NO_READING,
      labels
    });

    expect(lineWith(text, 'PROCESADOR')).toContain('no disponible');
    expect(text).not.toContain('Cores');
  });

  it('does not print a GPU name when WebGL only returned its placeholder', () => {
    const text = buildSysInfoText({
      hardware: {
        ...baseHardware,
        gpuDetected: false,
        gpuRenderer: 'Standard WebGL Rasterizer',
        gpuVendor: 'Generic Graphics Adapter'
      } as unknown as RealHardwareInfo,
      software: baseSoftware,
      ram: NO_READING,
      health: NO_READING,
      labels
    });

    expect(lineWith(text, 'TARJETA GPU')).toContain('no disponible');
    expect(text).not.toContain('Standard WebGL Rasterizer');
    expect(text).not.toContain('Generic Graphics Adapter');
  });

  it('prints the readings it was given', () => {
    const text = buildSysInfoText({
      hardware: baseHardware,
      software: baseSoftware,
      ram: measured({ gb: 31.8, source: 'host' }),
      health: measured({ score: 92, sampleCount: 8 }),
      labels
    });

    expect(lineWith(text, 'SO')).toContain('Microsoft Windows 11 Pro 10.0.22631 (64-Bit)');
    expect(lineWith(text, 'PROCESADOR')).toContain('16 Cores (x86_64)');
    expect(lineWith(text, 'TARJETA GPU')).toContain('NVIDIA GeForce RTX 4070');
    expect(lineWith(text, 'MONITOR')).toContain('2560x1440 px @ 165 Hz');
    expect(lineWith(text, 'MEMORIA RAM')).toContain('31.8 GB detectado');
    expect(lineWith(text, 'ÍNDICE')).toContain('92% · 8 lecturas');
    expect(lineWith(text, 'AUDIO')).toContain('48000 Hz · Latencia: 5 ms');
    expect(text).not.toContain('FLOPS');
  });

  it('omits the refresh rate when it was not measured', () => {
    const text = buildSysInfoText({
      hardware: { ...baseHardware, refreshRateDetected: false, refreshRateHz: 0 },
      software: null,
      ram: NO_READING,
      health: NO_READING,
      labels
    });

    expect(lineWith(text, 'MONITOR')).toContain('2560x1440 px');
    expect(lineWith(text, 'MONITOR')).not.toContain('Hz');
  });

  it('labels the browser RAM hint instead of presenting it as a host reading', () => {
    const text = buildSysInfoText({
      hardware: baseHardware,
      software: null,
      ram: measured({ gb: 8, source: 'browser' }),
      health: NO_READING,
      labels
    });

    expect(lineWith(text, 'MEMORIA RAM')).toContain('8 GB (navegador)');
    expect(lineWith(text, 'MEMORIA RAM')).not.toContain('detectado');
  });
});

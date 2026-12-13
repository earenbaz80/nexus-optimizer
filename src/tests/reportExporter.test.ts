import { describe, it, expect } from 'vitest';

// The app starts in English now; these cases check the Spanish texts.
localStorage.setItem('nexus_lang', 'es');
import { generateAsciiReport, generateBenchmarkReport, type AuditReportData } from '../utils/reportExporter';
import type { FullSystemReport } from '../utils/hardwareDetector';

/**
 * The exported report is the file a user attaches to a bug report. It used to
 * state "Desktop PC", "Chrome", "16 GB", "1920x1080" and a "WHQL Telemetry /
 * VERIFICADO" signature nobody measured. These tests pin the replacement: every
 * line is a real reading, or it says "no disponible".
 */

const hardware: FullSystemReport['hardware'] = {
  cpuCores: 16,
  cpuArchitecture: 'x86_64',
  cpuCoresDetected: true,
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
  connectionTypeDetected: true,
  downlinkSpeedMbps: 940,
  downlinkSpeedDetected: true,
  rttLatencyMs: 12,
  rttDetected: true,
  audioSampleRate: 48000,
  audioOutputLatencyMs: 5,
  microphonesCount: 1,
  speakersCount: 2,
  camerasCount: 1,
  gamepadsCount: 0,
  hasWebAssembly: true,
  hasWebGPU: true,
  hasWebRTC: true,
  hasBluetooth: true,
  hasUsb: true
};

const software: FullSystemReport['software'] = {
  osName: 'Microsoft Windows 11 Pro',
  osVersion: '10.0.22631',
  platform: 'Win32',
  browserName: 'Firefox',
  browserVersion: '129.0',
  engineName: 'Gecko',
  timezone: 'America/Argentina/Buenos_Aires',
  primaryLanguage: 'es-AR',
  languages: ['es-AR', 'en-US'],
  is64Bit: true,
  isDesktop: true,
  isSupportedOS: true,
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:129.0) Gecko/20100101 Firefox/129.0'
};

const fullReport: FullSystemReport = {
  hardware,
  software,
  isRealHardwareDetected: true,
  isSupportedDesktop: true,
  inspectionTimestamp: '2026-12-07T20:00:00.000Z'
};

const baseData: AuditReportData = {
  healthScore: 92,
  healthSampleCount: 8,
  totalPurgeFreedMb: 1024,
  totalCleanFreedMb: 3072,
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

describe('generateAsciiReport', () => {
  it('says "no disponible" for every field it could not read', () => {
    const text = generateAsciiReport({ ...baseData, report: null, hostInfo: undefined });

    for (const label of [
      '* Procesador (CPU)',
      '* Procesadores lógicos',
      '* Arquitectura',
      '* Índice de cálculo',
      '* Procesador Gráfico',
      '* Proveedor GPU',
      '* Soporte WebGL',
      '* Memoria RAM Física',
      '* Heap JS Usado',
      '* Pantalla y Hz',
      '* Gama de Color',
      '* Tipo de Conexión',
      '* Periféricos Audio',
      '* Sistema Operativo',
      '* Navegador Web',
      '* Motor de Render',
      '* Zona Horaria',
      '* Idioma Principal',
      '* Cadena UserAgent'
    ]) {
      expect(lineWith(text, label)).toContain('no disponible');
    }
  });

  it('does not invent hardware, OS or a certification when nothing was read', () => {
    const text = generateAsciiReport({ ...baseData, report: null, hostInfo: undefined });

    for (const invented of [
      'Desktop PC',
      'WHQL',
      'VERIFICADO',
      '16 GB',
      '1920x1080',
      'Chrome',
      'Blink',
      'Eándar',
      'sRGB',
      'LTE/WiFi',
      'Windows',
      'es-ES',
      'UTC',
      'Generic Graphics Adapter',
      'Standard WebGL Rasterizer',
      'N/A'
    ]) {
      expect(text).not.toContain(invented);
    }

    expect(text).toContain('PROCEDENCIA DE LOS DATOS');
    expect(lineWith(text, 'Lecturas del host')).toContain('no disponibles');
    expect(lineWith(text, 'Lecturas del navegador')).toContain('no disponibles');
  });

  it('prints the readings it was given', () => {
    const text = generateAsciiReport(baseData);

    expect(lineWith(text, 'Índice de registro y arranque')).toContain('92%');
    expect(lineWith(text, '* Procesador (CPU)')).toContain('AMD Ryzen 9 7950X');
    expect(lineWith(text, '* Procesadores lógicos')).toContain('16 núcleos');
    expect(lineWith(text, '* Arquitectura')).toContain('x86_64');
    expect(lineWith(text, '* Índice de cálculo')).toContain('4210 pts');
    expect(text).not.toContain('FLOPS');
    expect(lineWith(text, '* Procesador Gráfico')).toContain('NVIDIA GeForce RTX 4070');
    expect(lineWith(text, '* Memoria RAM Física')).toContain('31.8 GB');
    expect(lineWith(text, '* Heap JS Usado')).toContain('512 MB / 4096 MB');
    expect(lineWith(text, '* Pantalla y Hz')).toContain('2560x1440 px @ 165 Hz');
    expect(lineWith(text, '* Gama de Color')).toContain('P3 Wide / HDR');
    expect(lineWith(text, '* Tipo de Conexión')).toContain('ethernet (940 Mbps, 12 ms RTT)');
    expect(lineWith(text, '* Periféricos Audio')).toContain('2 salidas');
    expect(lineWith(text, '* Sistema Operativo')).toContain('Microsoft Windows 11 Pro 10.0.22631');
    expect(lineWith(text, '* Navegador Web')).toContain('Firefox v129.0');
    expect(lineWith(text, '* Motor de Render')).toContain('Gecko');
    expect(lineWith(text, '* Zona Horaria')).toContain('America/Argentina/Buenos_Aires');
    expect(lineWith(text, 'Lecturas del host')).toContain('disponibles');
  });

  it('does not present the detector placeholders as a GPU', () => {
    const placeholders = {
      ...fullReport,
      hardware: {
        ...hardware,
        gpuRenderer: 'Standard WebGL Rasterizer',
        gpuVendor: 'Generic Graphics Adapter'
      }
    };

    const text = generateAsciiReport({ ...baseData, report: placeholders, hostInfo: {} });

    expect(lineWith(text, '* Procesador Gráfico')).toContain('no disponible');
    expect(lineWith(text, '* Proveedor GPU')).toContain('no disponible');
    expect(text).not.toContain('Standard WebGL Rasterizer');
    expect(text).not.toContain('Generic Graphics Adapter');
  });

  it('does not print a health score when the host configuration was never read', () => {
    const text = generateAsciiReport({ ...baseData, healthScore: 85, report: fullReport, hostInfo: undefined });

    expect(lineWith(text, 'Índice de registro y arranque')).toContain('no disponible');
    expect(text).not.toContain('85%');
  });

  it('does not print a 100% health score computed from empty host lists', () => {
    const text = generateAsciiReport({
      ...baseData,
      healthScore: 100,
      healthSampleCount: 0,
      report: fullReport,
      hostInfo: { cpuDetails: { modelName: 'AMD Ryzen 9 7950X' } }
    });

    expect(lineWith(text, 'Índice de registro y arranque')).toContain('no disponible');
    expect(text).not.toContain('100%');
    expect(text).not.toContain('ÓPTIMO');
  });

  it('prints the coverage the health score was computed from', () => {
    const text = generateAsciiReport(baseData);

    expect(lineWith(text, 'Índice de registro y arranque')).toContain('92% · 8 lecturas');
  });

  it('does not claim coverage when the host had no readings', () => {
    const text = generateAsciiReport({ ...baseData, healthSampleCount: 0 });

    expect(lineWith(text, 'Índice de registro y arranque')).toContain('no disponible');
    expect(text).not.toContain('lecturas');
  });

  it('does not claim sRGB when the gamut was never queried', () => {
    const noGamut = {
      ...fullReport,
      hardware: { ...hardware, colorGamutDetected: false, colorGamutP3: false }
    };
    const text = generateAsciiReport({ ...baseData, report: noGamut, hostInfo: {} });

    expect(lineWith(text, '* Gama de Color')).toContain('no disponible');
    expect(text).not.toContain('sRGB');
  });

  it('does not print a resolution or refresh rate it did not read', () => {
    const noScreen = {
      ...fullReport,
      hardware: {
        ...hardware,
        screenDetected: false,
        screenWidth: 0,
        screenHeight: 0,
        refreshRateDetected: false,
        refreshRateHz: 0
      }
    };
    const text = generateAsciiReport({ ...baseData, report: noScreen, hostInfo: {} });

    expect(lineWith(text, '* Pantalla y Hz')).toContain('no disponible');
    expect(text).not.toContain('2560x1440');
    expect(text).not.toContain('165 Hz');
  });

  it('states which surface produced each reading', () => {
    const text = generateAsciiReport(baseData);

    expect(text).toContain('FUENTES DE LECTURA');
    expect(lineWith(text, 'CPU         :')).toContain('host (Win32_Processor)');
    expect(lineWith(text, 'Memoria RAM :')).toContain('host');
    expect(lineWith(text, 'GPU         :')).toContain('host (Win32_VideoController)');
    expect(lineWith(text, 'Pantalla    :')).toContain('navegador (screen)');
    expect(lineWith(text, 'Salud       :')).toContain('host · 8 lecturas');
  });

  it('does not name a source when nothing was read', () => {
    const text = generateAsciiReport({ ...baseData, report: null, hostInfo: undefined });

    expect(lineWith(text, 'CPU         :')).toContain('no disponible');
    expect(lineWith(text, 'Memoria RAM :')).toContain('no disponible');
    expect(lineWith(text, 'Salud       :')).toContain('no disponible');
  });

  it('does not print the detector fallbacks for cores and architecture', () => {
    const fallback = {
      ...fullReport,
      hardware: {
        ...hardware,
        cpuCores: 4,
        cpuCoresDetected: false,
        cpuArchitecture: 'x86_64',
        cpuArchitectureDetected: false
      }
    };

    const text = generateAsciiReport({ ...baseData, report: fallback, hostInfo: {} });
    const hardwareArchLine = text.split('\n').filter((line) => line.includes('* Arquitectura'))[0];

    expect(lineWith(text, '* Procesadores lógicos')).toContain('no disponible');
    expect(hardwareArchLine).toContain('no disponible');
    expect(text).not.toContain('x86_64');
  });

  it('does not fall back to a RAM or resolution value it did not read', () => {
    const text = generateAsciiReport({ ...baseData, report: null, hostInfo: {} });

    expect(lineWith(text, '* Memoria RAM Física')).toContain('no disponible');
    expect(text).not.toContain('16 GB');
    expect(text).not.toContain('8 GB');
  });
});

describe('generateBenchmarkReport', () => {
  it('does not fill a missing report with invented hardware', () => {
    const text = generateBenchmarkReport({
      totalScore: 5000,
      tierLabel: 'EQUILIBRADO',
      gpuFps: 60,
      gpuScore: 500,
      cpuIpcScore: 1200,
      ramSpeedMb: 8000,
      report: null
    });

    expect(lineWith(text, '* Procesadores lógicos')).toContain('no disponible');
    expect(lineWith(text, '* Arquitectura CPU')).toContain('no disponible');
    expect(lineWith(text, '* GPU Modelo / Shaders')).toContain('no disponible');
    expect(lineWith(text, '* Versión WebGL')).toContain('no disponible');
    expect(lineWith(text, '* Pantalla Resol. y Hz')).toContain('no disponible');

    for (const invented of ['8 GB', 'x86_64', 'Genérica', 'WebGL 2.0', 'N/A', '768', 'Detectando']) {
      expect(text).not.toContain(invented);
    }
  });
});

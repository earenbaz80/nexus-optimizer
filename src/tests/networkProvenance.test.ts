import { describe, it, expect } from 'vitest';
import { generateAsciiReport, type AuditReportData } from '../utils/reportExporter';
import { inspectRealHardware, type FullSystemReport, type RealHardwareInfo } from '../utils/hardwareDetector';

// The app starts in English now; these cases check the Spanish texts.
localStorage.setItem('nexus_lang', 'es');

/**
 * Without the Network Information API the detector used to report
 * "Ethernet / LAN", 50 Mbps and 20 ms. Those are defaults, not readings: the
 * fields stay empty and `connectionTypeDetected` / `downlinkSpeedDetected` /
 * `rttDetected` say whether there is a measurement.
 */

const networkHardware = (overrides: Partial<RealHardwareInfo>): RealHardwareInfo =>
  ({
    connectionType: '',
    connectionTypeDetected: false,
    downlinkSpeedMbps: 0,
    downlinkSpeedDetected: false,
    rttLatencyMs: 0,
    rttDetected: false,
    ...overrides
  }) as unknown as RealHardwareInfo;

const reportWith = (hardware: RealHardwareInfo): string =>
  generateAsciiReport({
    healthScore: 90,
    healthSampleCount: 0,
    totalPurgeFreedMb: 0,
    totalCleanFreedMb: 0,
    totalIssuesRepaired: 0,
    lastOptimizationDate: 'Hoy',
    report: {
      hardware,
      software: null,
      isRealHardwareDetected: true,
      isSupportedDesktop: true,
      inspectionTimestamp: '2026-12-08T00:00:00.000Z'
    } as unknown as FullSystemReport,
    hostInfo: undefined
  } as AuditReportData);

const lineWith = (text: string, label: string): string =>
  text.split('\n').find((line) => line.startsWith(label)) ?? '';

describe('red sin lectura', () => {
  it('el detector no inventa conexión, ancho de banda ni RTT', async () => {
    const hardware = await inspectRealHardware();

    expect(hardware.connectionTypeDetected).toBe(false);
    expect(hardware.connectionType).toBe('');
    expect(hardware.downlinkSpeedDetected).toBe(false);
    expect(hardware.downlinkSpeedMbps).toBe(0);
    expect(hardware.rttDetected).toBe(false);
    expect(hardware.rttLatencyMs).toBe(0);

    expect(hardware.connectionType).not.toBe('Ethernet / LAN');
    expect(hardware.downlinkSpeedMbps).not.toBe(50);
    expect(hardware.rttLatencyMs).not.toBe(20);
  });

  it('el informe marca la red como no disponible', () => {
    const text = reportWith(networkHardware({}));
    const connection = lineWith(text, '* Tipo de Conexión');

    expect(connection).toContain('no disponible');
    expect(connection).not.toContain('Ethernet');
    expect(connection).not.toContain('Mbps');
    expect(connection).not.toContain('RTT');
  });

  it('el informe imprime la red cuando está medida', () => {
    const text = reportWith(
      networkHardware({
        connectionType: 'ETHERNET',
        connectionTypeDetected: true,
        downlinkSpeedMbps: 940,
        downlinkSpeedDetected: true,
        rttLatencyMs: 12,
        rttDetected: true
      })
    );
    const connection = lineWith(text, '* Tipo de Conexión');

    expect(connection).toContain('ETHERNET');
    expect(connection).toContain('940 Mbps');
    expect(connection).toContain('12 ms RTT');
  });
});

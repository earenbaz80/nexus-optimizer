import type { RealHardwareInfo, RealSoftwareInfo } from '../utils/hardwareDetector';
import { formatMeasurement } from './measurement';
import type { Measurement } from './measurement';
import type { RamReading } from './ramReading';
import { DEFAULT_HEALTH_COVERAGE_LABELS, formatHealthCoverage } from './healthReading';
import { unavailableText } from './measurement';
import type { HealthReading } from './healthReading';


export interface SysInfoInput {
  hardware: RealHardwareInfo | null;
  software: RealSoftwareInfo | null;
  ram: Measurement<RamReading>;
  health: Measurement<HealthReading>;
  labels: {
    detected: string;
    indexLabel: string;
    /** Missing-reading text; Spanish when the caller does not localize. */
    unavailable?: string;
    coverageOne?: string;
    coverageMany?: string;
    browserSource?: string;
  };
}

/**
 * `sysinfo` output, built from readings only.
 *
 * Every line is either what the host or the browser actually reported or
 * "no disponible"; there are no OS, core-count, GPU or resolution defaults to
 * fall back to, because a default printed here reads as a measurement.
 */
export function buildSysInfoText(input: SysInfoInput): string {
  const { hardware, software, ram, health, labels } = input;
  const unavailable = labels.unavailable ?? unavailableText();
  const browserSource = labels.browserSource ?? '(navegador)';
  const coverage = {
    one: labels.coverageOne ?? DEFAULT_HEALTH_COVERAGE_LABELS.one,
    many: labels.coverageMany ?? DEFAULT_HEALTH_COVERAGE_LABELS.many
  };

  const os = software
    ? `${software.osName} ${software.osVersion} (${software.is64Bit ? '64-Bit' : '32-Bit'})`
    : unavailable;

  const coresLine = hardware?.cpuCoresDetected
    ? `${hardware.cpuCores} Cores${hardware.cpuArchitectureDetected ? ` (${hardware.cpuArchitecture})` : ''} - IPC ${hardware.cpuBenchmarkIpcScore} FLOPS/ms`
    : unavailable;

  const gpuLine = hardware?.gpuDetected && hardware.gpuRenderer
    ? `${hardware.gpuRenderer}${hardware.webglVersion ? ` (${hardware.webglVersion})` : ''}`
    : unavailable;

  const ramLine = formatMeasurement(
    ram,
    (reading) => `${reading.gb} GB ${reading.source === 'browser' ? browserSource : labels.detected}`,
    unavailable
  );

  const monitorLine = hardware?.screenDetected
    ? `${hardware.screenWidth}x${hardware.screenHeight} px${hardware.refreshRateDetected ? ` @ ${hardware.refreshRateHz} Hz` : ''}`
    : unavailable;

  const healthLine = formatMeasurement(
    health,
    (reading) => `${reading.score}% · ${formatHealthCoverage(reading.sampleCount, coverage)}`,
    unavailable
  );

  // Audio is only present after the on-demand probe writes it into the report.
  const audioParts = [
    typeof hardware?.audioSampleRate === 'number' ? `${hardware.audioSampleRate} Hz` : null,
    typeof hardware?.audioOutputLatencyMs === 'number' ? `Latencia: ${hardware.audioOutputLatencyMs} ms` : null
  ].filter((part): part is string => Boolean(part));
  const audioLine = audioParts.length > 0 ? audioParts.join(' · ') : unavailable;

  return [
    `SO           : ${os}`,
    `PROCESADOR   : ${coresLine}`,
    `TARJETA GPU  : ${gpuLine}`,
    `MEMORIA RAM  : ${ramLine}`,
    `MONITOR      : ${monitorLine}`,
    `AUDIO        : ${audioLine}`,
    `${labels.indexLabel.padEnd(13)}: ${healthLine}`
  ].join('\n');
}

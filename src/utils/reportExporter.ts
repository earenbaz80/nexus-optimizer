/**
 * Nexus Optimizer System Audit & Hardware Report Exporter
 *
 * Everything printed here comes from a reading: the host report (IPC/API) or
 * the browser probes. The report used to fill the gaps with invented values
 * ("Desktop PC", "16 GB", "1920x1080", "Chrome", "Blink", "sRGB", "4G LTE/WiFi")
 * and closed with a fake "WHQL Telemetry / VERIFICADO" signature. A field that
 * was not read now says "no disponible".
 */

import { FullSystemReport } from './hardwareDetector';
import { formatHealthCoverage, readHealthScore } from '../shared/healthReading';
import { UNAVAILABLE_TEXT, isAvailable } from '../shared/measurement';
import { readTotalRam } from '../shared/ramReading';

export interface AuditReportData {
  healthScore: number;
  /**
   * How many host readings (registry + startup items) the score was computed
   * from. With zero readings the score is 100 by default, not a measurement.
   */
  healthSampleCount?: number;
  totalSpaceFreedMb: number;
  totalIssuesRepaired: number;
  lastOptimizationDate: string;
  report: FullSystemReport | null;
  hostInfo?: any;
}

/** Texts the report prints for missing readings and coverage. */
export interface ReportText {
  unavailable: string;
  coverageOne: string;
  coverageMany: string;
  browserSource: string;
}

export const SPANISH_REPORT_TEXT: ReportText = {
  unavailable: UNAVAILABLE_TEXT,
  coverageOne: '1 lectura',
  coverageMany: '{count} lecturas',
  browserSource: '(navegador)'
};

/** Strings the detector uses when it could not read the real value. */
const DETECTOR_PLACEHOLDERS = new Set(['Generic Graphics Adapter', 'Standard WebGL Rasterizer']);

function readText(value: unknown, text: ReportText): string {
  if (typeof value !== 'string') return text.unavailable;
  const trimmed = value.trim();
  if (!trimmed || DETECTOR_PLACEHOLDERS.has(trimmed)) return text.unavailable;
  return trimmed;
}

function joinParts(parts: Array<string | null | undefined>, text: ReportText, separator = ' '): string {
  const present = parts.map((part) => (part ?? '').trim()).filter(Boolean);
  return present.length > 0 ? present.join(separator) : text.unavailable;
}

function readCount(value: unknown, singular: string, plural: string): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return `${value} ${value === 1 ? singular : plural}`;
}

function readNumber(value: unknown, unit: string, text: ReportText): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${value} ${unit}` : text.unavailable;
}

/**
 * Only a measured score is printed: `readHealthScore` owns the provenance rule
 * (host answered, finite score, at least one reading).
 */
function readHealth(data: AuditReportData, text: ReportText): string {
  const health = readHealthScore({
    hostInfo: data.hostInfo,
    healthScore: data.healthScore,
    healthSampleCount: data.healthSampleCount
  });
  if (!isAvailable(health)) return text.unavailable;
  const { score, sampleCount } = health.value;
  const coverage = formatHealthCoverage(sampleCount, {
    one: text.coverageOne,
    many: text.coverageMany
  });
  return `${score}% [${score > 80 ? 'ÓPTIMO' : 'REQUIERE ATENCIÓN'}] · ${coverage}`;
}

function readRam(data: AuditReportData, text: ReportText): string {
  // Host only: navigator.deviceMemory is not physical RAM, and the report
  // already prints that browser hint, labelled, in its own section.
  const ram = readTotalRam({ hostInfo: data.hostInfo });
  return isAvailable(ram) ? `${ram.value.gb} GB` : text.unavailable;
}

function readScreen(hw: FullSystemReport['hardware'] | undefined, text: ReportText): string {
  if (!hw || hw.screenDetected !== true) return text.unavailable;
  if (hw.screenWidth <= 0 || hw.screenHeight <= 0) return text.unavailable;

  return joinParts(
    [
      `${hw.screenWidth}x${hw.screenHeight} px`,
      hw.refreshRateDetected === true && hw.refreshRateHz > 0 ? `@ ${hw.refreshRateHz} Hz` : null,
      typeof hw.pixelRatio === 'number' && hw.pixelRatio > 0 ? `(DPI: ${hw.pixelRatio}x)` : null
    ],
    text
  );
}

function readConnection(hw: FullSystemReport['hardware'] | undefined, text: ReportText): string {
  const type =
    hw?.connectionTypeDetected === true && typeof hw.connectionType === 'string' ? hw.connectionType.trim() : '';
  const named = type && type.toLowerCase() !== 'unknown' ? type : '';
  const downlink =
    hw?.downlinkSpeedDetected === true && typeof hw.downlinkSpeedMbps === 'number'
      ? `${hw.downlinkSpeedMbps} Mbps`
      : null;
  const rtt =
    hw?.rttDetected === true && typeof hw.rttLatencyMs === 'number' ? `${hw.rttLatencyMs} ms RTT` : null;
  const rates = [downlink, rtt].filter(Boolean).join(', ');
  const numbers = rates ? `(${rates})` : '';

  return named || numbers ? [named, numbers].filter(Boolean).join(' ') : text.unavailable;
}

/**
 * Which surface produced each reading. A browser-only value is labelled so the
 * reader knows it was not measured on the host.
 */
function readSources(data: AuditReportData, text: ReportText): string {
  const host = data.hostInfo;
  const hw = data.report?.hardware;
  const ram = readTotalRam({ hostInfo: host });
  const health = readHealthScore({
    hostInfo: host,
    healthScore: data.healthScore,
    healthSampleCount: data.healthSampleCount
  });

  const cpu = host?.cpuDetails?.modelName || host?.cpuModel
    ? 'host (Win32_Processor)'
    : hw?.cpuCoresDetected === true ? 'navegador (hardwareConcurrency)' : text.unavailable;

  const ramSource = !isAvailable(ram)
    ? text.unavailable
    : ram.value.source === 'host' ? 'host (Win32_PhysicalMemory)' : `${text.browserSource} (deviceMemory)`;

  const gpu = host?.gpuDetails?.name
    ? 'host (Win32_VideoController)'
    : hw?.gpuDetected === true ? 'navegador (WebGL)' : text.unavailable;

  const healthSource = isAvailable(health)
    ? `host · ${formatHealthCoverage(health.value.sampleCount, { one: text.coverageOne, many: text.coverageMany })}`
    : text.unavailable;

  return [
    `CPU         : ${cpu}`,
    `Memoria RAM : ${ramSource}`,
    `GPU         : ${gpu}`,
    `Pantalla    : ${hw?.screenDetected === true ? 'navegador (screen)' : text.unavailable}`,
    `Gama color  : ${hw?.colorGamutDetected === true ? 'navegador (matchMedia)' : text.unavailable}`,
    `Audio       : ${hw?.audioSampleRate != null ? 'navegador (AudioContext)' : 'no leído (bajo demanda)'}`,
    `Salud       : ${healthSource}`
  ].join('\n');
}

export function generateAsciiReport(
  data: AuditReportData,
  reportText: Partial<ReportText> = {}
): string {
  const text: ReportText = { ...SPANISH_REPORT_TEXT, ...reportText };
  const dateStr = new Date().toLocaleString('es-ES');
  const hw = data.report?.hardware;
  const sw = data.report?.software;
  const host = data.hostInfo;

  const cpu = readText(host?.cpuDetails?.modelName || host?.cpuModel, text);
  const cpuCores = hw && hw.cpuCoresDetected === true ? readNumber(hw.cpuCores, 'núcleos', text) : text.unavailable;
  const cpuArch = hw && hw.cpuArchitectureDetected === true ? readText(hw.cpuArchitecture, text) : text.unavailable;
  const cpuIpc = readNumber(hw?.cpuBenchmarkIpcScore, 'FLOPS/ms', text);
  const gpu = readText(host?.gpuDetails?.name || hw?.gpuRenderer, text);
  const gpuVendor = readText(host?.gpuDetails?.vendor || hw?.gpuVendor, text);
  const webgl = hw
    ? joinParts(
        [
          readText(hw.webglVersion, text) === text.unavailable ? null : hw.webglVersion,
          typeof hw.maxTextureSize === 'number' ? `(Textura Máx: ${hw.maxTextureSize}px)` : null
        ],
        text
      )
    : text.unavailable;
  const ram = readRam(data, text);
  const heap =
    typeof hw?.heapMemoryUsedMb === 'number' && typeof hw?.heapMemoryLimitMb === 'number'
      ? `${hw.heapMemoryUsedMb} MB / ${hw.heapMemoryLimitMb} MB`
      : text.unavailable;
  const screen = readScreen(hw, text);
  // Without matchMedia there is no gamut reading: "sRGB (sin P3)" would be a guess.
  const gamut = hw && hw.colorGamutDetected === true
    ? (hw.colorGamutP3 ? 'P3 Wide / HDR' : 'sRGB (sin P3)')
    : text.unavailable;
  const connection = readConnection(hw, text);
  const deviceCounts = hw
    ? joinParts(
        [
          readCount(hw.speakersCount, 'salida', 'salidas'),
          readCount(hw.microphonesCount, 'entrada', 'entradas')
        ],
        text,
        ','
      )
    : text.unavailable;
  const audio = hw
    ? joinParts(
        [
          deviceCounts,
          typeof hw.audioSampleRate === 'number' ? `Frecuencia: ${hw.audioSampleRate} Hz` : null,
          typeof hw.audioOutputLatencyMs === 'number' ? `Latencia: ${hw.audioOutputLatencyMs} ms` : null
        ],
        text,
        ', '
      )
    : text.unavailable;

  const osName = readText(sw?.osName, text);
  const osVersion = readText(sw?.osVersion, text);
  const os = sw
    ? joinParts([osName === text.unavailable ? null : osName, osVersion === text.unavailable ? null : osVersion], text)
    : text.unavailable;
  const bits = sw ? (sw.is64Bit ? '64-Bit (x64)' : '32-Bit (x86)') : text.unavailable;
  const browserName = readText(sw?.browserName, text);
  const browserVersion = readText(sw?.browserVersion, text);
  const browser = sw
    ? joinParts(
        [
          browserName === text.unavailable ? null : browserName,
          browserVersion === text.unavailable ? null : `v${browserVersion}`
        ],
        text
      )
    : text.unavailable;

  return `
===============================================================================
               NEXUS OPTIMIZER SYSTEM CARE & HARDWARE AUDIT REPORT
===============================================================================
Fecha de Generación : ${dateStr}
Estado de Salud     : ${readHealth(data, text)}
Espacio Recuperado  : ${(data.totalSpaceFreedMb / 1024).toFixed(2)} GB
Claves Corregidas   : ${data.totalIssuesRepaired}
Último Chequeo      : ${data.lastOptimizationDate}

-------------------------------------------------------------------------------
[1] ESPECIFICACIONES DE HARDWARE (LECTURAS REALES)
-------------------------------------------------------------------------------
* Procesador (CPU)   : ${cpu}
* Núcleos CPU        : ${cpuCores}
* Arquitectura       : ${cpuArch}
* Rendimiento IPC    : ${cpuIpc}
* Procesador Gráfico : ${gpu}
* Proveedor GPU      : ${gpuVendor}
* Soporte WebGL      : ${webgl}
* Memoria RAM Física : ${ram}
* Heap JS Usado      : ${heap}
* Pantalla y Hz      : ${screen}
* Gama de Color      : ${gamut}
* Tipo de Conexión   : ${connection}
* Periféricos Audio  : ${audio}

-------------------------------------------------------------------------------
[2] ENTORNO DE SOFTWARE Y SISTEMA OPERATIVO
-------------------------------------------------------------------------------
* Sistema Operativo  : ${os}
* Arquitectura       : ${bits}
* Navegador Web      : ${browser}
* Motor de Render    : ${readText(sw?.engineName, text)}
* Zona Horaria       : ${readText(sw?.timezone, text)}
* Idioma Principal   : ${readText(sw?.primaryLanguage, text)}
* Cadena UserAgent   : ${readText(sw?.userAgent, text)}

-------------------------------------------------------------------------------
[3] FUENTES DE LECTURA
-------------------------------------------------------------------------------
${readSources(data, text)}

-------------------------------------------------------------------------------
[4] PROCEDENCIA DE LOS DATOS
-------------------------------------------------------------------------------
Lecturas del host      : ${host ? 'disponibles' : 'no disponibles'}
Lecturas del navegador : ${data.report ? 'disponibles' : 'no disponibles'}
Este informe no certifica ni valida el sistema: los campos sin lectura se muestran como "${text.unavailable}".
===============================================================================
`;
}

export function downloadAsciiReport(data: AuditReportData, reportText: Partial<ReportText> = {}) {
  const content = generateAsciiReport(data, reportText);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Nexus_System_Audit_${Date.now()}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface BenchmarkReportData {
  totalScore: number;
  tierLabel: string;
  gpuFps: number;
  gpuScore: number;
  cpuIpcScore: number;
  ramSpeedMb: number;
  report: FullSystemReport | null;
}

export function generateBenchmarkReport(params: BenchmarkReportData): string {
  const dateStr = new Date().toLocaleString('es-ES');
  const hw = params.report?.hardware;

  const content = `
===============================================================================
               NEXUS OPTIMIZER BENCHMARK & HARDWARE PERFORMANCE AUDIT
===============================================================================
Fecha de Generación : ${dateStr}
NexusScore Global      : ${params.totalScore} PTS
Categoría / Tier       : ${params.tierLabel}

-------------------------------------------------------------------------------
[1] RESULTADOS DE RENDIMIENTO SINTÉTICO EN TIEMPO REAL
-------------------------------------------------------------------------------
* Gráficos WebGL 3D   : ${params.gpuFps} FPS (${params.gpuScore} puntos de render)
* Procesador MultiCore : ${params.cpuIpcScore} FLOPS/ms (Cálculo coma flotante)
* Velocidad Memoria RAM: ${params.ramSpeedMb} MB/s (copia en memoria: lectura + escritura)

-------------------------------------------------------------------------------
[2] CONFIGURACIÓN DE HARDWARE DETECTADA
-------------------------------------------------------------------------------
* CPU Núcleos Físicos : ${hw && hw.cpuCoresDetected === true && typeof hw.cpuCores === 'number' ? hw.cpuCores : UNAVAILABLE_TEXT}
* Arquitectura CPU     : ${hw && hw.cpuArchitectureDetected === true ? readText(hw.cpuArchitecture, SPANISH_REPORT_TEXT) : UNAVAILABLE_TEXT}
* GPU Modelo / Shaders : ${readText(hw?.gpuRenderer, SPANISH_REPORT_TEXT)}
* Versión WebGL        : ${readText(hw?.webglVersion, SPANISH_REPORT_TEXT)}
* RAM informada por el navegador : ${readNumber(hw?.deviceMemoryGb, 'GB', SPANISH_REPORT_TEXT)}
* Pantalla Resol. y Hz : ${readScreen(hw, SPANISH_REPORT_TEXT)}

-------------------------------------------------------------------------------
[3] CONCLUSIÓN Y RECOMENDACIÓN TÉCNICA
-------------------------------------------------------------------------------
${params.totalScore > 8000
    ? 'El hardware se encuentra en estado excepcional para tareas pesadas de renderizado y videojuegos.'
    : 'Se recomienda purgar memoria en espera y optimizar servicios de inicio para maximizar la fluidez.'}
===============================================================================
`;

  return content;
}

export function downloadBenchmarkReport(params: BenchmarkReportData) {
  const content = generateBenchmarkReport(params);

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Nexus_Benchmark_Report_${Date.now()}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

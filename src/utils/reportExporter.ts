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
import { formatFreedAmount, isAvailable } from '../shared/measurement';
import { readTotalRam } from '../shared/ramReading';
import { translateStored } from '../i18n/translations';

export interface AuditReportData {
  healthScore: number;
  /**
   * How many host readings (registry + startup items) the score was computed
   * from. With zero readings the score is 100 by default, not a measurement.
   */
  healthSampleCount?: number;
  totalPurgeFreedMb: number;
  totalCleanFreedMb: number;
  totalIssuesRepaired: number;
  lastOptimizationDate: string;
  report: FullSystemReport | null;
  hostInfo?: any;
}

/** Texts the report prints; the caller passes them in the active language. */
export interface ReportText {
  titleAudit: string;
  titleBenchmark: string;
  unavailable: string;
  coverageOne: string;
  coverageMany: string;
  browserSource: string;
  dateLocale: string;
  labelDate: string;
  labelHealth: string;
  labelPurgeFreed: string;
  labelCleanFreed: string;
  labelFixed: string;
  labelLastCheck: string;
  sectionHardware: string;
  hwCpu: string;
  hwCores: string;
  hwArch: string;
  hwIpc: string;
  hwGpu: string;
  hwGpuVendor: string;
  hwWebgl: string;
  hwRam: string;
  hwHeap: string;
  hwScreen: string;
  hwGamut: string;
  hwConnection: string;
  hwAudio: string;
  sectionSoftware: string;
  swOs: string;
  swBrowser: string;
  swEngine: string;
  swTimezone: string;
  swLanguage: string;
  swUserAgent: string;
  sectionSources: string;
  sectionProvenance: string;
  provHost: string;
  provBrowser: string;
  available: string;
  notAvailable: string;
  disclaimer: string;
  healthOptimal: string;
  healthAttention: string;
  unitCoreOne: string;
  unitCoreMany: string;
  unitSpeakerOne: string;
  unitSpeakerMany: string;
  unitMicOne: string;
  unitMicMany: string;
  gamutP3: string;
  gamutSrgb: string;
  bits64: string;
  bits32: string;
  maxTexture: string;
  audioFreq: string;
  audioLatency: string;
  srcCpu: string;
  srcRam: string;
  srcGpu: string;
  srcScreen: string;
  srcGamut: string;
  srcAudio: string;
  srcHealth: string;
  srcBrowserConcurrency: string;
  srcBrowserWebgl: string;
  srcBrowserScreen: string;
  srcBrowserMatchMedia: string;
  srcBrowserAudio: string;
  srcNotRead: string;
  srcHostCoverage: string;
  bmScore: string;
  bmTier: string;
  bmPerfSection: string;
  bmGpu: string;
  bmCpu: string;
  bmRamSpeed: string;
  bmPoints: string;
  bmFloat: string;
  bmMemCopy: string;
  bmHwSection: string;
  bmCores: string;
  bmArch: string;
  bmGpuModel: string;
  bmWebgl: string;
  bmRamBrowser: string;
  bmScreen: string;
  bmConclusion: string;
  bmGreat: string;
  bmAdvice: string;
}

/** Resolves the report texts for a translator from the system context. */
export function reportTexts(t: (key: string) => string): ReportText {
  return {
    titleAudit: t('rptTitleAudit'),
    titleBenchmark: t('rptTitleBenchmark'),
    unavailable: t('measurementUnavailable'),
    coverageOne: t('rptCoverageOne'),
    coverageMany: t('healthCoverageMany'),
    browserSource: t('rptBrowserSource'),
    dateLocale: t('rptDateLocale'),
    labelDate: t('rptLabelDate'),
    labelHealth: t('rptLabelHealth'),
    labelPurgeFreed: t('rptLabelPurgeFreed'),
    labelCleanFreed: t('rptLabelCleanFreed'),
    labelFixed: t('rptLabelFixed'),
    labelLastCheck: t('rptLabelLastCheck'),
    sectionHardware: t('rptSectionHardware'),
    hwCpu: t('rptHwCpu'),
    hwCores: t('rptHwCores'),
    hwArch: t('rptHwArch'),
    hwIpc: t('rptHwIpc'),
    hwGpu: t('rptHwGpu'),
    hwGpuVendor: t('rptHwGpuVendor'),
    hwWebgl: t('rptHwWebgl'),
    hwRam: t('rptHwRam'),
    hwHeap: t('rptHwHeap'),
    hwScreen: t('rptHwScreen'),
    hwGamut: t('rptHwGamut'),
    hwConnection: t('rptHwConnection'),
    hwAudio: t('rptHwAudio'),
    sectionSoftware: t('rptSectionSoftware'),
    swOs: t('rptSwOs'),
    swBrowser: t('rptSwBrowser'),
    swEngine: t('rptSwEngine'),
    swTimezone: t('rptSwTimezone'),
    swLanguage: t('rptSwLanguage'),
    swUserAgent: t('rptSwUserAgent'),
    sectionSources: t('rptSectionSources'),
    sectionProvenance: t('rptSectionProvenance'),
    provHost: t('rptProvHost'),
    provBrowser: t('rptProvBrowser'),
    available: t('rptAvailable'),
    notAvailable: t('rptNotAvailable'),
    disclaimer: t('rptDisclaimer'),
    healthOptimal: t('rptHealthOptimal'),
    healthAttention: t('rptHealthAttention'),
    unitCoreOne: t('rptUnitCoreOne'),
    unitCoreMany: t('rptUnitCoreMany'),
    unitSpeakerOne: t('rptUnitSpeakerOne'),
    unitSpeakerMany: t('rptUnitSpeakerMany'),
    unitMicOne: t('rptUnitMicOne'),
    unitMicMany: t('rptUnitMicMany'),
    gamutP3: t('rptGamutP3'),
    gamutSrgb: t('rptGamutSrgb'),
    bits64: t('rptBits64'),
    bits32: t('rptBits32'),
    maxTexture: t('rptMaxTexture'),
    audioFreq: t('rptAudioFreq'),
    audioLatency: t('rptAudioLatency'),
    srcCpu: t('rptSrcCpu'),
    srcRam: t('rptSrcRam'),
    srcGpu: t('rptSrcGpu'),
    srcScreen: t('rptSrcScreen'),
    srcGamut: t('rptSrcGamut'),
    srcAudio: t('rptSrcAudio'),
    srcHealth: t('rptSrcHealth'),
    srcBrowserConcurrency: t('rptSrcBrowserConcurrency'),
    srcBrowserWebgl: t('rptSrcBrowserWebgl'),
    srcBrowserScreen: t('rptSrcBrowserScreen'),
    srcBrowserMatchMedia: t('rptSrcBrowserMatchMedia'),
    srcBrowserAudio: t('rptSrcBrowserAudio'),
    srcNotRead: t('rptSrcNotRead'),
    srcHostCoverage: t('rptSrcHostCoverage'),
    bmScore: t('rptBmScore'),
    bmTier: t('rptBmTier'),
    bmPerfSection: t('rptBmPerfSection'),
    bmGpu: t('rptBmGpu'),
    bmCpu: t('rptBmCpu'),
    bmRamSpeed: t('rptBmRamSpeed'),
    bmPoints: t('rptBmPoints'),
    bmFloat: t('rptBmFloat'),
    bmMemCopy: t('rptBmMemCopy'),
    bmHwSection: t('rptBmHwSection'),
    bmCores: t('rptBmCores'),
    bmArch: t('rptBmArch'),
    bmGpuModel: t('rptBmGpuModel'),
    bmWebgl: t('rptBmWebgl'),
    bmRamBrowser: t('rptBmRamBrowser'),
    bmScreen: t('rptBmScreen'),
    bmConclusion: t('rptBmConclusion'),
    bmGreat: t('rptBmGreat'),
    bmAdvice: t('rptBmAdvice')
  };
}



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

/** `label` left-padded to `width`, then the value. */
function field(label: string, value: string, width: number): string {
  return `${label.padEnd(width)}: ${value}`;
}

const RULE = '='.repeat(79);

/** Centers a title in the 79-column rule; a longer title is left as is. */
function centered(title: string): string {
  if (title.length >= RULE.length) return title;
  return `${' '.repeat(Math.floor((RULE.length - title.length) / 2))}${title}`;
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
  return `${score}% [${score > 80 ? text.healthOptimal : text.healthAttention}] · ${coverage}`;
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
    : hw?.cpuCoresDetected === true ? text.srcBrowserConcurrency : text.unavailable;

  const ramSource = !isAvailable(ram)
    ? text.unavailable
    : ram.value.source === 'host' ? 'host (Win32_PhysicalMemory)' : `${text.browserSource} (deviceMemory)`;

  const gpu = host?.gpuDetails?.name
    ? 'host (Win32_VideoController)'
    : hw?.gpuDetected === true ? text.srcBrowserWebgl : text.unavailable;

  const healthSource = isAvailable(health)
    ? text.srcHostCoverage.replace(
        '{coverage}',
        formatHealthCoverage(health.value.sampleCount, { one: text.coverageOne, many: text.coverageMany })
      )
    : text.unavailable;

  return [
    field(text.srcCpu, cpu, 12),
    field(text.srcRam, ramSource, 12),
    field(text.srcGpu, gpu, 12),
    field(text.srcScreen, hw?.screenDetected === true ? text.srcBrowserScreen : text.unavailable, 12),
    field(text.srcGamut, hw?.colorGamutDetected === true ? text.srcBrowserMatchMedia : text.unavailable, 12),
    field(text.srcAudio, hw?.audioSampleRate != null ? text.srcBrowserAudio : text.srcNotRead, 12),
    field(text.srcHealth, healthSource, 12)
  ].join('\n');
}

export function generateAsciiReport(
  data: AuditReportData,
  text: ReportText = reportTexts(translateStored)
): string {
  const dateStr = new Date().toLocaleString(text.dateLocale);
  const hw = data.report?.hardware;
  const sw = data.report?.software;
  const host = data.hostInfo;

  const cpu = readText(host?.cpuDetails?.modelName || host?.cpuModel, text);
  const cpuCores = hw && hw.cpuCoresDetected === true
    ? readNumber(hw.cpuCores, hw.cpuCores === 1 ? text.unitCoreOne : text.unitCoreMany, text)
    : text.unavailable;
  const cpuArch = hw && hw.cpuArchitectureDetected === true ? readText(hw.cpuArchitecture, text) : text.unavailable;
  const cpuIpc = readNumber(hw?.cpuBenchmarkIpcScore, 'FLOPS/ms', text);
  const gpu = readText(host?.gpuDetails?.name || hw?.gpuRenderer, text);
  const gpuVendor = readText(host?.gpuDetails?.vendor || hw?.gpuVendor, text);
  const webgl = hw
    ? joinParts(
        [
          readText(hw.webglVersion, text) === text.unavailable ? null : hw.webglVersion,
          typeof hw.maxTextureSize === 'number'
            ? text.maxTexture.replace('{px}', String(hw.maxTextureSize))
            : null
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
    ? (hw.colorGamutP3 ? text.gamutP3 : text.gamutSrgb)
    : text.unavailable;
  const connection = readConnection(hw, text);
  const deviceCounts = hw
    ? joinParts(
        [
          readCount(hw.speakersCount, text.unitSpeakerOne, text.unitSpeakerMany),
          readCount(hw.microphonesCount, text.unitMicOne, text.unitMicMany)
        ],
        text,
        ','
      )
    : text.unavailable;
  const audio = hw
    ? joinParts(
        [
          deviceCounts,
          typeof hw.audioSampleRate === 'number'
            ? text.audioFreq.replace('{hz}', String(hw.audioSampleRate))
            : null,
          typeof hw.audioOutputLatencyMs === 'number'
            ? text.audioLatency.replace('{ms}', String(hw.audioOutputLatencyMs))
            : null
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
  const bits = sw ? (sw.is64Bit ? text.bits64 : text.bits32) : text.unavailable;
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

  const row = (label: string, value: string) => `* ${field(label, value, 19)}`;
  const reading = (label: string, value: string) => field(label, value, 20);
  const prov = (label: string, value: string) => field(label, value, 23);

  return `${RULE}
${centered(text.titleAudit)}
${RULE}
${reading(text.labelDate, dateStr)}
${reading(text.labelHealth, readHealth(data, text))}
${reading(text.labelPurgeFreed, formatFreedAmount(data.totalPurgeFreedMb))}
${reading(text.labelCleanFreed, formatFreedAmount(data.totalCleanFreedMb))}
${reading(text.labelFixed, String(data.totalIssuesRepaired))}
${reading(text.labelLastCheck, data.lastOptimizationDate)}

-------------------------------------------------------------------------------
${text.sectionHardware}
-------------------------------------------------------------------------------
${row(text.hwCpu, cpu)}
${row(text.hwCores, cpuCores)}
${row(text.hwArch, cpuArch)}
${row(text.hwIpc, cpuIpc)}
${row(text.hwGpu, gpu)}
${row(text.hwGpuVendor, gpuVendor)}
${row(text.hwWebgl, webgl)}
${row(text.hwRam, ram)}
${row(text.hwHeap, heap)}
${row(text.hwScreen, screen)}
${row(text.hwGamut, gamut)}
${row(text.hwConnection, connection)}
${row(text.hwAudio, audio)}

-------------------------------------------------------------------------------
${text.sectionSoftware}
-------------------------------------------------------------------------------
${row(text.swOs, os)}
${row(text.hwArch, bits)}
${row(text.swBrowser, browser)}
${row(text.swEngine, readText(sw?.engineName, text))}
${row(text.swTimezone, readText(sw?.timezone, text))}
${row(text.swLanguage, readText(sw?.primaryLanguage, text))}
${row(text.swUserAgent, readText(sw?.userAgent, text))}

-------------------------------------------------------------------------------
${text.sectionSources}
-------------------------------------------------------------------------------
${readSources(data, text)}

-------------------------------------------------------------------------------
${text.sectionProvenance}
-------------------------------------------------------------------------------
${prov(text.provHost, host ? text.available : text.notAvailable)}
${prov(text.provBrowser, data.report ? text.available : text.notAvailable)}
${text.disclaimer.replace('{value}', text.unavailable)}
${RULE}
`;
}

export function downloadAsciiReport(data: AuditReportData, text: ReportText = reportTexts(translateStored)) {
  const content = generateAsciiReport(data, text);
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

export function generateBenchmarkReport(
  params: BenchmarkReportData,
  text: ReportText = reportTexts(translateStored)
): string {
  const dateStr = new Date().toLocaleString(text.dateLocale);
  const hw = params.report?.hardware;
  const reading = (label: string, value: string) => field(label, value, 24);
  const row = (label: string, value: string) => `* ${field(label, value, 19)}`;

  const content = `${RULE}
${centered(text.titleBenchmark)}
${RULE}
${reading(text.labelDate, dateStr)}
${reading(text.bmScore, `${params.totalScore} PTS`)}
${reading(text.bmTier, params.tierLabel)}

-------------------------------------------------------------------------------
${text.bmPerfSection}
-------------------------------------------------------------------------------
${row(text.bmGpu, `${params.gpuFps} FPS ${text.bmPoints.replace('{points}', String(params.gpuScore))}`)}
${row(text.bmCpu, `${params.cpuIpcScore} FLOPS/ms ${text.bmFloat}`)}
${row(text.bmRamSpeed, `${params.ramSpeedMb} MB/s ${text.bmMemCopy}`)}

-------------------------------------------------------------------------------
${text.bmHwSection}
-------------------------------------------------------------------------------
${row(text.bmCores, hw && hw.cpuCoresDetected === true && typeof hw.cpuCores === 'number' ? String(hw.cpuCores) : text.unavailable)}
${row(text.bmArch, hw && hw.cpuArchitectureDetected === true ? readText(hw.cpuArchitecture, text) : text.unavailable)}
${row(text.bmGpuModel, readText(hw?.gpuRenderer, text))}
${row(text.bmWebgl, readText(hw?.webglVersion, text))}
${row(text.bmRamBrowser, readNumber(hw?.deviceMemoryGb, 'GB', text))}
${row(text.bmScreen, readScreen(hw, text))}

-------------------------------------------------------------------------------
${text.bmConclusion}
-------------------------------------------------------------------------------
${params.totalScore > 8000 ? text.bmGreat : text.bmAdvice}
${RULE}
`;

  return content;
}

export function downloadBenchmarkReport(params: BenchmarkReportData, text: ReportText = reportTexts(translateStored)) {
  const content = generateBenchmarkReport(params, text);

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

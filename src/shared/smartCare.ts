/**
 * What the quick scan and the one-click optimization report.
 *
 * The dashboard used to animate a 70 ms "scan" and then call it a real
 * diagnostic, and the optimization reported a RAM drop it had calculated by
 * subtracting the freed megabytes from the RAM reading, plus one "repaired
 * issue" for every category that was selected. Neither number came from the
 * machine.
 *
 * These rules live here, out of React, so they can be tested: a probe that
 * failed is reported as failed, a category is only marked clean when the
 * cleanup really returned, and the RAM after the run is only what the host
 * said when it was read again.
 */
import type { ScanCategory } from '../types/system';
import { unavailableText } from './measurement';
import type { HostMessage } from './hostMessages';
import { translateStored } from '../i18n/translations';

const MB = 1024 * 1024;

/** The fields of the client storage audit this module reads. */
export interface StorageReading {
  cacheEntriesCount?: number;
  cacheStorageBytes?: number;
  localStorageKeysCount?: number;
  localStorageBytes?: number;
  sessionStorageKeysCount?: number;
  sessionStorageBytes?: number;
  resourceEntriesCount?: number;
}

/** The fields of the host report this module reads. */
export interface HostReading {
  distro?: string;
  arch?: string;
  usedMemMb?: number;
  memPercentage?: number;
}

/** The fields of the hardware report this module reads. */
export interface ReportReading {
  hardware?: {
    gpuRenderer?: string;
    cpuArchitecture?: string;
    downlinkSpeedMbps?: number;
    downlinkSpeedDetected?: boolean;
    connectionType?: string;
    connectionTypeDetected?: boolean;
  };
  software?: { osName?: string };
}

export interface ScanReadings {
  /** null when the storage audit could not run; it is not "nothing found". */
  audit: StorageReading | null;
  /** null when the host did not answer. */
  host: HostReading | null;
  /** null when the latency probe failed; it is not "0 ms". */
  pingMs: number | null;
  report?: ReportReading | null;
  /** Label for a value the host did not report; the UI passes its translation. */
  unavailable?: string;
}

export interface ScanSummary {
  success: boolean;
  /** Probes that returned a real value. */
  measured: string[];
  /** Probes that did not, with the reason. */
  failed: string[];
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function round1(value: number): number {
  return Number(value.toFixed(1));
}

/** Replaces `{name}` markers in a text. */
function fill(text: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce((acc, [key, value]) => acc.replace(`{${key}}`, String(value)), text);
}

/** Texts of the scan categories; the caller passes them in the active language. */
export interface ScanTexts {
  junkName: string;
  junkDesc: string;
  junkCache: string;
  junkLocal: string;
  junkResource: string;
  junkSession: string;
  junkUnreadable: string;
  kernelName: string;
  kernelDesc: string;
  kernelHost: string;
  hostDown: string;
  gpu: string;
  notDetected: string;
  arch: string;
  networkName: string;
  networkDesc: string;
  networkUnreadable: string;
  rtt: string;
  link: string;
  connection: string;
}

/** Resolves the scan category texts for a translator from the system context. */
export function scanCategoryTexts(t: (key: string) => string): ScanTexts {
  return {
    junkName: t('smartJunkName'),
    junkDesc: t('smartJunkDesc'),
    junkCache: t('smartJunkCache'),
    junkLocal: t('smartJunkLocal'),
    junkResource: t('smartJunkResource'),
    junkSession: t('smartJunkSession'),
    junkUnreadable: t('smartJunkUnreadable'),
    kernelName: t('smartKernelName'),
    kernelDesc: t('smartKernelDesc'),
    kernelHost: t('smartKernelHost'),
    hostDown: t('smartHostDown'),
    gpu: t('smartGpu'),
    notDetected: t('smartNotDetected'),
    arch: t('smartArch'),
    networkName: t('smartNetName'),
    networkDesc: t('smartNetDesc'),
    networkUnreadable: t('smartNetUnreadable'),
    rtt: t('smartRtt'),
    link: t('smartLink'),
    connection: t('smartConnection')
  };
}

/** Texts of the scan and optimization summaries; the caller passes them translated. */
export interface SummaryTexts {
  measureStorage: string;
  measureHost: string;
  measurePing: string;
  failStorage: string;
  failHost: string;
  failPing: string;
  purgeApplied: string;
  purgeNoMb: string;
  purgeNoResult: string;
  cleanApplied: string;
  eventLogApplied?: string;
  cleanUnconfirmed: string;
}

/** Resolves the summary texts for a translator from the system context. */
export function summaryTexts(t: (key: string) => string): SummaryTexts {
  return {
    measureStorage: t('smartMeasureStorage'),
    measureHost: t('smartMeasureHost'),
    measurePing: t('smartMeasurePing'),
    failStorage: t('smartFailStorage'),
    failHost: t('smartFailHost'),
    failPing: t('smartFailPing'),
    purgeApplied: t('smartPurgeApplied'),
    purgeNoMb: t('smartPurgeNoMb'),
    purgeNoResult: t('smartPurgeNoResult'),
    cleanApplied: t('smartCleanApplied'),
    eventLogApplied: t('smartEventLogApplied'),
    cleanUnconfirmed: t('smartCleanUnconfirmed')
  };
}

/**
 * Builds the scan categories from the measurements themselves. A missing
 * measurement yields zero, never a placeholder count/size, and the details say
 * that it could not be read.
 */
export function buildScanCategories(readings: ScanReadings, texts: ScanTexts): ScanCategory[] {
  const { audit, host, report } = readings;
  if (!audit && !host && !report) return [];

  const pingMs = finiteOrNull(readings.pingMs);

  const cacheBytes = audit
    ? (audit.cacheStorageBytes || 0) + (audit.localStorageBytes || 0) + (audit.sessionStorageBytes || 0)
    : 0;
  const cacheMb = round1(cacheBytes / MB);
  const cacheCount = audit
    ? (audit.cacheEntriesCount || 0) + (audit.resourceEntriesCount || 0) + (audit.localStorageKeysCount || 0)
    : 0;

  return [
    {
      id: 'junk_files',
      name: texts.junkName,
      description: texts.junkDesc,
      count: cacheCount,
      measured: audit !== null,
      sizeMb: cacheMb,
      status: 'idle',
      selected: true,
      severity: cacheMb > 50 ? 'high' : cacheMb > 0 ? 'medium' : 'low',
      details: audit
        ? [
            fill(texts.junkCache, {
              count: audit.cacheEntriesCount || 0,
              mb: round1((audit.cacheStorageBytes || 0) / MB)
            }),
            fill(texts.junkLocal, { count: audit.localStorageKeysCount || 0 }),
            fill(texts.junkResource, { count: audit.resourceEntriesCount || 0 }),
            fill(texts.junkSession, { count: audit.sessionStorageKeysCount || 0 })
          ]
        : [texts.junkUnreadable]
    },
    {
      id: 'registry_issues',
      name: texts.kernelName,
      description: texts.kernelDesc,
      // No se sondea ningún "problema" del kernel: informar 2 de fábrica era inventarlo.
      count: 0,
      measured: false,
      sizeMb: 0,
      status: 'idle',
      selected: true,
      severity: 'low',
      details: [
        fill(texts.kernelHost, { value: host?.distro || report?.software?.osName || texts.hostDown }),
        fill(texts.gpu, { value: report?.hardware?.gpuRenderer || texts.notDetected }),
        fill(texts.arch, { value: host?.arch || report?.hardware?.cpuArchitecture || texts.notDetected })
      ]
    },
    {
      id: 'network_optim',
      name: texts.networkName,
      description: texts.networkDesc,
      // Solo es un hallazgo si se midió la latencia y supera el umbral.
      count: pingMs !== null && pingMs > 100 ? 1 : 0,
      measured: pingMs !== null,
      sizeMb: 0,
      status: 'idle',
      selected: true,
      severity: pingMs !== null && pingMs > 100 ? 'high' : 'low',
      details:
        pingMs === null
          ? [texts.networkUnreadable]
          : [
              fill(texts.rtt, { ms: pingMs }),
              fill(texts.link, {
                value: report?.hardware?.downlinkSpeedDetected
                  ? `${report.hardware.downlinkSpeedMbps} Mbps`
                  : readings.unavailable ?? unavailableText()
              }),
              fill(texts.connection, {
                value: report?.hardware?.connectionTypeDetected
                  ? report.hardware.connectionType ?? ''
                  : readings.unavailable ?? unavailableText()
              })
            ]
    }
  ];
}

/** Says which probes really answered; one failure makes the scan incomplete. */
export function summarizeScan(readings: ScanReadings, texts: SummaryTexts): ScanSummary {
  const measured: string[] = [];
  const failed: string[] = [];

  if (readings.audit) measured.push(texts.measureStorage);
  else failed.push(texts.failStorage);

  if (readings.host) measured.push(texts.measureHost);
  else failed.push(texts.failHost);

  if (finiteOrNull(readings.pingMs) !== null) measured.push(texts.measurePing);
  else failed.push(texts.failPing);

  return { success: failed.length === 0, measured, failed };
}

export interface PurgeResultLike {
  success?: unknown;
  freedMb?: unknown;
  /** i18n key explaining a failed purge, e.g. when the heap is not measurable. */
  reason?: unknown;
  /** Our detail lines keep their key; the host's stay as text. */
  details?: HostMessage[];
}

export interface CleanPartLike {
  target?: string;
  success?: boolean;
  freedMb?: unknown;
  /** Failure reason when this step did not complete. */
  message?: string;
}

export interface CleanResultLike {
  success?: boolean;
  freedMb?: unknown;
  details?: string[];
  /** One entry per step, so a failed step does not hide what another freed. */
  parts?: CleanPartLike[];
}

export interface OptimizationCategoryLike {
  id: string;
  selected: boolean;
}

/**
 * Clean targets for the one-click optimization. The event log only exists on
 * Windows: asking for it on Linux makes the run report a failed step.
 */
export function optimizationCleanTargets(platform: 'windows' | 'linux' | null | undefined): string[] {
  const targets = ['user-temp', 'system-temp', 'thumbnail-cache'];
  if (platform === 'windows') targets.push('event-log');
  return targets;
}

export interface OptimizationSummary {
  success: boolean;
  /** Bytes the app buffers released; null when the purge did not measure. */
  purgeFreedMb: number | null;
  /** Bytes the temp cleanup deleted; null when it did not confirm. */
  cleanFreedMb: number | null;
  /** Steps that actually completed, with their measured result. */
  applied: string[];
  failed: string[];
  /** Detail lines, ready to render in the active language. */
  details: HostMessage[];
  /** Categories the cleanup really covered; being selected does not count. */
  cleanedCategoryIds: string[];
  /** RAM read again after the run, or null when the host did not answer. */
  afterRamUsedGb: number | null;
  afterRamPct: number | null;
}

/**
 * Builds the optimization outcome from the action results.
 *
 * `issuesRepaired` used to be the number of selected categories and the RAM
 * after the run was `before - freedMb/1024`, both invented. Here the count is
 * the number of actions that completed, and the RAM is only the host re-read.
 */
export function summarizeOptimization(params: {
  purge: PurgeResultLike | null;
  clean: CleanResultLike | null;
  categories: OptimizationCategoryLike[];
  afterHost: HostReading | null;
  texts: SummaryTexts;
}): OptimizationSummary {
  const { purge, clean, categories, afterHost, texts } = params;
  const applied: string[] = [];
  const failed: string[] = [];
  const details: HostMessage[] = [];
  let purgeFreedMb: number | null = null;
  let cleanFreedMb: number | null = null;

  const purgeFreed = finiteOrNull(purge?.freedMb);
  if (purge?.success === false) {
    const reasonKey = typeof purge.reason === 'string' && purge.reason ? purge.reason : null;
    failed.push(reasonKey ? translateStored(reasonKey) : texts.purgeNoMb);
    if (purge?.details?.length) details.push(...purge.details);
  } else if (purgeFreed !== null) {
    applied.push(fill(texts.purgeApplied, { mb: round1(purgeFreed) }));
    purgeFreedMb = round1(purgeFreed);
    if (purge?.details?.length) details.push(...purge.details);
  } else {
    failed.push(purge ? texts.purgeNoMb : texts.purgeNoResult);
  }

  let tempCleanRan = false;
  const cleanParts = Array.isArray(clean?.parts) ? clean.parts : [];
  if (cleanParts.length > 0) {
    for (const part of cleanParts) {
      if (part.success === true) {
        const partFreed = finiteOrNull(part.freedMb) ?? 0;
        const template =
          part.target === 'event-log' ? texts.eventLogApplied ?? texts.cleanApplied : texts.cleanApplied;
        applied.push(fill(template, { mb: round1(partFreed) }));
        cleanFreedMb = round1((cleanFreedMb ?? 0) + round1(partFreed));
        if (part.target !== 'event-log') tempCleanRan = true;
      } else {
        failed.push(part.message || texts.cleanUnconfirmed);
      }
    }
    if (clean?.details?.length) details.push(...clean.details.map((text) => ({ text })));
  } else if (clean?.success === true) {
    const cleanFreed = finiteOrNull(clean.freedMb) ?? 0;
    applied.push(fill(texts.cleanApplied, { mb: round1(cleanFreed) }));
    cleanFreedMb = round1(cleanFreed);
    tempCleanRan = true;
    if (clean.details?.length) details.push(...clean.details.map((text) => ({ text })));
  } else {
    failed.push(clean?.details?.find((line) => Boolean(line)) || texts.cleanUnconfirmed);
    if (clean?.details?.length) details.push(...clean.details.map((text) => ({ text })));
  }

  const afterMemMb = finiteOrNull(afterHost?.usedMemMb);
  const afterRamUsedGb = afterMemMb === null ? null : Number((afterMemMb / 1024).toFixed(2));
  const afterRamPct = finiteOrNull(afterHost?.memPercentage);

  // Only the junk category has a cleanup that can complete; being selected is not enough.
  const cleanedCategoryIds =
    tempCleanRan && categories.some((category) => category.selected && category.id === 'junk_files')
      ? ['junk_files']
      : [];

  return {
    success: failed.length === 0 && applied.length > 0,
    purgeFreedMb,
    cleanFreedMb,
    applied,
    failed,
    details,
    cleanedCategoryIds,
    afterRamUsedGb,
    afterRamPct
  };
}

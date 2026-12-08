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
import { UNAVAILABLE_TEXT } from './measurement';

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

/**
 * Builds the scan categories from the measurements themselves. A missing
 * measurement yields zero, never a placeholder count/size, and the details say
 * that it could not be read.
 */
export function buildScanCategories(readings: ScanReadings): ScanCategory[] {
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
      name: 'Búferes de Memoria y Almacenamiento Web',
      description: 'Caché persistente (CacheStorage), búferes de renderizado y registros temporales reales.',
      count: cacheCount,
      sizeMb: cacheMb,
      status: 'idle',
      selected: true,
      severity: cacheMb > 50 ? 'high' : cacheMb > 0 ? 'medium' : 'low',
      details: audit
        ? [
            `Archivos en CacheStorage: ${audit.cacheEntriesCount || 0} elementos (${round1((audit.cacheStorageBytes || 0) / MB)} MB)`,
            `Claves en LocalStorage: ${audit.localStorageKeysCount || 0} registros`,
            `Recursos en búfer de red: ${audit.resourceEntriesCount || 0} solicitudes`,
            `Variables de sesión: ${audit.sessionStorageKeysCount || 0} entradas`
          ]
        : ['No se pudo leer el almacenamiento web: no se reporta basura recuperable.']
    },
    {
      id: 'registry_issues',
      name: 'Parámetros del Sistema y Configuración del Kernel',
      description: 'Alineación de memoria virtual, descriptores de archivos del host y aceleración gráfica por hardware.',
      // No se sondea ningún "problema" del kernel: informar 2 de fábrica era inventarlo.
      count: 0,
      sizeMb: 0,
      status: 'idle',
      selected: true,
      severity: 'low',
      details: [
        `Kernel / SO Host: ${host?.distro || report?.software?.osName || 'Host sin respuesta'}`,
        `Aceleración por GPU: ${report?.hardware?.gpuRenderer || 'No detectada'}`,
        `Arquitectura: ${host?.arch || report?.hardware?.cpuArchitecture || 'No detectada'}`
      ]
    },
    {
      id: 'network_optim',
      name: 'Latencia de Red y Conectividad TCP/IP',
      description: 'Inspección de latencia de paquetes RTT hacia la pila de red del sistema host.',
      // Solo es un hallazgo si se midió la latencia y supera el umbral.
      count: pingMs !== null && pingMs > 100 ? 1 : 0,
      sizeMb: 0,
      status: 'idle',
      selected: true,
      severity: pingMs !== null && pingMs > 100 ? 'high' : 'low',
      details:
        pingMs === null
          ? ['No se pudo medir la latencia de red: sin dato de RTT.']
          : [
              `Latencia RTT Real: ${pingMs} ms`,
              `Enlace detectado: ${report?.hardware?.downlinkSpeedDetected ? `${report.hardware.downlinkSpeedMbps} Mbps` : (readings.unavailable ?? UNAVAILABLE_TEXT)}`,
              `Conexión: ${report?.hardware?.connectionTypeDetected ? report.hardware.connectionType : (readings.unavailable ?? UNAVAILABLE_TEXT)}`
            ]
    }
  ];
}

/** Says which probes really answered; one failure makes the scan incomplete. */
export function summarizeScan(readings: ScanReadings): ScanSummary {
  const measured: string[] = [];
  const failed: string[] = [];

  if (readings.audit) measured.push('almacenamiento web');
  else failed.push('No se pudo leer el almacenamiento web.');

  if (readings.host) measured.push('estado del host');
  else failed.push('No se pudo leer el estado del host.');

  if (finiteOrNull(readings.pingMs) !== null) measured.push('latencia de red');
  else failed.push('No se pudo medir la latencia de red.');

  return { success: failed.length === 0, measured, failed };
}

export interface PurgeResultLike {
  freedMb?: unknown;
  details?: string[];
}

export interface CleanResultLike {
  success?: boolean;
  freedMb?: unknown;
  details?: string[];
}

export interface OptimizationCategoryLike {
  id: string;
  selected: boolean;
}

export interface OptimizationSummary {
  success: boolean;
  freedMb: number;
  /** Steps that actually completed, with their measured result. */
  applied: string[];
  failed: string[];
  details: string[];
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
}): OptimizationSummary {
  const { purge, clean, categories, afterHost } = params;
  const applied: string[] = [];
  const failed: string[] = [];
  const details: string[] = [];
  let freedMb = 0;

  const purgeFreed = finiteOrNull(purge?.freedMb);
  if (purgeFreed !== null) {
    applied.push(`purga de caché y búferes (${round1(purgeFreed)} MB)`);
    freedMb += purgeFreed;
    if (purge?.details?.length) details.push(...purge.details);
  } else {
    failed.push(purge ? 'La purga de búferes no reportó megabytes medidos.' : 'Sin resultado de la purga de búferes.');
  }

  if (clean?.success === true) {
    const cleanFreed = finiteOrNull(clean.freedMb) ?? 0;
    applied.push(`limpieza de temporales (${round1(cleanFreed)} MB)`);
    freedMb += cleanFreed;
    if (clean.details?.length) details.push(...clean.details);
  } else {
    failed.push(clean?.details?.find((line) => Boolean(line)) || 'El host no confirmó la limpieza de temporales.');
    if (clean?.details?.length) details.push(...clean.details);
  }

  const afterMemMb = finiteOrNull(afterHost?.usedMemMb);
  const afterRamUsedGb = afterMemMb === null ? null : Number((afterMemMb / 1024).toFixed(2));
  const afterRamPct = finiteOrNull(afterHost?.memPercentage);

  const cleanedCategoryIds =
    clean?.success === true
      ? categories.filter((category) => category.selected && category.id === 'junk_files').map((category) => category.id)
      : [];

  return {
    success: failed.length === 0 && applied.length > 0,
    freedMb: round1(freedMb),
    applied,
    failed,
    details,
    cleanedCategoryIds,
    afterRamUsedGb,
    afterRamPct
  };
}

import { describe, it, expect } from 'vitest';
import {
  buildScanCategories,
  summarizeScan,
  summarizeOptimization,
  optimizationCleanTargets
} from '../shared/smartCare';
import type { ScanTexts, SummaryTexts } from '../shared/smartCare';

/**
 * The dashboard used to report a scan that never ran and an optimization whose
 * RAM drop and repaired-issue count were computed from the megabytes deleted.
 * These tests pin the honest rules: failed probes are failures, the RAM after
 * the run is only the host re-read, and nothing is marked clean or repaired
 * unless the action reported it.
 */

const EMPTY_STORAGE = {
  cacheEntriesCount: 0,
  cacheStorageBytes: 0,
  localStorageKeysCount: 0,
  localStorageBytes: 0,
  sessionStorageKeysCount: 0,
  sessionStorageBytes: 0,
  resourceEntriesCount: 0
};

const HOST = { distro: 'Windows 11', arch: 'x64', usedMemMb: 8192, memPercentage: 52 };

/** The texts the app passes in Spanish; the module has no default of its own. */
const TEXTS: ScanTexts = {
  junkName: 'Búferes de Memoria y Almacenamiento Web',
  junkDesc: 'Caché persistente (CacheStorage), búferes de renderizado y registros temporales reales.',
  junkCache: 'Archivos en CacheStorage: {count} elementos ({mb} MB)',
  junkLocal: 'Claves en LocalStorage: {count} registros',
  junkResource: 'Recursos en búfer de red: {count} solicitudes',
  junkSession: 'Variables de sesión: {count} entradas',
  junkUnreadable: 'No se pudo leer el almacenamiento web: no se reporta basura recuperable.',
  kernelName: 'Parámetros del Sistema y Configuración del Kernel',
  kernelDesc: 'Alineación de memoria virtual, descriptores de archivos del host y aceleración gráfica por hardware.',
  kernelHost: 'Kernel / SO Host: {value}',
  hostDown: 'Host sin respuesta',
  gpu: 'Aceleración por GPU: {value}',
  notDetected: 'No detectada',
  arch: 'Arquitectura: {value}',
  networkName: 'Latencia de Red y Conectividad TCP/IP',
  networkDesc: 'Inspección de latencia de paquetes RTT hacia la pila de red del sistema host.',
  networkUnreadable: 'No se pudo medir la latencia de red: sin dato de RTT.',
  rtt: 'Latencia RTT Real: {ms} ms',
  link: 'Enlace detectado: {value}',
  connection: 'Conexión: {value}'
};

const SUMMARY_TEXTS: SummaryTexts = {
  measureStorage: 'almacenamiento web',
  measureHost: 'estado del host',
  measurePing: 'latencia de red',
  failStorage: 'No se pudo leer el almacenamiento web.',
  failHost: 'No se pudo leer el estado del host.',
  failPing: 'No se pudo medir la latencia de red.',
  purgeApplied: 'purga de caché y búferes ({mb} MB)',
  purgeNoMb: 'La purga de búferes no reportó megabytes medidos.',
  purgeNoResult: 'Sin resultado de la purga de búferes.',
  cleanApplied: 'limpieza de temporales ({mb} MB)',
  cleanUnconfirmed: 'El host no confirmó la limpieza de temporales.'
};

describe('optimizationCleanTargets', () => {
  it('en Linux no pide el registro de eventos', () => {
    expect(optimizationCleanTargets('linux')).toEqual(['user-temp', 'system-temp', 'thumbnail-cache']);
  });

  it('sin plataforma conocida no pide el registro de eventos', () => {
    expect(optimizationCleanTargets(null)).toEqual(['user-temp', 'system-temp', 'thumbnail-cache']);
  });

  it('en Windows incluye el registro de eventos', () => {
    expect(optimizationCleanTargets('windows')).toContain('event-log');
  });
});

describe('buildScanCategories', () => {
  it('uses the measured storage counts and bytes, not placeholders', () => {
    const [junk] = buildScanCategories({
      audit: {
        cacheEntriesCount: 2,
        cacheStorageBytes: 1.5 * 1024 * 1024,
        localStorageKeysCount: 2,
        localStorageBytes: 0.25 * 1024 * 1024,
        sessionStorageKeysCount: 1,
        sessionStorageBytes: 0.25 * 1024 * 1024,
        resourceEntriesCount: 1
      },
      host: HOST,
      pingMs: 40,
      report: null
    }, TEXTS);

    expect(junk.id).toBe('junk_files');
    expect(junk.count).toBe(5);
    expect(junk.sizeMb).toBe(2);
    expect(junk.details.join(' ')).toContain('CacheStorage: 2 elementos');
  });

  it('reports zero when the audit measured nothing, never a 12 MB placeholder', () => {
    const [junk] = buildScanCategories({ audit: EMPTY_STORAGE, host: HOST, pingMs: 40 }, TEXTS);
    expect(junk.count).toBe(0);
    expect(junk.sizeMb).toBe(0);
    expect(junk.severity).toBe('low');
  });

  it('does not invent a storage reading when the audit failed', () => {
    const [junk] = buildScanCategories({ audit: null, host: HOST, pingMs: 40 }, TEXTS);
    expect(junk.count).toBe(0);
    expect(junk.sizeMb).toBe(0);
    expect(junk.details.join(' ')).toMatch(/No se pudo leer/);
  });

  it('only counts a network issue when the latency was measured and is high', () => {
    const fast = buildScanCategories({ audit: null, host: HOST, pingMs: 40 }, TEXTS).find((c) => c.id === 'network_optim')!;
    expect(fast.count).toBe(0);
    expect(fast.details.join(' ')).toContain('40 ms');

    const slow = buildScanCategories({ audit: null, host: HOST, pingMs: 240 }, TEXTS).find((c) => c.id === 'network_optim')!;
    expect(slow.count).toBe(1);

    const unknown = buildScanCategories({ audit: null, host: HOST, pingMs: null }, TEXTS).find((c) => c.id === 'network_optim')!;
    expect(unknown.count).toBe(0);
    expect(unknown.details.join(' ')).toMatch(/No se pudo medir/);
  });

  it('does not fabricate kernel issues', () => {
    const kernel = buildScanCategories({ audit: EMPTY_STORAGE, host: HOST, pingMs: 40 }, TEXTS).find(
      (c) => c.id === 'registry_issues'
    )!;
    expect(kernel.count).toBe(0);
    expect(kernel.sizeMb).toBe(0);
  });

  it('returns no categories when no probe returned anything', () => {
    expect(buildScanCategories({ audit: null, host: null, pingMs: null }, TEXTS)).toEqual([]);
  });
});

describe('summarizeScan', () => {
  it('is a success only when every probe answered', () => {
    expect(summarizeScan({ audit: EMPTY_STORAGE, host: HOST, pingMs: 40 }, SUMMARY_TEXTS)).toEqual({
      success: true,
      measured: ['almacenamiento web', 'estado del host', 'latencia de red'],
      failed: []
    });
  });

  it('names the probe that failed and marks the scan incomplete', () => {
    const summary = summarizeScan({ audit: EMPTY_STORAGE, host: HOST, pingMs: null }, SUMMARY_TEXTS);

    expect(summary.success).toBe(false);
    expect(summary.measured).toEqual(['almacenamiento web', 'estado del host']);
    expect(summary.failed.join(' ')).toMatch(/latencia de red/);
  });

  it('does not treat an unreadable host as a host with no data', () => {
    const summary = summarizeScan({ audit: null, host: null, pingMs: null }, SUMMARY_TEXTS);

    expect(summary.success).toBe(false);
    expect(summary.failed).toHaveLength(3);
  });
});

const CATEGORIES = [
  { id: 'junk_files', selected: true },
  { id: 'registry_issues', selected: true },
  { id: 'network_optim', selected: true }
];

describe('summarizeOptimization', () => {
  it('reports the real RAM after the run and only the cleanup that ran', () => {
    const summary = summarizeOptimization({
      purge: { freedMb: 8.4, details: [{ text: 'Cachés purgadas: 1 contenedor.' }] },
      clean: { success: true, freedMb: 120.5, details: ['user-temp: %TEMP%'] },
      categories: CATEGORIES,
      afterHost: HOST,
      texts: SUMMARY_TEXTS
    });

    expect(summary.success).toBe(true);
    expect(summary.purgeFreedMb).toBe(8.4);
    expect(summary.cleanFreedMb).toBe(120.5);
    expect(summary.applied).toHaveLength(2);
    expect(summary.failed).toEqual([]);
    expect(summary.afterRamUsedGb).toBe(8);
    expect(summary.afterRamPct).toBe(52);
    expect(summary.cleanedCategoryIds).toEqual(['junk_files']);
  });

  it('never derives the RAM after the run from the megabytes deleted', () => {
    const summary = summarizeOptimization({
      purge: { freedMb: 50 },
      clean: { success: true, freedMb: 900 },
      categories: CATEGORIES,
      afterHost: null,
      texts: SUMMARY_TEXTS
    });

    expect(summary.afterRamUsedGb).toBeNull();
    expect(summary.afterRamPct).toBeNull();
    // 950 MB borrados no son 950 MB menos de RAM usada: no hay número inventado.
    expect(summary.cleanFreedMb).toBe(900);
  });

  it('does not count a failed cleanup as repaired or as freed space', () => {
    const summary = summarizeOptimization({
      purge: { freedMb: 4 },
      clean: { success: false, freedMb: 300, details: ['Error limpiando temporales: acceso denegado'] },
      categories: CATEGORIES,
      afterHost: HOST,
      texts: SUMMARY_TEXTS
    });

    expect(summary.success).toBe(false);
    expect(summary.purgeFreedMb).toBe(4);
    expect(summary.applied).toEqual(['purga de caché y búferes (4 MB)']);
    expect(summary.cleanedCategoryIds).toEqual([]);
    expect(summary.failed.join(' ')).toContain('acceso denegado');
  });

  it('counts one completed action, not one per selected category', () => {
    const summary = summarizeOptimization({
      purge: null,
      clean: { success: true, freedMb: 10, details: [] },
      categories: CATEGORIES,
      afterHost: HOST,
      texts: SUMMARY_TEXTS
    });

    // Tres categorías seleccionadas, pero solo una acción se ejecutó.
    expect(summary.applied).toHaveLength(1);
    expect(summary.success).toBe(false);
    expect(summary.failed.join(' ')).toMatch(/Sin resultado de la purga/);
  });

  it('does not treat a purge without a measured value as a success', () => {
    const summary = summarizeOptimization({
      purge: { details: [{ text: 'Búfer de Resource Timing vaciado.' }] },
      clean: { success: true, freedMb: 0, details: [] },
      categories: CATEGORIES,
      afterHost: HOST,
      texts: SUMMARY_TEXTS
    });

    expect(summary.success).toBe(false);
    expect(summary.purgeFreedMb).toBeNull();
    expect(summary.failed.join(' ')).toMatch(/no reportó megabytes medidos/);
  });

  it('does not count an unmeasurable purge as applied', () => {
    const summary = summarizeOptimization({
      purge: {
        success: false,
        freedMb: 0,
        reason: 'hostHeapUnmeasurable',
        details: [{ key: 'hostHeapUnmeasurable' }]
      },
      clean: { success: true, freedMb: 10, details: [] },
      categories: CATEGORIES,
      afterHost: HOST,
      texts: SUMMARY_TEXTS
    });

    expect(summary.success).toBe(false);
    expect(summary.purgeFreedMb).toBeNull();
    expect(summary.applied).toHaveLength(1);
    expect(summary.failed.join(' ')).toMatch(/heap (not measurable|not medible)|Heap JS no medible/i);
  });

  it('keeps the measured temp cleanup when the event log step fails', () => {
    const summary = summarizeOptimization({
      purge: { freedMb: 4 },
      clean: {
        success: false,
        freedMb: 120.5,
        details: ['user-temp: %TEMP%', 'Error limpiando el registro de eventos: permiso denegado'],
        parts: [
          { target: 'temp', success: true, freedMb: 120.5 },
          {
            target: 'event-log',
            success: false,
            freedMb: 0,
            message: 'Error limpiando el registro de eventos: permiso denegado'
          }
        ]
      },
      categories: CATEGORIES,
      afterHost: HOST,
      texts: SUMMARY_TEXTS
    });

    expect(summary.success).toBe(false);
    expect(summary.cleanFreedMb).toBe(120.5);
    expect(summary.applied).toHaveLength(2);
    expect(summary.cleanedCategoryIds).toEqual(['junk_files']);
    expect(summary.failed.join(' ')).toContain('permiso denegado');
  });
});

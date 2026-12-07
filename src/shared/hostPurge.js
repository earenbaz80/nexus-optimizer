/**
 * What the Electron host purge may claim.
 *
 * The handler used to measure `os.freemem()` around a `global.gc()` that never
 * exists (the packaged app is not started with `--expose-gc`), so the megabytes
 * were whatever other processes did in that instant, and it returned
 * `success: true` unconditionally.
 *
 * The purge now trims the working set of Nexus' own processes and measures that
 * same working set before and after. It is a real number, it belongs to this
 * app, and it is labelled as such: nothing here claims to free RAM for the whole
 * host.
 */

/**
 * @typedef {{ pid?: number, memory?: { workingSetSize?: number } | null }} AppMetricLike
 * @typedef {{ success: boolean, measured: boolean, scope: 'app', freedMb: number, message: string }} HostPurgeResult
 */

const KB_PER_MB = 1024;

/** @param {number} kb */
function toMb(kb) {
  return Number((kb / KB_PER_MB).toFixed(1));
}

/**
 * Sum of the app's own working sets, in KB. Metrics without a reading are
 * skipped instead of counted as zero.
 *
 * @param {AppMetricLike[]} metrics
 * @returns {number}
 */
export function sumWorkingSetKb(metrics) {
  if (!Array.isArray(metrics)) return 0;
  return metrics.reduce((total, metric) => {
    const kb = metric && metric.memory ? metric.memory.workingSetSize : undefined;
    return typeof kb === 'number' && Number.isFinite(kb) && kb > 0 ? total + kb : total;
  }, 0);
}

/**
 * Builds the result the IPC handler returns, from what really happened.
 *
 * @param {{
 *   platform: string,
 *   trim: { ok: boolean, message?: string },
 *   beforeKb: number | null,
 *   afterKb: number | null
 * }} params
 * @returns {HostPurgeResult}
 */
export function buildHostPurgeResult(params) {
  const { platform, trim, beforeKb, afterKb } = params;

  if (platform !== 'win32') {
    return {
      success: false,
      measured: false,
      scope: 'app',
      freedMb: 0,
      message: `La purga del working set no está implementada en ${platform}.`
    };
  }

  if (!trim || trim.ok !== true) {
    return {
      success: false,
      measured: false,
      scope: 'app',
      freedMb: 0,
      message: `No se pudo purgar el working set de la app: ${(trim && trim.message) || 'la llamada al sistema falló'}.`
    };
  }

  const hasBothReadings = typeof beforeKb === 'number' && Number.isFinite(beforeKb) &&
    typeof afterKb === 'number' && Number.isFinite(afterKb);

  if (!hasBothReadings) {
    return {
      success: true,
      measured: false,
      scope: 'app',
      freedMb: 0,
      message: 'La purga se ejecutó, pero no se pudo medir el working set de la app.'
    };
  }

  const freedMb = toMb(Math.max(0, beforeKb - afterKb));

  return {
    success: true,
    measured: true,
    scope: 'app',
    freedMb,
    message: freedMb > 0
      ? `Working set de la app: ${toMb(beforeKb)} MB -> ${toMb(afterKb)} MB (${freedMb} MB liberados).`
      : `Working set de la app sin cambios medibles: ${toMb(beforeKb)} MB -> ${toMb(afterKb)} MB.`
  };
}

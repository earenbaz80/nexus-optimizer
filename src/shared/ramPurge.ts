/**
 * What the RAM purge button reports.
 *
 * It used to subtract the megabytes it claimed to free from the RAM reading in
 * the UI, so the panel always showed a drop even when the host had freed
 * nothing, and a purge that never reached the host still said `success: true`
 * with 0 MB. Here the megabytes are only what each purge reported and the RAM
 * after the purge is only the host re-read; a purge that failed is a failure.
 */

/** Fields of the renderer-side purge (JS heap and web caches). */
export interface HeapPurgeLike {
  freedMb?: unknown;
  details?: string[];
}

/** Fields of the host purge (Electron IPC or the local API). */
export interface HostPurgeLike {
  success?: boolean;
  freedMb?: unknown;
  message?: string;
  /** Whether `freedMb` came from a measurement; absent means it did not. */
  measured?: unknown;
  /** What was measured: the app's own processes or the whole host. */
  scope?: unknown;
  /** The channel that actually answered: `ipc` or `http`. */
  transport?: unknown;
  /** Problems from the channel tried first, kept even when it was retried. */
  warnings?: unknown;
}

/** The RAM fields of a host reading. */
export interface RamReadingLike {
  usedMemMb?: number;
  memPercentage?: number;
}

export interface RamPurgeSummary {
  success: boolean;
  freedMb: number;
  /** Steps that reported a measured result. */
  applied: string[];
  failed: string[];
  details: string[];
  /** Which channel measured the host purge; null when it did not say. */
  hostTransport: 'ipc' | 'http' | null;
  beforeRamUsedGb: number | null;
  beforeRamPct: number | null;
  /** Only what the host said when it was read again after the purge. */
  afterRamUsedGb: number | null;
  afterRamPct: number | null;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function round1(value: number): number {
  return Number(value.toFixed(1));
}

function gbFromMb(reading: RamReadingLike | null | undefined): number | null {
  const mb = finiteOrNull(reading?.usedMemMb);
  return mb === null ? null : Number((mb / 1024).toFixed(2));
}

export function summarizeRamPurge(params: {
  purge: HeapPurgeLike | null;
  hostPurge: HostPurgeLike | null;
  beforeHost: RamReadingLike | null;
  afterHost: RamReadingLike | null;
}): RamPurgeSummary {
  const { purge, hostPurge, beforeHost, afterHost } = params;
  const applied: string[] = [];
  const failed: string[] = [];
  const details: string[] = [];
  let freedMb = 0;
  const hostTransport =
    hostPurge?.transport === 'ipc' ? 'ipc' : hostPurge?.transport === 'http' ? 'http' : null;

  const heapFreed = finiteOrNull(purge?.freedMb);
  if (heapFreed !== null) {
    // Un delta negativo no es una liberación: se informa 0, no un valor inflado.
    const measured = Math.max(0, heapFreed);
    applied.push(`purga de búferes JS (${round1(measured)} MB)`);
    freedMb += measured;
    if (purge?.details?.length) details.push(...purge.details);
  } else {
    failed.push('La purga de búferes JS no reportó megabytes medidos.');
  }

  // Solo cuenta como acción completada lo que el host midió: una purga que
  // corrió sin medir no puede reportar megabytes.
  const hostFreed = finiteOrNull(hostPurge?.freedMb);
  const hostMeasured = hostPurge?.measured === true && hostFreed !== null;
  const hostScope = hostPurge?.scope === 'app' ? 'app' : hostPurge?.scope === 'host' ? 'host' : null;

  if (hostPurge?.success === true && hostMeasured) {
    const measuredMb = Math.max(0, hostFreed ?? 0);
    applied.push(
      `${hostScope === 'app' ? 'purga de memoria de la app' : 'purga de memoria del host'} (${round1(measuredMb)} MB)`
    );
    freedMb += measuredMb;
    if (hostPurge.message) details.push(hostPurge.message);
    // El log tiene que poder decir qué transporte midió: IPC y backend miden
    // por caminos distintos y, si el IPC falló, el reintento por HTTP no puede
    // quedar registrado como si el IPC hubiera respondido.
    const warnings = Array.isArray(hostPurge.warnings)
      ? hostPurge.warnings.filter((w): w is string => typeof w === 'string' && w.length > 0)
      : [];
    if (hostTransport === 'ipc') {
      details.push('Memoria del host medida vía IPC de Electron.');
    } else if (hostTransport === 'http') {
      details.push(
        warnings.length > 0
          ? 'Memoria del host medida vía backend HTTP local (el IPC de Electron falló).'
          : 'Memoria del host medida vía backend HTTP local.'
      );
      details.push(...warnings);
    }
  } else {
    failed.push(
      hostPurge?.message ||
        (hostPurge?.success === true
          ? 'La purga de memoria no reportó una medición.'
          : 'El host no confirmó la purga de memoria.')
    );
  }

  return {
    success: failed.length === 0 && applied.length > 0,
    freedMb: round1(freedMb),
    applied,
    failed,
    details,
    hostTransport,
    beforeRamUsedGb: gbFromMb(beforeHost),
    beforeRamPct: finiteOrNull(beforeHost?.memPercentage),
    afterRamUsedGb: gbFromMb(afterHost),
    afterRamPct: finiteOrNull(afterHost?.memPercentage)
  };
}

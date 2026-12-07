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

  if (hostPurge?.success === true) {
    const hostFreed = finiteOrNull(hostPurge.freedMb) ?? 0;
    applied.push(`purga de memoria del host (${round1(hostFreed)} MB)`);
    freedMb += hostFreed;
    if (hostPurge.message) details.push(hostPurge.message);
  } else {
    failed.push(hostPurge?.message || 'El host no confirmó la purga de memoria.');
  }

  return {
    success: failed.length === 0 && applied.length > 0,
    freedMb: round1(freedMb),
    applied,
    failed,
    details,
    beforeRamUsedGb: gbFromMb(beforeHost),
    beforeRamPct: finiteOrNull(beforeHost?.memPercentage),
    afterRamUsedGb: gbFromMb(afterHost),
    afterRamPct: finiteOrNull(afterHost?.memPercentage)
  };
}

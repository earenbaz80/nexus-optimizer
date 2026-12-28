/**
 * What the RAM purge button reports.
 *
 * It used to subtract the megabytes it claimed to free from the RAM reading in
 * the UI, so the panel always showed a drop even when the host had freed
 * nothing, and a purge that never reached the host still said `success: true`
 * with 0 MB. Here the megabytes are only what the purge really measured and the
 * RAM after the purge is only the host re-read; a purge that failed is a failure.
 *
 * Only the JS buffers/caches purge is measured. The host purge answers "not
 * measured" by design, so its explanation goes to the details and never adds
 * megabytes or a failure.
 */
import { translateStored } from '../i18n/translations';
import { hostText, type HostMessage } from './hostMessages';

/** Fields of the renderer-side purge (JS heap and web caches). */
export interface HeapPurgeLike {
  success?: unknown;
  freedMb?: unknown;
  /** i18n key explaining a failed purge, e.g. when the heap is not measurable. */
  reason?: unknown;
  /** Our detail lines keep their key; the host's stay as text. */
  details?: HostMessage[];
}

/** Fields of the host purge (Electron IPC or the local API). */
export interface HostPurgeLike {
  success?: boolean;
  freedMb?: unknown;
  message?: string;
  /** Key of the explanation when the host sent one, so it follows the language. */
  messageKey?: string;
  messageParams?: Record<string, string | number>;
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
  /** Detail lines, ready to render in the active language. */
  details: HostMessage[];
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
  const details: HostMessage[] = [];
  let freedMb = 0;

  const heapFreed = finiteOrNull(purge?.freedMb);
  if (purge?.success === false) {
    const reasonKey = typeof purge.reason === 'string' && purge.reason ? purge.reason : null;
    failed.push(translateStored(reasonKey ?? 'ramPurgeNoMb'));
    if (purge?.details?.length) details.push(...purge.details);
  } else if (heapFreed !== null) {
    // Un delta negativo no es una liberación: se informa 0, no un valor inflado.
    const measured = Math.max(0, heapFreed);
    applied.push(hostText({ key: 'ramPurgeStep', params: { mb: round1(measured) } }, translateStored));
    freedMb += measured;
    if (purge?.details?.length) details.push(...purge.details);
  } else {
    failed.push(translateStored('ramPurgeNoMb'));
  }

  // El host no mide: su respuesta es una explicación, no una acción. No suma
  // megabytes ni convierte la corrida en un fallo, porque lo único que se mide
  // es la purga de búferes JS y cachés.
  if (typeof hostPurge?.messageKey === 'string' && hostPurge.messageKey) {
    details.push({ key: hostPurge.messageKey, params: hostPurge.messageParams });
  } else if (typeof hostPurge?.message === 'string' && hostPurge.message.trim()) {
    details.push({ text: hostPurge.message.trim() });
  }
  const warnings = Array.isArray(hostPurge?.warnings)
    ? hostPurge.warnings.filter((w): w is string => typeof w === 'string' && w.length > 0)
    : [];
  for (const warning of warnings) {
    if (!details.some((detail) => 'text' in detail && detail.text === warning)) details.push({ text: warning });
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

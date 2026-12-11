/**
 * The audit log entries of the two long runs: the one-click optimization and
 * the RAM purge.
 *
 * Their action and details are built from the measured outcome and the active
 * language. The entry keeps the raw outcome, so a language change can rebuild
 * the text instead of keeping the language that was active when the run ended.
 * The host messages inside the details come from the host and are not
 * translated; the texts this app writes are.
 */
import { actionsHeading } from './actions';
import { hostText, type HostMessage } from './hostMessages';
import type { AuditLog } from '../types/system';
import { summarizeOptimization, summaryTexts } from './smartCare';
import type { CleanResultLike, HostReading, OptimizationCategoryLike, PurgeResultLike } from './smartCare';
import { summarizeRamPurge } from './ramPurge';
import type { HeapPurgeLike, HostPurgeLike, RamReadingLike } from './ramPurge';

/**
 * What an entry was reported from: the measured run, or the values and host
 * messages of a single action. The entry keeps it so its texts can be rebuilt.
 */
export type AuditTextRecord =
  | {
      kind: 'optimization';
      purge: PurgeResultLike | null;
      clean: CleanResultLike | null;
      categories: OptimizationCategoryLike[];
      afterHost: HostReading | null;
      /** Read before the run; null when no reading had arrived yet. */
      beforeRamUsedGb: number | null;
      /** null when the host did not report a percentage before the run. */
      beforeRamPct: number | null;
    }
  | {
      kind: 'ramPurge';
      purge: HeapPurgeLike | null;
      hostPurge: HostPurgeLike | null;
      beforeHost: RamReadingLike | null;
      afterHost: RamReadingLike | null;
    }
  | { kind: 'power'; profile: string; message?: HostMessage }
  | { kind: 'process'; name: string; pid: number; memoryMb: number; message?: HostMessage }
  | { kind: 'dns'; message?: HostMessage }
  | { kind: 'tcp'; message?: HostMessage };

/** The texts of an audit entry, in the language the caller passes in. */
export interface RunAuditTexts {
  action: string;
  details: string;
  purgeFreedMb?: number | null;
  cleanFreedMb?: number | null;
  freedSpaceMb?: number;
  itemsRepaired?: number;
}

function heading(count: number, t: (key: string) => string): string {
  return actionsHeading(count, { one: t('actionsHeadingOne'), many: t('actionsHeadingMany') });
}

function failureLine(failed: string[], t: (key: string) => string): string[] {
  return failed.length > 0 ? [t('auditFailures').replace('{list}', failed.join(' '))] : [];
}

/** A reading, or "no disponible" when the host did not report it. */
function reading(value: number | null, t: (key: string) => string): string {
  return value === null ? t('measurementUnavailable') : String(value);
}

function optimizationTexts(
  record: Extract<AuditTextRecord, { kind: 'optimization' }>,
  t: (key: string) => string
): RunAuditTexts {
  const summary = summarizeOptimization({
    purge: record.purge,
    clean: record.clean,
    categories: record.categories,
    afterHost: record.afterHost,
    texts: summaryTexts(t)
  });

  const ramLine =
    summary.afterRamUsedGb === null
      ? t('auditRamBeforeUnread')
          .replace('{before}', reading(record.beforeRamUsedGb, t))
          .replace('{pct}', reading(record.beforeRamPct, t))
      : t('auditRamLine')
          .replace('{before}', reading(record.beforeRamUsedGb, t))
          .replace('{beforePct}', reading(record.beforeRamPct, t))
          .replace('{after}', String(summary.afterRamUsedGb))
          .replace('{afterPct}', reading(summary.afterRamPct, t));

  return {
    action: summary.success ? t('auditCleanDone') : t('auditCleanErrors'),
    details: [
      ...summary.details.map((detail) => hostText(detail, t)),
      ramLine,
      summary.applied.length > 0
        ? `${heading(summary.applied.length, t)}: ${summary.applied.join('; ')}.`
        : t('auditNoAction'),
      ...failureLine(summary.failed, t)
    ].join(' '),
    purgeFreedMb: summary.purgeFreedMb,
    cleanFreedMb: summary.cleanFreedMb,
    itemsRepaired: summary.applied.length
  };
}

function ramPurgeTexts(
  record: Extract<AuditTextRecord, { kind: 'ramPurge' }>,
  t: (key: string) => string
): RunAuditTexts {
  const summary = summarizeRamPurge({
    purge: record.purge,
    hostPurge: record.hostPurge,
    beforeHost: record.beforeHost,
    afterHost: record.afterHost
  });

  const ramLine =
    summary.afterRamUsedGb === null
      ? t('auditRamAfterUnread')
      : t('auditRamLine')
          .replace('{before}', reading(summary.beforeRamUsedGb, t))
          .replace('{beforePct}', reading(summary.beforeRamPct, t))
          .replace('{after}', String(summary.afterRamUsedGb))
          .replace('{afterPct}', reading(summary.afterRamPct, t));

  return {
    action: summary.success ? t('auditRamPurgeDone') : t('auditRamPurgeIncomplete'),
    details: [
      ...summary.details.map((detail) => hostText(detail, t)),
      ramLine,
      summary.applied.length > 0
        ? `${heading(summary.applied.length, t)}: ${summary.applied.join('; ')}.`
        : t('auditNoAction'),
      ...failureLine(summary.failed, t)
    ].join(' '),
    freedSpaceMb: summary.freedMb
  };
}

/**
 * Rebuilds every run entry in a new language. Entries without a record keep
 * their text. The same array comes back when nothing changed, so a language
 * change does not loop the render.
 */
export function rebuildAuditTexts(logs: AuditLog[], t: (key: string) => string): AuditLog[] {
  let changed = false;
  const next = logs.map((log) => {
    if (!log.run) return log;
    const texts = buildAuditTexts(log.run, t);
    if (texts.action === log.action && texts.details === log.details) return log;
    changed = true;
    return { ...log, action: texts.action, details: texts.details };
  });
  return changed ? next : logs;
}

/** Rebuilds an entry's action and details in the language of `t`. */
export function buildAuditTexts(record: AuditTextRecord, t: (key: string) => string): RunAuditTexts {
  switch (record.kind) {
    case 'optimization':
      return optimizationTexts(record, t);
    case 'ramPurge':
      return ramPurgeTexts(record, t);
    case 'power':
      return {
        action: t('auditPowerChanged').replace('{profile}', record.profile),
        details: record.message ? hostText(record.message, t) : t('auditPowerUpdated')
      };
    case 'process':
      return {
        action: t('auditProcessStopped')
          .replace('{name}', record.name)
          .replace('{pid}', String(record.pid)),
        details: record.message
          ? hostText(record.message, t)
          : t('auditMemoryFreed').replace('{mb}', String(record.memoryMb))
      };
    case 'dns':
      return { action: t('auditDnsFlushed'), details: record.message ? hostText(record.message, t) : '' };
    case 'tcp':
      return { action: t('auditTcpOptimized'), details: record.message ? hostText(record.message, t) : '' };
  }
}

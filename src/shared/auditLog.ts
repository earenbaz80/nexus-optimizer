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
      beforeRamUsedGb: number;
      beforeRamPct: number;
    }
  | {
      kind: 'ramPurge';
      purge: HeapPurgeLike | null;
      hostPurge: HostPurgeLike | null;
      beforeHost: RamReadingLike | null;
      afterHost: RamReadingLike | null;
    }
  | { kind: 'power'; profile: string; message?: string }
  | { kind: 'process'; name: string; pid: number; memoryMb: number; message?: string }
  | { kind: 'dns'; message?: string }
  | { kind: 'tcp'; message?: string };

/** The texts of an audit entry, in the language the caller passes in. */
export interface RunAuditTexts {
  action: string;
  details: string;
  freedSpaceMb?: number;
  itemsRepaired?: number;
}

function heading(count: number, t: (key: string) => string): string {
  return actionsHeading(count, { one: t('actionsHeadingOne'), many: t('actionsHeadingMany') });
}

function failureLine(failed: string[], t: (key: string) => string): string[] {
  return failed.length > 0 ? [t('auditFailures').replace('{list}', failed.join(' '))] : [];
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
          .replace('{before}', String(record.beforeRamUsedGb))
          .replace('{pct}', String(record.beforeRamPct))
      : t('auditRamLine')
          .replace('{before}', String(record.beforeRamUsedGb))
          .replace('{beforePct}', String(record.beforeRamPct))
          .replace('{after}', String(summary.afterRamUsedGb))
          .replace('{afterPct}', String(summary.afterRamPct));

  return {
    action: summary.success ? t('auditCleanDone') : t('auditCleanErrors'),
    details: [
      ...summary.details,
      ramLine,
      summary.applied.length > 0
        ? `${heading(summary.applied.length, t)}: ${summary.applied.join('; ')}.`
        : t('auditNoAction'),
      ...failureLine(summary.failed, t)
    ].join(' '),
    freedSpaceMb: summary.freedMb,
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
          .replace('{before}', String(summary.beforeRamUsedGb ?? '?'))
          .replace('{beforePct}', String(summary.beforeRamPct ?? '?'))
          .replace('{after}', String(summary.afterRamUsedGb))
          .replace('{afterPct}', String(summary.afterRamPct ?? '?'));

  return {
    action: summary.success ? t('auditRamPurgeDone') : t('auditRamPurgeIncomplete'),
    details: [
      ...summary.details,
      ramLine,
      summary.applied.length > 0
        ? `${heading(summary.applied.length, t)}: ${summary.applied.join('; ')}.`
        : t('auditNoAction'),
      ...failureLine(summary.failed, t)
    ].join(' '),
    freedSpaceMb: summary.freedMb
  };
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
        details: record.message || t('auditPowerUpdated')
      };
    case 'process':
      return {
        action: t('auditProcessStopped')
          .replace('{name}', record.name)
          .replace('{pid}', String(record.pid)),
        details: record.message || t('auditMemoryFreed').replace('{mb}', String(record.memoryMb))
      };
    case 'dns':
      return { action: t('auditDnsFlushed'), details: record.message ?? '' };
    case 'tcp':
      return { action: t('auditTcpOptimized'), details: record.message ?? '' };
  }
}

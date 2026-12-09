import { describe, expect, it } from 'vitest';
import { buildAuditTexts, rebuildAuditTexts, type AuditTextRecord } from '../shared/auditLog';
import { TRANSLATIONS } from '../i18n/translations';
import type { AuditLog } from '../types/system';

/**
 * A single action entry used to keep the language of the moment it ran. The
 * entry now keeps what it was built from, and a language change rebuilds its
 * action and details; these tests lock that for the four single actions.
 */

const ja = (key: string) => TRANSLATIONS.ja[key] ?? key;
const fr = (key: string) => TRANSLATIONS.fr[key] ?? key;

function entry(run: AuditTextRecord): AuditLog {
  return {
    id: `log-${run.kind}`,
    timestamp: '12:00:00',
    category: 'Optimization',
    ...buildAuditTexts(run, ja),
    run
  };
}

const records: AuditTextRecord[] = [
  { kind: 'power', profile: 'ECO', message: { key: 'hostPowerActive', params: { name: 'Power saver' } } },
  { kind: 'process', name: 'node', pid: 4242, memoryMb: 210, message: { key: 'hostKillDone', params: { pid: 4242 } } },
  { kind: 'dns', message: { key: 'hostDnsWindowsDone' } },
  { kind: 'tcp', message: { key: 'hostTcpWindowsDone' } }
];

describe('audit entries follow the language', () => {
  it('rebuilds the action and details of each single action', () => {
    for (const record of records) {
      const log = entry(record);
      const expected = buildAuditTexts(record, fr);

      expect(log.action).not.toBe(expected.action);

      const [rebuilt] = rebuildAuditTexts([log], fr);

      expect(rebuilt.action).toBe(expected.action);
      expect(rebuilt.details).toBe(expected.details);
      expect(rebuilt.run).toBe(record);
    }
  });

  it('keeps an entry without a record as it is', () => {
    const legacy: AuditLog = {
      id: 'legacy',
      timestamp: '12:00:00',
      category: 'Optimization',
      action: 'Plan de energía activo',
      details: 'Power saver'
    };

    expect(rebuildAuditTexts([legacy], fr)[0]).toBe(legacy);
  });

  it('returns the same array when the texts already match the language', () => {
    const logs = records.map(entry);
    const rebuilt = rebuildAuditTexts(logs, ja);

    expect(rebuilt).toBe(logs);
  });
});

import { describe, it, expect } from 'vitest';
import { buildHostPurgeResult } from '../shared/hostPurge';
import { TRANSLATIONS } from '../i18n/translations';

/**
 * The host purge used to trim the app working set through PowerShell and report
 * the drop as freed RAM. That drop was cosmetic: the pages went to standby, the
 * host reading did not move and the app paged the same memory back. The host
 * purge now answers "not measured" with the reason, and the JS buffers/caches
 * purge is the only measured action.
 */

const es = (key: string) => TRANSLATIONS.es[key] ?? key;

describe('buildHostPurgeResult', () => {
  it('reports the host purge as not measured, with no megabytes', () => {
    const result = buildHostPurgeResult();

    expect(result.success).toBe(false);
    expect(result.measured).toBe(false);
    expect(result.scope).toBeNull();
    expect(result.freedMb).toBe(0);
  });

  it('explains why it does not run and which action is measured', () => {
    const result = buildHostPurgeResult();
    const text = es(result.messageKey);

    expect(result.messageKey).toBe('hostPurgeNotMeasured');
    expect(text).toContain('no se ejecuta ni se mide');
    expect(text).toContain('búferes JS y cachés');
  });

  it('never claims working set, host memory or a freed amount', () => {
    const result = buildHostPurgeResult();
    const text = es(result.messageKey);

    expect(text).not.toContain('Working set de la app:');
    expect(text).not.toMatch(/\d+ MB liberados/);
    expect(result.scope).not.toBe('app');
    expect(result.scope).not.toBe('host');
  });
});

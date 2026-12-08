import { describe, it, expect } from 'vitest';
import { buildHostPurgeResult, HOST_PURGE_NOT_MEASURED_MESSAGE } from '../shared/hostPurge';

/**
 * The host purge used to trim the app working set through PowerShell and report
 * the drop as freed RAM. That drop was cosmetic: the pages went to standby, the
 * host reading did not move and the app paged the same memory back. The host
 * purge now answers "not measured" with the reason, and the JS buffers/caches
 * purge is the only measured action.
 */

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

    expect(result.message).toBe(HOST_PURGE_NOT_MEASURED_MESSAGE);
    expect(result.message).toContain('no se ejecuta ni se mide');
    expect(result.message).toContain('búferes JS y cachés');
  });

  it('never claims working set, host memory or a freed amount', () => {
    const result = buildHostPurgeResult();

    expect(result.message).not.toContain('Working set de la app:');
    expect(result.message).not.toMatch(/\d+ MB liberados/);
    expect(result.scope).not.toBe('app');
    expect(result.scope).not.toBe('host');
  });
});

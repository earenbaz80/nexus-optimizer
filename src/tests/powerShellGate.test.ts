import { describe, it, expect } from 'vitest';
import { runPowerShellSlot, powerShellGateStats, MAX_POWERSHELL_CHILDREN } from '../shared/powerShellGate.js';

/**
 * The gate is what keeps a burst of reads from spawning a PowerShell child per
 * request. These tests use fake tasks, so nothing is executed on the host.
 */
describe('powerShellGate', () => {
  it('never runs more than the limit at the same time', async () => {
    let running = 0;
    let peak = 0;
    const task = () =>
      new Promise<void>((resolve) => {
        running += 1;
        peak = Math.max(peak, running);
        setTimeout(() => {
          running -= 1;
          resolve();
        }, 5);
      });

    await Promise.all(Array.from({ length: 8 }, () => runPowerShellSlot(task)));

    expect(peak).toBeLessThanOrEqual(MAX_POWERSHELL_CHILDREN);
    expect(running).toBe(0);
    expect(powerShellGateStats()).toEqual({ running: 0, queued: 0, max: MAX_POWERSHELL_CHILDREN });
  });

  it('starts the queued tasks in the order they were asked for', async () => {
    const started: number[] = [];
    const task = (id: number) => () =>
      new Promise<void>((resolve) => {
        started.push(id);
        setTimeout(resolve, 2);
      });

    await Promise.all([1, 2, 3, 4, 5].map((id) => runPowerShellSlot(task(id))));

    expect(started).toEqual([1, 2, 3, 4, 5]);
  });

  it('passes rejections back to the caller and frees the slot', async () => {
    await expect(runPowerShellSlot(() => Promise.reject(new Error('spawn failed')))).rejects.toThrow('spawn failed');
    expect(powerShellGateStats().running).toBe(0);
    await expect(runPowerShellSlot(() => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});

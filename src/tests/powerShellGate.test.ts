import { describe, it, expect } from 'vitest';
import {
  runPowerShellSlot,
  powerShellGateStats,
  MAX_POWERSHELL_CHILDREN,
  MAX_BACKGROUND_CHILDREN,
  POWER_SHELL_PRIORITY
} from '../shared/powerShellGate.js';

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
    expect(powerShellGateStats()).toEqual({
      running: 0,
      runningBackground: 0,
      queued: 0,
      queuedInteractive: 0,
      queuedBackground: 0,
      max: MAX_POWERSHELL_CHILDREN,
      maxBackground: MAX_BACKGROUND_CHILDREN
    });
  });

  it('keeps long jobs in their own row, below the global limit', async () => {
    let runningBackground = 0;
    let peakBackground = 0;
    const longJob = () =>
      new Promise<void>((resolve) => {
        runningBackground += 1;
        peakBackground = Math.max(peakBackground, runningBackground);
        setTimeout(() => {
          runningBackground -= 1;
          resolve();
        }, 10);
      });
    const read = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

    // Six long jobs plus three status reads: the long ones never fill the gate.
    await Promise.all([
      ...Array.from({ length: 6 }, () => runPowerShellSlot(longJob)),
      ...Array.from({ length: 3 }, () => runPowerShellSlot(read, POWER_SHELL_PRIORITY.INTERACTIVE))
    ]);

    expect(peakBackground).toBeLessThanOrEqual(MAX_BACKGROUND_CHILDREN);
    expect(MAX_BACKGROUND_CHILDREN).toBeLessThan(MAX_POWERSHELL_CHILDREN);
    expect(powerShellGateStats()).toMatchObject({ running: 0, runningBackground: 0, queued: 0 });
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

  it('runs a short status read before a long job that queued first', async () => {
    const started: { name: string; at: number }[] = [];
    const t0 = Date.now();
    const job = (name: string, ms: number) => () =>
      new Promise<void>((resolve) => {
        started.push({ name, at: Date.now() - t0 });
        setTimeout(resolve, ms);
      });

    // Una ranura queda ocupada 120 ms y la otra 20 ms; detrás esperan una
    // limpieza larga (que llegó antes) y una lectura de estado.
    const slow = runPowerShellSlot(job('ocupada-larga', 120));
    const quick = runPowerShellSlot(job('ocupada-corta', 20));
    const cleaning = runPowerShellSlot(job('limpieza', 10));
    const read = runPowerShellSlot(job('telemetria', 5), POWER_SHELL_PRIORITY.INTERACTIVE);

    await Promise.all([slow, quick, cleaning, read]);

    const order = started.map((entry) => entry.name);
    const readStart = started.find((entry) => entry.name === 'telemetria')!.at;
    const cleaningStart = started.find((entry) => entry.name === 'limpieza')!.at;

    // La lectura entra en cuanto se libera la ranura corta (≈20 ms) y la
    // limpieza recién después de que la lectura termina.
    expect(order.indexOf('telemetria')).toBeLessThan(order.indexOf('limpieza'));
    expect(readStart).toBeLessThan(60);
    expect(cleaningStart).toBeGreaterThanOrEqual(readStart + 5);
  });

  it('keeps the queued long job from being starved by the priority reads', async () => {
    const started: string[] = [];
    const job = (name: string, ms: number) => () =>
      new Promise<void>((resolve) => {
        started.push(name);
        setTimeout(resolve, ms);
      });

    const results = await Promise.all([
      runPowerShellSlot(job('larga', 30)),
      runPowerShellSlot(job('larga-2', 30)),
      runPowerShellSlot(job('limpieza', 5)),
      runPowerShellSlot(job('lectura', 5), POWER_SHELL_PRIORITY.INTERACTIVE),
      runPowerShellSlot(job('otra-lectura', 5), POWER_SHELL_PRIORITY.INTERACTIVE)
    ]);

    expect(results).toHaveLength(5);
    expect(started).toContain('limpieza');
    // Las dos lecturas pasan antes que la limpieza, y entre ellas siguen FIFO.
    expect(started.indexOf('lectura')).toBeLessThan(started.indexOf('otra-lectura'));
    expect(started.indexOf('otra-lectura')).toBeLessThan(started.indexOf('limpieza'));
    expect(powerShellGateStats()).toMatchObject({ running: 0, queued: 0 });
  });

  it('passes rejections back to the caller and frees the slot', async () => {
    await expect(runPowerShellSlot(() => Promise.reject(new Error('spawn failed')))).rejects.toThrow('spawn failed');
    expect(powerShellGateStats().running).toBe(0);
    await expect(runPowerShellSlot(() => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});

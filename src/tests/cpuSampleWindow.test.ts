// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Windows CPU times move in coarse ticks. Two host reads almost at once (boot
 * report and telemetry poll) used to produce a zero/one-tick delta, shown as a
 * false 100% (or 0%). A reading inside the sample window must reuse the last
 * real reading instead.
 */

const m = vi.hoisted(() => ({
  cpus: vi.fn(),
  platform: vi.fn(() => 'win32')
}));

vi.mock('os', () => ({
  default: {
    cpus: m.cpus,
    platform: m.platform,
    totalmem: () => 0,
    freemem: () => 0,
    type: () => 'Windows_NT',
    release: () => '',
    arch: () => 'x64',
    hostname: () => '',
    uptime: () => 0,
    loadavg: () => [0, 0, 0],
    networkInterfaces: () => ({})
  }
}));

function cpuTimes(idle: number, user: number) {
  return Array.from({ length: 4 }, () => ({
    times: { user, nice: 0, sys: 0, idle, irq: 0 }
  }));
}

describe('getLiveCpuMetrics y la ventana mínima de muestra', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    m.cpus.mockReset();
    m.platform.mockReset();
    m.platform.mockReturnValue('win32');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('no convierte dos muestras demasiado cercanas en un pico falso', async () => {
    const { getLiveCpuMetrics, CPU_SAMPLE_WINDOW_MS } = await import('../shared/hardwareEngine.js');

    m.cpus.mockReturnValue(cpuTimes(100, 0));
    expect(getLiveCpuMetrics()).toBeNull();

    // 50 ms después: el delta es de un tick o ninguno; no debe publicarse.
    vi.advanceTimersByTime(50);
    m.cpus.mockReturnValue(cpuTimes(150, 0));
    expect(getLiveCpuMetrics()).toBeNull();

    // Pasada la ventana real, el delta se mide desde la primera muestra.
    vi.advanceTimersByTime(CPU_SAMPLE_WINDOW_MS - 50);
    m.cpus.mockReturnValue(cpuTimes(400, 100));
    const first = getLiveCpuMetrics();
    expect(first).toEqual({ cpuTotal: 25, cpuCores: [25, 25, 25, 25] });

    // Una llamada inmediata devuelve la última lectura válida, no ruido.
    m.cpus.mockReturnValue(cpuTimes(1000, 1000));
    expect(getLiveCpuMetrics()).toBe(first);
    // Solo la primera muestra y la de la ventana completa leen os.cpus().
    expect(m.cpus).toHaveBeenCalledTimes(2);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { inspectRealHardware } from '../utils/hardwareDetector';

/**
 * A window that never composites delivers no animation frames, and startup
 * awaits the refresh-rate sample. It has to give up and report "no detectado"
 * instead of leaving the boot promise pending forever.
 */
describe('frecuencia de refresco sin compositing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resuelve como no detectada cuando requestAnimationFrame no entrega frames', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);

    const started = Date.now();
    const hardware = await inspectRealHardware();
    const elapsed = Date.now() - started;

    expect(hardware.refreshRateDetected).toBe(false);
    expect(hardware.refreshRateHz).toBe(0);
    expect(elapsed).toBeGreaterThanOrEqual(900);
    expect(elapsed).toBeLessThan(2500);
  });
});

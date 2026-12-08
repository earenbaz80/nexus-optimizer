import { describe, it, expect, afterEach } from 'vitest';
import { probeAudioOutput } from '../shared/audioReading';

type AnyWindow = Window & { webkitAudioContext?: unknown; AudioContext?: unknown };

const originalAudioContext = (window as AnyWindow).AudioContext;
const originalWebkitAudioContext = (window as AnyWindow).webkitAudioContext;

function installAudioContext(factory: unknown) {
  (window as AnyWindow).AudioContext = factory;
}

afterEach(() => {
  (window as AnyWindow).AudioContext = originalAudioContext;
  (window as AnyWindow).webkitAudioContext = originalWebkitAudioContext;
});

describe('probeAudioOutput', () => {
  it('returns no reading when the platform has no AudioContext', async () => {
    installAudioContext(undefined);
    (window as AnyWindow).webkitAudioContext = undefined;

    expect(await probeAudioOutput()).toEqual({ available: false });
  });

  it('returns no reading when creating the context fails', async () => {
    class ThrowingAudioContext {
      constructor() {
        throw new Error('audio device busy');
      }
    }
    installAudioContext(ThrowingAudioContext);

    expect(await probeAudioOutput()).toEqual({ available: false });
  });

  it('returns no reading when the context does not report a sample rate', async () => {
    class SilentAudioContext {
      sampleRate = 0;
      outputLatency = 0.01;
      async close() {}
    }
    installAudioContext(SilentAudioContext);

    expect(await probeAudioOutput()).toEqual({ available: false });
  });

  it('returns the measured rate and latency and closes the context', async () => {
    const instances: Array<{ closed: boolean }> = [];
    class WorkingAudioContext {
      sampleRate = 48000;
      outputLatency = 0.012;
      closed = false;
      constructor() {
        instances.push(this);
      }
      async close() {
        this.closed = true;
      }
    }
    installAudioContext(WorkingAudioContext);

    expect(await probeAudioOutput()).toEqual({
      available: true,
      value: { sampleRate: 48000, latencyMs: 12 }
    });
    expect(instances).toHaveLength(1);
    expect(instances[0].closed).toBe(true);
  });

  it('waits for outputLatency to settle after resuming a suspended context', async () => {
    // Electron/Chromium report 0 at construction and the device value only
    // after resume; reading immediately used to drop the latency.
    class SuspendedAudioContext {
      sampleRate = 48000;
      state = 'suspended';
      outputLatency = 0;
      async resume() {
        setTimeout(() => {
          this.state = 'running';
          this.outputLatency = 0.057;
        }, 25);
      }
      async close() {}
    }
    installAudioContext(SuspendedAudioContext);

    expect(await probeAudioOutput()).toEqual({
      available: true,
      value: { sampleRate: 48000, latencyMs: 57 }
    });
  });

  it('keeps the sample rate but reports no latency when outputLatency is missing', async () => {
    class NoLatencyAudioContext {
      sampleRate = 44100;
      outputLatency: number | undefined = undefined;
      async close() {}
    }
    installAudioContext(NoLatencyAudioContext);

    expect(await probeAudioOutput()).toEqual({
      available: true,
      value: { sampleRate: 44100, latencyMs: null }
    });
  });
});

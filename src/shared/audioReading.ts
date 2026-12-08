import { Measurement, NO_READING, isAvailable, measured } from './measurement';
import type { FullSystemReport } from '../utils/hardwareDetector';

export interface AudioOutputReading {
  sampleRate: number;
  /** null when the browser does not expose outputLatency. */
  latencyMs: number | null;
}

type AudioContextCtor = new () => AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const ctor =
    window.AudioContext ||
    (window as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  return typeof ctor === 'function' ? ctor : null;
}

/**
 * Reads the audio output on demand.
 *
 * Creating an AudioContext opens the output device and keeps Chromium's audio
 * service alive, so it is never done at startup (same reason enumerateDevices
 * is avoided: it starts the Video Capture service). The caller asks for the
 * reading explicitly; until then the UI says "no disponible".
 */
/**
 * The audio card reads the probe result back from the report, so the monitor
 * and the exported ASCII report always show the same reading.
 */
export function readAudioFromReport(report: FullSystemReport | null): Measurement<AudioOutputReading> {
  const sampleRate = report?.hardware.audioSampleRate;
  if (typeof sampleRate !== 'number' || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return NO_READING;
  }

  const latency = report?.hardware.audioOutputLatencyMs;
  return measured({
    sampleRate,
    latencyMs: typeof latency === 'number' && Number.isFinite(latency) ? latency : null
  });
}

/**
 * Writes a probe result into the report, so the next exported report carries
 * the frequency and latency that were actually read. Without a reading the
 * report is returned untouched (its audio fields stay null).
 */
export function withAudioReading(
  report: FullSystemReport | null,
  reading: Measurement<AudioOutputReading>
): FullSystemReport | null {
  if (!report || !isAvailable(reading)) return report;

  return {
    ...report,
    hardware: {
      ...report.hardware,
      audioSampleRate: reading.value.sampleRate,
      audioOutputLatencyMs: reading.value.latencyMs
    }
  };
}

/**
 * A new inspection does not read audio (that stays on demand), so the value
 * the user already probed is carried into the fresh report instead of being
 * reset to null.
 */
export function carryAudioReading(
  next: FullSystemReport,
  previous: FullSystemReport | null
): FullSystemReport {
  return withAudioReading(next, readAudioFromReport(previous)) ?? next;
}

export async function probeAudioOutput(): Promise<Measurement<AudioOutputReading>> {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return NO_READING;

  let context: AudioContext | null = null;
  try {
    context = new Ctor();
    const sampleRate = context.sampleRate;
    if (typeof sampleRate !== 'number' || !Number.isFinite(sampleRate) || sampleRate <= 0) {
      return NO_READING;
    }

    // Chromium reports outputLatency 0 until the context has been resumed and
    // connected to the device; it settles a few dozen milliseconds later.
    if (context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // Keep the sample rate even when the device refuses to start.
      }
    }

    let outputLatency = context.outputLatency;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      if (typeof outputLatency === 'number' && Number.isFinite(outputLatency) && outputLatency > 0) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
      outputLatency = context.outputLatency;
    }

    const latencyMs =
      typeof outputLatency === 'number' && Number.isFinite(outputLatency) && outputLatency > 0
        ? Math.round(outputLatency * 1000)
        : null;

    return measured({ sampleRate, latencyMs });
  } catch {
    return NO_READING;
  } finally {
    if (context) {
      try {
        await context.close();
      } catch {
        // The reading is already taken; a failed close does not invalidate it.
      }
    }
  }
}

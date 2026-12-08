/**
 * Web Audio API synthesizer utility for authentic retro BIOS/terminal beeps
 */

let audioCtx: AudioContext | null = null;

const getAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
};

export const playTerminalBeep = (
  freq: number = 880, 
  durationMs: number = 40, 
  type: OscillatorType = 'square',
  volume: number = 0.08
) => {
  try {
    // Nothing opens the audio device before the user interacts: Chromium blocks
    // autoplay anyway, and a startup telemetry alert used to create an
    // AudioContext during the BIOS/POST inspection.
    const activation = typeof navigator !== 'undefined' ? navigator.userActivation : undefined;
    if (activation && activation.hasBeenActive === false) return;

    const ctx = getAudioContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);

    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch (err) {
    // Ignore audio autoplay restrictions before user gesture
  }
};

export const soundEffects = {
  navClick: () => playTerminalBeep(920, 35, 'square', 0.06),
  scanTick: () => playTerminalBeep(640, 25, 'square', 0.05),
  scanFound: () => playTerminalBeep(440, 50, 'square', 0.08),
  scanComplete: () => {
    playTerminalBeep(784, 50, 'square', 0.08);
    setTimeout(() => playTerminalBeep(1046, 90, 'square', 0.09), 60);
  },
  actionSuccess: () => {
    playTerminalBeep(880, 40, 'square', 0.06);
    setTimeout(() => playTerminalBeep(1320, 60, 'square', 0.07), 45);
  },
  toggleBeep: () => playTerminalBeep(1200, 30, 'square', 0.07),
  telemetryWarning: () => {
    playTerminalBeep(440, 80, 'sawtooth', 0.1);
    setTimeout(() => playTerminalBeep(330, 100, 'sawtooth', 0.12), 90);
  }
};

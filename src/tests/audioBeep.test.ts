import { describe, it, expect, afterEach } from 'vitest';
import { playTerminalBeep, soundEffects } from '../utils/audioBeep';

type AnyWindow = Window & { webkitAudioContext?: unknown; AudioContext?: unknown };
type AnyNavigator = Navigator & { userActivation?: { hasBeenActive: boolean } };

const originalAudioContext = (window as AnyWindow).AudioContext;
const originalWebkitAudioContext = (window as AnyWindow).webkitAudioContext;
const originalUserActivation = (navigator as AnyNavigator).userActivation;

let created = 0;

class CountingAudioContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  constructor() {
    created += 1;
  }
  resume() {}
  createOscillator() {
    return { type: '', frequency: { setValueAtTime() {} }, connect() {}, start() {}, stop() {} };
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  }
}

function setActivation(hasBeenActive: boolean) {
  Object.defineProperty(navigator, 'userActivation', {
    configurable: true,
    value: { hasBeenActive }
  });
}

afterEach(() => {
  created = 0;
  (window as AnyWindow).AudioContext = originalAudioContext;
  (window as AnyWindow).webkitAudioContext = originalWebkitAudioContext;
  Object.defineProperty(navigator, 'userActivation', { configurable: true, value: originalUserActivation });
});

describe('beeps retro', () => {
  it('no crea AudioContext antes de una interacción del usuario', () => {
    (window as AnyWindow).AudioContext = CountingAudioContext;
    setActivation(false);

    playTerminalBeep();
    soundEffects.telemetryWarning();

    expect(created).toBe(0);
  });

  it('vuelve a sonar después de la primera interacción', () => {
    (window as AnyWindow).AudioContext = CountingAudioContext;
    setActivation(true);

    playTerminalBeep();

    expect(created).toBe(1);
  });
});

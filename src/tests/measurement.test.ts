import { describe, it, expect } from 'vitest';

// The app starts in English now; these cases check the Spanish texts.
localStorage.setItem('nexus_lang', 'es');
import {
  NO_READING,
  unavailableText,
  formatMeasurement,
  isAvailable,
  mapMeasurement,
  measured
} from '../shared/measurement';

describe('measurement layer', () => {
  it('prints "no disponible" when there is no reading', () => {
    expect(formatMeasurement(NO_READING, (value: number) => `${value} GB`)).toBe(unavailableText());
    expect(unavailableText()).toBe('no disponible');
  });

  it('formats a measured value', () => {
    expect(formatMeasurement(measured(31.8), (value) => `${value} GB`)).toBe('31.8 GB');
  });

  it('accepts a context-specific fallback', () => {
    expect(formatMeasurement(NO_READING, String, 'sin lecturas')).toBe('sin lecturas');
  });

  it('maps values and keeps an absent reading absent', () => {
    expect(mapMeasurement(measured(2), (value) => value * 2)).toEqual({ available: true, value: 4 });
    expect(mapMeasurement(NO_READING, (value: never) => value)).toEqual({ available: false });
  });

  it('narrows measured readings', () => {
    expect(isAvailable(measured(0))).toBe(true);
    expect(isAvailable(NO_READING)).toBe(false);
  });
});

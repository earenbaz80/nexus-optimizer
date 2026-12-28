// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readGpuTemp } from '../shared/hardwareEngine.js';

describe('temperatura de GPU del host', () => {
  it('usa una lectura positiva del snapshot', () => {
    expect(readGpuTemp({ gpuTemp: 47 })).toBe(47);
    expect(readGpuTemp({ gpuTemp: 61.4 })).toBe(61);
  });

  it('sin sensor devuelve null, no un cero ni un valor inventado', () => {
    expect(readGpuTemp(null)).toBeNull();
    expect(readGpuTemp({})).toBeNull();
    expect(readGpuTemp({ gpuTemp: null })).toBeNull();
    expect(readGpuTemp({ gpuTemp: 0 })).toBeNull();
    expect(readGpuTemp({ gpuTemp: -5 })).toBeNull();
    expect(readGpuTemp({ gpuTemp: Number.NaN })).toBeNull();
  });
});

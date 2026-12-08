import { describe, it, expect } from 'vitest';
import { readTotalRam } from '../shared/ramReading';

/**
 * navigator.deviceMemory is a coarse, privacy-rounded hint; the host reading
 * must win whenever it exists, and with nothing read the UI has to say
 * "no disponible" instead of printing a guess.
 */
describe('readTotalRam', () => {
  it('returns no reading when neither the host nor the browser reported RAM', () => {
    expect(readTotalRam({ hostInfo: null, deviceMemoryGb: null })).toEqual({ available: false });
    expect(readTotalRam({})).toEqual({ available: false });
    expect(readTotalRam({ hostInfo: {}, deviceMemoryGb: undefined })).toEqual({ available: false });
  });

  it('ignores values that are not a positive measurement', () => {
    expect(readTotalRam({ hostInfo: { totalMemMb: 0, ramDetails: { totalGb: 0 } }, deviceMemoryGb: 0 })).toEqual({
      available: false
    });
    expect(readTotalRam({ hostInfo: { totalMemMb: Number.NaN }, deviceMemoryGb: Number.POSITIVE_INFINITY })).toEqual({
      available: false
    });
  });

  it('prefers the host reading over navigator.deviceMemory', () => {
    expect(
      readTotalRam({ hostInfo: { ramDetails: { totalGb: 31.8 } }, deviceMemoryGb: 8 })
    ).toEqual({ available: true, value: { gb: 31.8, source: 'host' } });
  });

  it('derives GB from the host total in MB', () => {
    expect(readTotalRam({ hostInfo: { totalMemMb: 16384 }, deviceMemoryGb: 8 })).toEqual({
      available: true,
      value: { gb: 16, source: 'host' }
    });
  });

  it('falls back to the browser hint only when the host did not answer', () => {
    expect(readTotalRam({ hostInfo: null, deviceMemoryGb: 8 })).toEqual({
      available: true,
      value: { gb: 8, source: 'browser' }
    });
  });
});

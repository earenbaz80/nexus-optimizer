import { Measurement, NO_READING, measured } from './measurement';

export interface HostRamInput {
  totalMemMb?: number | null;
  ramDetails?: { totalGb?: number | null } | null;
}

export type RamSource = 'host' | 'browser';

export interface RamReading {
  gb: number;
  /** `browser` means navigator.deviceMemory, a coarse hint, not a host reading. */
  source: RamSource;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * Total RAM, host first.
 *
 * navigator.deviceMemory is rounded by the browser and capped, so it is only a
 * fallback when the host did not answer; the reading keeps its provenance so a
 * caller that needs physical RAM (the audit report) can reject the hint.
 */
export function readTotalRam(input: {
  hostInfo?: HostRamInput | null;
  deviceMemoryGb?: number | null;
}): Measurement<RamReading> {
  const hostDetailsGb = input.hostInfo?.ramDetails?.totalGb;
  if (isPositiveNumber(hostDetailsGb)) {
    return measured({ gb: Number(hostDetailsGb.toFixed(1)), source: 'host' });
  }

  const hostTotalMemMb = input.hostInfo?.totalMemMb;
  if (isPositiveNumber(hostTotalMemMb)) {
    return measured({ gb: Number((hostTotalMemMb / 1024).toFixed(1)), source: 'host' });
  }

  const browserGb = input.deviceMemoryGb;
  if (isPositiveNumber(browserGb)) {
    return measured({ gb: browserGb, source: 'browser' });
  }

  return NO_READING;
}

/**
 * CPU cores and architecture carry a "detected" flag: the detector initialises
 * them to 0 / "" when the platform could not report them. A number printed
 * without that flag is a default, not a reading.
 */

export interface CpuIdentity {
  cores: number | null;
  architecture: string | null;
}

interface CpuHardware {
  cpuCores?: number | null;
  cpuCoresDetected?: boolean;
  cpuArchitecture?: string | null;
  cpuArchitectureDetected?: boolean;
}

export function readCpuIdentity(hardware: CpuHardware | null | undefined): CpuIdentity {
  const cores =
    hardware?.cpuCoresDetected === true &&
    typeof hardware.cpuCores === 'number' &&
    Number.isFinite(hardware.cpuCores) &&
    hardware.cpuCores > 0
      ? hardware.cpuCores
      : null;

  const architecture =
    hardware?.cpuArchitectureDetected === true &&
    typeof hardware.cpuArchitecture === 'string' &&
    hardware.cpuArchitecture.trim().length > 0
      ? hardware.cpuArchitecture.trim()
      : null;

  return { cores, architecture };
}

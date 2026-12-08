import type { ProcessItem } from '../types/system';

/**
 * The processes that matter for a memory panel: real readings only, biggest
 * first. A process without a usable reading is left out instead of shown as 0.
 */
export function rankProcessesByMemory(processes: ProcessItem[] | null | undefined, limit = 6): ProcessItem[] {
  if (!Array.isArray(processes) || limit <= 0) return [];
  return processes
    .filter((proc): proc is ProcessItem & { memoryMb: number } =>
      Boolean(proc) && typeof proc.memoryMb === 'number' && Number.isFinite(proc.memoryMb) && (proc.memoryMb as number) > 0)
    .slice()
    .sort((a, b) => b.memoryMb - a.memoryMb || a.name.localeCompare(b.name) || a.pid - b.pid)
    .slice(0, limit);
}

/** Share of the host RAM a process holds, or null when the total was not read. */
export function memorySharePercent(memoryMb: number | null | undefined, totalMemMb: number | null | undefined): number | null {
  if (typeof memoryMb !== 'number' || !Number.isFinite(memoryMb) || memoryMb <= 0) return null;
  if (typeof totalMemMb !== 'number' || !Number.isFinite(totalMemMb) || totalMemMb <= 0) return null;
  return Number(((memoryMb / totalMemMb) * 100).toFixed(1));
}

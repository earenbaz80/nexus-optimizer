/**
 * Readings that crossed the overload threshold, ready for the alert text.
 *
 * Only a reading that is actually over the threshold is named: listing a
 * normal RAM value next to a high CPU value reads as a false RAM alert.
 */
export function overloadAlertParts(
  cpu: number | null,
  ram: number | null,
  threshold: number
): string[] {
  const parts: string[] = [];
  if (typeof ram === 'number' && Number.isFinite(ram) && ram >= threshold) {
    parts.push(`RAM: ${ram}%`);
  }
  if (typeof cpu === 'number' && Number.isFinite(cpu) && cpu >= threshold) {
    parts.push(`CPU: ${cpu}%`);
  }
  return parts;
}

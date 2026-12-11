/**
 * Keys that name where the RAM card's type and speed come from. Windows reads
 * them from SMBIOS; Linux reads no type, so the text says so.
 */
export function ramSourceKeys(platform: string | null | undefined) {
  if (platform === 'linux') {
    return { note: 'rtmRamLinuxSource', tooltip: 'tooltip_ram_text_linux' };
  }
  return { note: 'rtmRamSmbios', tooltip: 'tooltip_ram_text' };
}

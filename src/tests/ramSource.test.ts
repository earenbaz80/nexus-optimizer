import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ramSourceKeys } from '../shared/ramSource';

/**
 * On Linux the card type comes from the kernel; on Windows it comes from
 * SMBIOS. The note and the tooltip must pick the matching keys.
 */
describe('fuente del tipo de RAM', () => {
  it('Linux usa las claves del kernel', () => {
    expect(ramSourceKeys('linux')).toEqual({
      note: 'rtmRamLinuxSource',
      tooltip: 'tooltip_ram_text_linux'
    });
  });

  it('Windows y una plataforma sin leer usan SMBIOS', () => {
    expect(ramSourceKeys('win32')).toEqual({
      note: 'rtmRamSmbios',
      tooltip: 'tooltip_ram_text'
    });
    expect(ramSourceKeys(null)).toEqual({
      note: 'rtmRamSmbios',
      tooltip: 'tooltip_ram_text'
    });
  });

  it('la tarjeta y el panel usan el selector', () => {
    const monitor = readFileSync(join(process.cwd(), 'src/components/monitor/RealTimeMonitor.tsx'), 'utf8');
    const dashboard = readFileSync(
      join(process.cwd(), 'src/components/dashboard/SmartCareDashboard.tsx'),
      'utf8'
    );

    expect(monitor).toContain('ramSourceKeys(hostInfo?.platform).note');
    expect(dashboard).toContain('ramSourceKeys(hostInfo?.platform).tooltip');
  });

  it('el motor no inventa un tipo de RAM en Linux', () => {
    const engine = readFileSync(join(process.cwd(), 'src/shared/hardwareEngine.js'), 'utf8');

    expect(engine).not.toContain('Linux Kernel Unified');
  });
});

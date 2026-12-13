import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DriverSoftwareUpdater } from '../components/drivers/DriverSoftwareUpdater';

/**
 * Before the host answers, driverPlatform is null. The screen must not name a
 * platform: it showed "GNU/LINUX DESKTOP" on a Windows machine.
 */

const { systemMock } = vi.hoisted(() => ({
  systemMock: {
    drivers: [],
    software: [],
    driverPlatform: null as 'windows' | 'linux' | null,
    setDriverPlatform: () => {},
    updateAllDrivers: () => {},
    verifySingleDriver: () => {},
    isInventoryLoading: false,
    showToast: () => {},
    t: (key: string) => key
  }
}));

vi.mock('../context/SystemContext', () => ({
  useSystem: () => systemMock
}));

describe('pantalla de Drivers sin lectura del host', () => {
  it('no afirma plataforma antes de que el host conteste', () => {
    systemMock.driverPlatform = null;

    const html = renderToStaticMarkup(<DriverSoftwareUpdater />);

    expect(html).not.toContain('GNU/LINUX DESKTOP');
    expect(html).not.toContain('WINDOWS DESKTOP PC');
    expect(html).toContain('measurementUnavailable');
  });

  it('nombra la plataforma cuando el host la informó', () => {
    systemMock.driverPlatform = 'windows';

    const html = renderToStaticMarkup(<DriverSoftwareUpdater />);

    expect(html).toContain('WINDOWS DESKTOP PC');
    expect(html).not.toContain('GNU/LINUX DESKTOP');
    systemMock.driverPlatform = null;
  });
});

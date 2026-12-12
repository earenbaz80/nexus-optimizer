import { describe, expect, it } from 'vitest';
import { parseSecurityReport } from '../shared/securityCheck.js';

const FULL = JSON.stringify({
  defender: { enabled: true, realTime: false, signatureAge: 3 },
  firewall: { on: 2, total: 3 },
  uac: { enabled: true, prompt: 5 },
  smartScreen: { explorer: 'Warn', appHost: true },
  bitLocker: { total: 2, protected: 1 },
  updates: { pending: 4 }
});

describe('parseSecurityReport', () => {
  it('lee los seis estados que entrega Windows', () => {
    const checks = parseSecurityReport(FULL);

    expect(checks.defender).toEqual({
      available: true,
      enabled: true,
      realTime: false,
      signatureAgeDays: 3
    });
    expect(checks.firewall).toEqual({ available: true, on: 2, total: 3 });
    expect(checks.uac).toEqual({ available: true, enabled: true, prompt: 5 });
    expect(checks.smartScreen).toEqual({ available: true, explorer: 'Warn', appHost: true });
    expect(checks.bitLocker).toEqual({ available: true, protected: 1, total: 2 });
    expect(checks.updates).toEqual({ available: true, pending: 4 });
  });

  it('marca no disponible solo lo que el sistema no entregó', () => {
    const checks = parseSecurityReport(JSON.stringify({ uac: { enabled: false, prompt: 0 } }));

    expect(checks.uac).toEqual({ available: true, enabled: false, prompt: 0 });
    expect(checks.defender.available).toBe(false);
    expect(checks.firewall.available).toBe(false);
    expect(checks.smartScreen.available).toBe(false);
    expect(checks.bitLocker.available).toBe(false);
    expect(checks.updates.available).toBe(false);
  });

  it('no devuelve disponible con una salida vacía o rota', () => {
    for (const value of ['', '   ', 'no es json', '<html>error</html>']) {
      const checks = parseSecurityReport(value);
      expect(checks.defender.available).toBe(false);
      expect(checks.firewall.available).toBe(false);
      expect(checks.uac.available).toBe(false);
      expect(checks.smartScreen.available).toBe(false);
      expect(checks.bitLocker.available).toBe(false);
      expect(checks.updates.available).toBe(false);
    }
  });

  it('no deja firewall sin perfiles ni conteos fuera de rango', () => {
    expect(parseSecurityReport(JSON.stringify({ firewall: { on: 0, total: 0 } })).firewall.available).toBe(false);
    expect(parseSecurityReport(JSON.stringify({ firewall: { on: 5, total: 3 } })).firewall).toEqual({
      available: true,
      on: 3,
      total: 3
    });
    expect(parseSecurityReport(JSON.stringify({ bitLocker: { total: 1, protected: 4 } })).bitLocker).toEqual({
      available: true,
      protected: 1,
      total: 1
    });
  });
});

// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { resetAdminCache } from '../shared/privileges.js';

/**
 * DNS and service startup type used to answer success from the exit code alone,
 * and `netsh` / `sc.exe` exit 0 even when Windows refuses the change. These
 * tests prove the route now reads the value back: a match is 200, a different
 * value is 500 with the key, never with the OS text.
 *
 * Every command is stubbed: no DNS server, no service and no UAC are touched.
 */

const control = vi.hoisted(() => ({
  /** Servers the interface reports after the change. */
  dns: '1.1.1.1',
  /** `Get-NetIPInterface` answer: Enabled means DNS comes from DHCP. */
  dhcp: 'Enabled',
  /** Start type the service reports after the change. */
  startType: 'Manual',
  /** Every command the route ran, as `file args...`. */
  calls: [] as string[]
}));

vi.mock('child_process', () => {
  const run = (file: string, args: string[], _options: unknown, callback: (...values: unknown[]) => void) => {
    const command = String(file);
    const list = Array.isArray(args) ? args : [];
    control.calls.push([command, ...list].join(' '));
    const commandAt = list.indexOf('-Command');
    const script = commandAt !== -1 ? String(list[commandAt + 1] ?? '') : '';

    let stdout = 'ok';
    if (command.includes('whoami')) {
      // Elevated token: the helper runs the command directly, without UAC.
      stdout = 'S-1-16-12288';
    } else if (script.includes('Get-NetAdapter')) {
      stdout = 'Ethernet';
    } else if (script.includes('Get-DnsClientServerAddress')) {
      stdout = control.dns;
    } else if (script.includes('Get-NetIPInterface')) {
      stdout = control.dhcp;
    } else if (script.includes('Get-Service')) {
      stdout = control.startType;
    }

    // `promisify` has no custom handler here, so the result is one value: the
    // commands that care read `stdout` from this object.
    return callback(null, { stdout, stderr: '' });
  };

  return { exec: run, execFile: run };
});

const TOKEN = 'dns-service-token';
const COOKIE = `nexus_session=${TOKEN}`;

let server: Server | undefined;
let base = '';

async function post(path: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
    body: JSON.stringify(body)
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body: payload };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  process.env.NEXUS_API_TOKEN = TOKEN;

  const { createApp } = await import('../../server');
  const app = await createApp();

  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server!.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
});

beforeEach(() => {
  control.dns = '1.1.1.1';
  control.dhcp = 'Enabled';
  control.startType = 'Manual';
  control.calls.length = 0;
  resetAdminCache();
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe('DNS: la respuesta sigue el valor releído', () => {
  it('responde 200 cuando la interfaz tiene los servidores pedidos', async () => {
    const { status, body } = await post('/api/system/dns/set', { primary: '1.1.1.1' });

    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, messageKey: 'dnsSetDone' });
  });

  it('responde 500 con la clave cuando la interfaz quedó con otros servidores', async () => {
    control.dns = '9.9.9.9';

    const { status, body } = await post('/api/system/dns/set', { primary: '1.1.1.1' });

    expect(status).toBe(500);
    expect(body).toEqual({
      success: false,
      messageKey: 'hostDnsNotApplied',
      messageParams: { iface: 'Ethernet' }
    });
  });

  it('responde 200 al volver a DHCP si la interfaz quedó automática', async () => {
    const { status, body } = await post('/api/system/dns/set', { primary: '', secondary: '' });

    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, messageKey: 'dnsResetDone' });
  });

  it('responde 500 al volver a DHCP si la interfaz no quedó automática', async () => {
    control.dhcp = 'Disabled';

    const { status, body } = await post('/api/system/dns/set', { primary: '', secondary: '' });

    expect(status).toBe(500);
    expect(body).toEqual({
      success: false,
      messageKey: 'hostDnsNotApplied',
      messageParams: { iface: 'Ethernet' }
    });
  });
});

describe('DNS: una dirección inválida no llega a la interfaz', () => {
  it('rechaza un primary que no es dirección IP, sin correr ningún comando', async () => {
    const { status, body } = await post('/api/system/dns/set', { primary: 'not-an-ip' });

    expect(status).toBe(400);
    expect(body).toEqual({
      success: false,
      messageKey: 'hostDnsInvalidAddress',
      messageParams: { address: 'not-an-ip' },
      message: 'Invalid DNS address: not-an-ip. Use an IPv4 or IPv6 address.'
    });
    // Nothing ran: no Get-NetAdapter and no netsh.
    expect(control.calls).toEqual([]);
  });

  it('rechaza un secondary inválido aunque el primary sea válido', async () => {
    const { status, body } = await post('/api/system/dns/set', {
      primary: '1.1.1.1',
      secondary: '1.1.1'
    });

    expect(status).toBe(400);
    expect(body).toMatchObject({
      messageKey: 'hostDnsInvalidAddress',
      messageParams: { address: '1.1.1' }
    });
    expect(control.calls).toEqual([]);
  });

  it('acepta una dirección IPv6', async () => {
    control.dns = '2606:4700:4700::1111';

    const { status, body } = await post('/api/system/dns/set', {
      primary: '2606:4700:4700::1111'
    });

    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, messageKey: 'dnsSetDone' });
  });
});

describe('Tipo de inicio de servicio: la respuesta sigue el valor releído', () => {
  it('manda a sc.exe el valor que acepta y responde 200 cuando coincide', async () => {
    control.startType = 'Manual';
    const manual = await post('/api/system/win-services/set', { name: 'Spooler', startupType: 'Manual' });

    control.startType = 'Automatic';
    const automatic = await post('/api/system/win-services/set', { name: 'Spooler', startupType: 'Automatic' });

    expect(manual.status).toBe(200);
    expect(manual.body).toMatchObject({ success: true, messageKey: 'hostServiceUpdated' });
    expect(automatic.status).toBe(200);

    // `sc config` rejects "manual" and "automatic"; it takes demand and auto.
    expect(control.calls.some((call) => call.includes('config Spooler start=demand'))).toBe(true);
    expect(control.calls.some((call) => call.includes('config Spooler start=auto'))).toBe(true);
  });

  it('responde 200 cuando el servicio quedó como AutomaticDelayedStart', async () => {
    control.startType = 'AutomaticDelayedStart';

    const { status, body } = await post('/api/system/win-services/set', {
      name: 'Spooler',
      startupType: 'Automatic'
    });

    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, messageKey: 'hostServiceUpdated' });
  });

  it('responde 500 con la clave cuando el servicio conservó otro tipo', async () => {
    control.startType = 'Disabled';

    const { status, body } = await post('/api/system/win-services/set', {
      name: 'Spooler',
      startupType: 'Manual'
    });

    expect(status).toBe(500);
    expect(body).toEqual({
      success: false,
      messageKey: 'hostServiceStartNotApplied',
      messageParams: { name: 'Spooler' }
    });
  });
});

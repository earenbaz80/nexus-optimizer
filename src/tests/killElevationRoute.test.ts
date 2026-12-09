// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { responseText } from '../shared/hostMessages';
import { TRANSLATIONS } from '../i18n/translations';

/**
 * The kill route must send the elevation *key* inside the sentence, not the
 * English text of the helper error. The OS is stubbed: taskkill is denied, the
 * UAC launcher answers 1223, and the route must wrap the reason as
 * `{ key: 'hostElevationCanceled' }`.
 */

vi.mock('child_process', () => {
  const run = (...args: unknown[]) => {
    const command = String(args[0] ?? '');
    const callArgs = Array.isArray(args[1]) ? (args[1] as string[]) : [];
    const callback = args[args.length - 1] as
      | ((error: Error | null, stdout: unknown, stderr?: string) => void)
      | undefined;

    const reply = (error: Error | null, stdout = '', stderr = '') => {
      if (typeof callback === 'function') callback(error, { stdout, stderr }, stderr);
    };

    if (command.includes('whoami')) return reply(null, 'S-1-16-8192');
    if (command.includes('tasklist')) {
      return reply(null, '"notepad.exe","4242","Console","1","12.345 K"');
    }
    if (command.includes('taskkill')) {
      const denied = new Error('Command failed: taskkill.exe /PID 4242 /F') as Error & { stderr?: string };
      denied.stderr = 'ERROR: Access is denied.';
      return reply(denied);
    }
    if (command.includes('powershell') && callArgs.includes('-Command')) {
      const canceled = new Error(
        'Command failed: powershell.exe -Command Start-Process (The operation was canceled by the user.)'
      ) as Error & { stdout?: string };
      canceled.stdout = 'The operation was canceled by the user.';
      return reply(canceled);
    }
    return reply(null, 'stub-output');
  };

  return { exec: run, execFile: run };
});

const TOKEN = 'kill-route-token';
const COOKIE = `nexus_session=${TOKEN}`;

let server: Server | undefined;
let base = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  process.env.NEXUS_API_TOKEN = TOKEN;

  const { createApp } = await import('../../server');
  const app = await createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server!.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe('POST /api/system/process/kill con UAC cancelado', () => {
  it('devuelve la clave anidada en vez del texto del helper', async () => {
    const res = await fetch(`${base}/api/system/process/kill`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
      body: JSON.stringify({ pid: 4242 })
    });

    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.messageKey).toBe('hostKillError');
    expect(body.messageParams.message).toEqual({ key: 'hostElevationCanceled' });
    expect(JSON.stringify(body.messageParams)).not.toContain('canceled by the user');
  });

  it('el texto final traduce la clave de elevación', async () => {
    const res = await fetch(`${base}/api/system/process/kill`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
      body: JSON.stringify({ pid: 4242 })
    });

    const body = await res.json();
    const text = responseText(body, (key) => TRANSLATIONS.fr[key] ?? key, 'fallback');

    expect(text).toContain(TRANSLATIONS.fr.hostElevationCanceled);
    expect(text).not.toContain('canceled by the user');
  });
});

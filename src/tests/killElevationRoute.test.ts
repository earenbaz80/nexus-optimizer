// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { responseText } from '../shared/hostMessages';
import { resetAdminCache } from '../shared/privileges.js';
import { TRANSLATIONS } from '../i18n/translations';

/**
 * The kill route must send the elevation *key* inside the sentence, not the
 * English text of the helper error. The OS is stubbed: taskkill is denied, and
 * the UAC launcher either answers 1223 (canceled) or finishes with the same
 * "Access is denied" from the elevated run. Both must arrive as keys.
 */

/** What the stubbed UAC launcher does. Set per test. */
const control = vi.hoisted(() => ({
  launcher: 'canceled' as 'canceled' | 'denied',
  admin: false,
  // Another consent window is already on screen.
  promptOpen: false,
  // How many times the UAC launcher ran.
  launched: 0,
}));

vi.mock('child_process', async () => {
  const fs = await import('node:fs');

  const run = (...args: unknown[]) => {
    const command = String(args[0] ?? '');
    const callArgs = Array.isArray(args[1]) ? (args[1] as string[]) : [];
    const callback = args[args.length - 1] as
      | ((error: Error | null, stdout: unknown, stderr?: string) => void)
      | undefined;

    const reply = (error: Error | null, stdout = '', stderr = '') => {
      if (typeof callback === 'function') callback(error, { stdout, stderr }, stderr);
    };

    if (command.includes('whoami')) return reply(null, control.admin ? 'S-1-16-12288' : 'S-1-16-8192');
    if (command.includes('tasklist')) {
      const consent = control.promptOpen ? '\r\n"consent.exe","900","Console","1","12.345 K"' : '';
      return reply(null, `"notepad.exe","4242","Console","1","12.345 K"${consent}`);
    }
    if (command.includes('taskkill')) {
      const denied = new Error('Command failed: taskkill.exe /PID 4242 /F') as Error & { stderr?: string };
      denied.stderr = 'ERROR: Access is denied.';
      return reply(denied);
    }
    if (command.includes('powershell') && callArgs.includes('-Command')) {
      if (control.launcher === 'denied') {
        // The elevated run finished, but Windows still denied the action:
        // the wrapper writes its output and exit code to temp files.
        const inner = /-File','([^']+)'/.exec(callArgs.join(' '))?.[1];
        if (inner) {
          const dir = inner.replace(/[\\/][^\\/]+$/, '');
          fs.writeFileSync(`${dir}/out.txt`, 'ERROR: Access is denied.\r\n', 'utf8');
          fs.writeFileSync(`${dir}/code.txt`, '5', 'utf8');
        }
        return reply(null, '');
      }
      control.launched += 1;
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

const kill = () =>
  fetch(`${base}/api/system/process/kill`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
    body: JSON.stringify({ pid: 4242 })
  });

describe('POST /api/system/process/kill con UAC cancelado', () => {
  it('devuelve la clave anidada en vez del texto del helper', async () => {
    const res = await kill();
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.messageKey).toBe('hostKillError');
    expect(body.messageParams.message).toEqual({ key: 'hostElevationCanceled' });
    expect(JSON.stringify(body.messageParams)).not.toContain('canceled by the user');
  });

  it('el texto final traduce la clave de elevación', async () => {
    const res = await kill();
    const body = await res.json();
    const text = responseText(body, (key) => TRANSLATIONS.fr[key] ?? key, 'fallback');

    expect(text).toContain(TRANSLATIONS.fr.hostElevationCanceled);
    expect(text).not.toContain('canceled by the user');
  });
});

describe('POST /api/system/process/kill con un aviso de permisos ya abierto', () => {
  it('no lanza otro aviso y devuelve la clave del aviso abierto', async () => {
    control.promptOpen = true;
    control.launched = 0;
    try {
      const res = await kill();
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.messageParams.message).toEqual({ key: 'hostElevationPromptBusy' });
      expect(control.launched).toBe(0);
    } finally {
      control.promptOpen = false;
    }
  });
});

describe('POST /api/system/process/kill con UAC aprobado y "Access is denied"', () => {
  it('devuelve la clave de denegación en vez del texto del sistema', async () => {
    control.launcher = 'denied';
    try {
      const res = await kill();
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.success).toBe(false);
      expect(body.messageKey).toBe('hostKillError');
      expect(body.messageParams.message).toEqual({ key: 'hostElevationDenied' });
      expect(JSON.stringify(body)).not.toContain('Access is denied');
    } finally {
      control.launcher = 'canceled';
    }
  });

  it('el texto final traduce la denegación, no el texto en inglés', async () => {
    control.launcher = 'denied';
    try {
      const res = await kill();
      const body = await res.json();
      const text = responseText(body, (key) => TRANSLATIONS.fr[key] ?? key, 'fallback');

      expect(text).toContain(TRANSLATIONS.fr.hostElevationDenied);
      expect(text).not.toContain('Access is denied');
    } finally {
      control.launcher = 'canceled';
    }
  });
});

describe('POST /api/system/process/kill con la app ya elevada', () => {
  it('devuelve la clave de denegación sin abrir UAC', async () => {
    control.admin = true;
    resetAdminCache();
    try {
      const res = await kill();
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.messageKey).toBe('hostKillError');
      expect(body.messageParams.message).toEqual({ key: 'hostElevationDenied' });
      expect(JSON.stringify(body)).not.toContain('Access is denied');
    } finally {
      control.admin = false;
      resetAdminCache();
    }
  });
});

// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';

/**
 * `POST /api/system/clean` with the `event-log` target: the real Express route
 * and the real clean engine, with the OS commands stubbed. The route must pass
 * the allowlisted target to the engine and answer what the engine measured.
 */

const state = vi.hoisted(() => ({ eventLogCalls: 0 }));

vi.mock('child_process', () => {
  const stub = (...args: unknown[]) => {
    const command = String(args[0] ?? '');
    const commandArgs = Array.isArray(args[1]) ? (args[1] as string[]) : [];
    const encodedAt = commandArgs.indexOf('-EncodedCommand');
    const script =
      encodedAt !== -1 && commandArgs[encodedAt + 1]
        ? Buffer.from(commandArgs[encodedAt + 1], 'base64').toString('utf16le')
        : '';
    let stdout = 'stub-output';
    if (script.includes('wevtutil.exe cl')) {
      state.eventLogCalls += 1;
      stdout = JSON.stringify({
        cleared: [
          { log: 'Application', freed: 1024 * 1024 },
          { log: 'System', freed: 1024 * 1024 }
        ],
        failed: []
      });
    } else if (command.includes('whoami') && commandArgs.includes('/groups')) {
      // Elevated token: the clean does not raise UAC in this test.
      stdout = 'Mandatory Label\\High Mandatory Level S-1-16-12288';
    }
    const callback = args[args.length - 1];
    if (typeof callback === 'function') {
      (callback as (error: Error | null, result: unknown) => void)(null, {
        stdout,
        stderr: ''
      });
    }
  };
  return { exec: stub, execFile: stub };
});

const TOKEN = 'clean-route-token';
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
  delete process.env.NEXUS_API_TOKEN;
});

describe('ruta /api/system/clean con event-log', () => {
  it('acepta el objetivo event-log y devuelve los MB medidos por el motor', async () => {
    const res = await fetch(base + '/api/system/clean', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: base,
        cookie: COOKIE
      },
      body: JSON.stringify({ targets: ['event-log'] })
    });

    expect(res.status).toBe(200);
    const payload = (await res.json()) as {
      success?: boolean;
      freedMb?: number;
      details?: string[];
      parts?: Array<{ target: string; success: boolean; freedMb: number }>;
    };
    expect(state.eventLogCalls).toBe(1);
    expect(payload.success).toBe(true);
    expect(payload.freedMb).toBe(2);
    expect(payload.parts).toEqual([{ target: 'event-log', success: true, freedMb: 2 }]);
    expect(payload.details?.join(' ')).toContain('Application, System');
  });
});

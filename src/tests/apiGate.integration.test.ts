// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { TWEAKS } from '../shared/tweaks.js';
import { PRESETS } from '../shared/presets.js';
import { COMMAND_IDS } from '../shared/commandCatalog.js';

/**
 * Freezes the origin/CSRF/session gate closed over every mutating route.
 *
 * The real Express app is mounted on an ephemeral loopback port and walked route
 * by route, so a new POST/PUT/DELETE/PATCH shows up here without editing a list.
 *
 * Every system command the handlers would run is stubbed: this suite must never
 * kill a process, edit the registry or delete a file on the machine running it.
 */

const STUB_STDOUT = 'stub-output';

/** Set by one test: the verification read fails while the command still runs. */
const stubState = vi.hoisted(() => ({ failReads: false }));

/**
 * `powercfg /list` is the one call whose output the handler parses before it
 * answers, so the stub feeds it a real-looking scheme list instead of the
 * generic text. Without it the power-plan route would answer 409 (no matching
 * scheme) and look like a gate failure.
 */
const STUB_POWERCFG_LIST = [
  'Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced) *',
  'Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance)',
  'Power Scheme GUID: a1841308-3541-4fab-bc81-f71556f20b4a  (Power saver)'
].join('\n');

/**
 * `tasklist /FO CSV` output the kill route parses to decide whether the PID is
 * real and protected. Generic text is not a process name, so the route would
 * answer 404 and the gate check would never see its 200.
 */
const STUB_TASKLIST = '"notepad.exe","2147483000","Console","1","12.345 K"';

vi.mock('child_process', () => {
  // promisify() wraps exec/execFile and appends its callback last.
  const stub = (...args: unknown[]) => {
    const command = String(args[0] ?? '');
    const commandArgs = Array.isArray(args[1]) ? (args[1] as string[]) : [];
    // These three routes read their own result back after the change, so the
    // stub has to answer the verification step, not just the command. The
    // script travels as base64 UTF-16LE in -EncodedCommand.
    const encodedAt = commandArgs.indexOf('-EncodedCommand');
    const commandAt = commandArgs.indexOf('-Command');
    const script = encodedAt !== -1 && commandArgs[encodedAt + 1]
      ? Buffer.from(commandArgs[encodedAt + 1], 'base64').toString('utf16le')
      : commandAt !== -1
        ? String(commandArgs[commandAt + 1] ?? '')
        : '';
    const stdout = command.includes('powercfg') && commandArgs.includes('/list')
      ? STUB_POWERCFG_LIST
      : command.includes('tasklist')
        ? STUB_TASKLIST
        : script.includes('Remove-AppxPackage')
          ? 'REMOVED'
          : script.includes('WindowsOptionalFeature')
            ? 'Disabled'
            : script.includes('Get-NetTCPSetting')
              ? 'Normal'
              : script.includes('Get-DnsClientServerAddress')
                ? '1.1.1.1'
                : script.includes('Get-NetIPInterface')
                  ? 'Enabled'
                  : script.includes('Get-Service')
                    ? 'Manual'
                    : script.includes('Get-PnpDevice')
                      ? stubState.failReads
                        ? JSON.stringify({ list: [], error: 'stub read failure' })
                        : JSON.stringify({ list: ['PCI\\VEN_1234&DEV_5678'], error: '' })
                      : script.includes('Get-ScheduledTask')
                        ? JSON.stringify({ list: ['Disabled'], error: '' })
                        : command.includes('winget') && commandArgs.includes('list')
                          ? 'Google.Chrome  Google.Chrome  1.0.0  1.0.0'
                          : 'stub-output';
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

vi.mock('../shared/systemScanner.js', () => ({
  getRealInstalledApps: async () => [],
  getRealDrivers: async () => [],
  getRealRegistryIssues: async () => [],
  getRealStartupItems: async () => [],
  executeRealUninstall: async () => ({ success: false, message: 'stub' }),
  executeFixRegistryItem: async () => ({ success: false, message: 'stub' }),
  executeToggleStartupItem: async () => ({ success: false, message: 'stub' }),
  executeDeepSystemClean: async () => ({ success: false, message: 'stub' })
}));

const TOKEN = 'integration-test-token';
const COOKIE = `nexus_session=${TOKEN}`;
const FOREIGN_ORIGIN = 'http://127.0.0.1:1';

/**
 * Bodies the handlers accept. A route that validates its input answers 400 to an
 * empty body, which would hide whether the gate let it through, so each one gets
 * a payload it accepts. With the OS stubbed above none of them does anything.
 */
const MUTATION_PAYLOADS: Record<string, unknown> = {
  '/api/system/apps/install': { wingetId: 'Google.Chrome' },
  '/api/system/app-update/download': { version: '0.0.0' },
  '/api/system/app-update/install': { version: '0.0.0' },
  '/api/system/appx/remove': { packageFullName: 'Microsoft.NexusTest_1.0.0.0_x64__test' },
  '/api/system/clean': { targets: [] },
  '/api/system/dns/set': { primary: '1.1.1.1' },
  '/api/system/exec': { commandId: COMMAND_IDS[0] },
  '/api/system/features/toggle': { featureName: 'Nexus.Test', enable: false },
  '/api/system/power-plan': { profile: 'balanced' },
  '/api/system/presets/apply': { presetId: PRESETS[0].id },
  '/api/system/process/kill': { pid: 2147483000 },
  '/api/system/scheduled-tasks/disable': { taskName: 'NexusTest', taskPath: '\\' },
  '/api/system/tweaks/apply': { tweakId: TWEAKS[0].id },
  '/api/system/win-services/set': { name: 'Spooler', startupType: 'Manual' }
};

interface Route {
  method: string;
  path: string;
}

let server: Server | undefined;
let base = '';
let routes: Route[] = [];

/**
 * Every route the app registered with a state-changing verb. Reads the router
 * itself instead of a hand-written list, so an added route cannot skip the gate.
 */
function collectMutatingRoutes(app: unknown): Route[] {
  const stack = ((app as { _router?: { stack?: unknown[] } })._router?.stack ?? []) as {
    route?: { path: string; methods?: Record<string, boolean> };
  }[];

  const byPath = new Map<string, Set<string>>();
  for (const layer of stack) {
    const route = layer.route;
    if (!route) continue;
    for (const method of Object.keys(route.methods ?? {})) {
      const verb = method.toUpperCase();
      if (verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS') continue;
      if (!byPath.has(route.path)) byPath.set(route.path, new Set());
      byPath.get(route.path)!.add(verb);
    }
  }

  const collected: Route[] = [];
  for (const [path, methods] of byPath) {
    for (const method of methods) collected.push({ method, path });
  }
  return collected.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

async function call(
  route: Route,
  headers: Record<string, string>,
  body: unknown = {}
): Promise<{ status: number; code?: string; allowOrigin: string | null }> {
  const res = await fetch(base + route.path, {
    method: route.method,
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  const payload = (await res.json().catch(() => ({}))) as { code?: string };
  return {
    status: res.status,
    code: payload.code,
    allowOrigin: res.headers.get('access-control-allow-origin')
  };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  process.env.NEXUS_API_TOKEN = TOKEN;

  const { createApp } = await import('../../server');
  const app = await createApp();

  routes = collectMutatingRoutes(app);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server!.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

describe('gate de origen y sesión sobre todas las rutas mutantes', () => {
  it('enumera las rutas mutantes del router', () => {
    // Si cambia cómo se enumeran, esto falla antes de que el resto pase sin
    // haber recorrido nada.
    expect(routes.length).toBeGreaterThanOrEqual(15);
    expect(routes.some((r) => r.path === '/api/system/process/kill')).toBe(true);
    expect(routes.some((r) => r.path === '/api/system/presets/apply')).toBe(true);
  });

  it('mantiene el sistema operativo fuera de juego (stubs activos)', async () => {
    const scanner = await import('../shared/systemScanner.js');
    await expect(scanner.executeDeepSystemClean([])).resolves.toEqual({
      success: false,
      message: 'stub'
    });

    const childProcess = await import('child_process');
    const stdout = await new Promise<string>((resolve, reject) => {
      childProcess.execFile('nexus-test', [], (error, result) => {
        if (error) reject(error);
        else resolve((result as unknown as { stdout: string }).stdout);
      });
    });
    expect(stdout).toBe(STUB_STDOUT);
  });

  it('responde 403 NEXUS_ORIGIN_REQUIRED en todas, con Origin ajeno', async () => {
    const wrong: string[] = [];
    for (const route of routes) {
      const { status, code } = await call(route, { origin: FOREIGN_ORIGIN, cookie: COOKIE });
      if (status !== 403 || code !== 'NEXUS_ORIGIN_REQUIRED') {
        wrong.push(`${route.method} ${route.path} -> ${status} ${code ?? ''}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('responde 403 también con Origin ajeno y sin cookie', async () => {
    const wrong: string[] = [];
    for (const route of routes) {
      const { status, code } = await call(route, { origin: FOREIGN_ORIGIN });
      if (status !== 403 || code !== 'NEXUS_ORIGIN_REQUIRED') {
        wrong.push(`${route.method} ${route.path} -> ${status} ${code ?? ''}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('responde 401 NEXUS_AUTH_REQUIRED en todas, desde el origen propio y sin cookie', async () => {
    const wrong: string[] = [];
    for (const route of routes) {
      const { status, code } = await call(route, { origin: base });
      if (status !== 401 || code !== 'NEXUS_AUTH_REQUIRED') {
        wrong.push(`${route.method} ${route.path} -> ${status} ${code ?? ''}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('informa «no verificado» cuando la relectura falla, no un fallo', async () => {
    stubState.failReads = true;
    try {
      const res = await fetch(base + '/api/system/drivers/scan', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
        body: '{}'
      });
      const payload = (await res.json()) as { success?: boolean; verified?: boolean; messageKey?: string };

      // pnputil ran; only the read of the device list failed.
      expect(res.status).toBe(200);
      expect(payload).toMatchObject({ success: true, verified: false, messageKey: 'hostScanNotVerified' });
    } finally {
      stubState.failReads = false;
    }
  });

  it('responde 200 en todas con cookie y origen propio', async () => {
    const failures: string[] = [];
    const statuses: string[] = [];

    for (const route of routes) {
      const body = MUTATION_PAYLOADS[route.path] ?? {};
      const { status, allowOrigin } = await call(route, { origin: base, cookie: COOKIE }, body);
      statuses.push(`${route.method.padEnd(6)} ${route.path} -> ${status}`);
      if (status !== 200) {
        failures.push(
          `${route.method} ${route.path} -> ${status} (si valida la entrada, agregá su payload en MUTATION_PAYLOADS)`
        );
      }
      if (allowOrigin !== base) {
        failures.push(`${route.method} ${route.path} sin Access-Control-Allow-Origin propio`);
      }
    }

    console.log('estado por ruta con origen propio + cookie:\n' + statuses.join('\n'));
    expect(failures).toEqual([]);
  });
});

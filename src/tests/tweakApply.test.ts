// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { TWEAKS } from '../shared/tweaks.js';
import { outcomeText } from '../shared/hostMessages';
import { TRANSLATIONS } from '../i18n/translations';

/**
 * /api/system/tweaks/apply used to answer `success: true` even when a service or
 * a script failed. These tests mount the real app with the OS stubbed and check
 * that the response follows what actually ran.
 *
 * The stub never touches the machine: `executeFixRegistryItem` and friends are
 * not involved here, and every exec goes through the fake below.
 */

const control = vi.hoisted(() => ({
  failBin: null as string | null,
  failMessage: 'El servicio especificado no existe.',
  failKey: null as string | null
}));

vi.mock('child_process', () => {
  const stub = (...args: unknown[]) => {
    const callback = args[args.length - 1] as (error: Error | null, result?: unknown) => void;
    const bin = String(args[0] ?? '');
    if (typeof callback !== 'function') return;
    if (control.failBin && bin === control.failBin) {
      const err = new Error(control.failMessage) as Error & { messageKey?: string };
      if (control.failKey) err.messageKey = control.failKey;
      callback(err);
      return;
    }
    callback(null, { stdout: 'stub-output', stderr: '' });
  };
  return { exec: stub, execFile: stub };
});

const TOKEN = 'tweak-apply-token';
const COOKIE = `nexus_session=${TOKEN}`;

/** Registry entry + a service, so one step can fail while the other succeeds. */
const MIXED_TWEAK = TWEAKS.find((tweak) => (tweak as { services?: unknown[] }).services?.length);
const REGISTRY_TWEAK = TWEAKS.find((tweak) => (tweak as { entries?: unknown[] }).entries?.length);
/** Runs a script instead of touching the registry directly. */
const SCRIPT_TWEAK = TWEAKS.find((tweak) => Boolean((tweak as { applyScript?: unknown }).applyScript));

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

beforeEach(() => {
  control.failBin = null;
  control.failKey = null;
});

async function applyTweak(tweakId: string, action: 'apply' | 'undo' = 'apply') {
  const res = await fetch(base + '/api/system/tweaks/apply', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
    body: JSON.stringify({ tweakId, action }),
  });
  return {
    status: res.status,
    body: (await res.json()) as {
      success: boolean;
      messageKey?: string;
      messageParams?: Record<string, string | number>;
      appliedKeys: Array<{ key?: string; params?: Record<string, string | number>; text?: string }>;
      failedKeys: Array<{
        key?: string;
        params?: Record<string, string | number>;
        text?: string;
        error: string;
        errorKey?: string;
        errorParams?: Record<string, string | number>;
      }>;
    },
  };
}

async function applyPreset(presetId: string) {
  const res = await fetch(base + '/api/system/presets/apply', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, cookie: COOKIE },
    body: JSON.stringify({ presetId }),
  });
  return {
    status: res.status,
    body: (await res.json()) as {
      success: boolean;
      messageKey?: string;
      messageParams?: Record<string, string | number>;
      appliedKeys: Array<{ key?: string; params?: Record<string, string | number>; text?: string }>;
      failedKeys: Array<{
        key?: string;
        params?: Record<string, string | number>;
        text?: string;
        error: string;
        errorKey?: string;
        errorParams?: Record<string, string | number>;
      }>;
    },
  };
}

/** The toast shows the text of the active language, never the raw key. */
const fr = (key: string) => TRANSLATIONS.fr[key] ?? key;

describe('/api/system/tweaks/apply', () => {
  it('el catálogo tiene un tweak con registro y servicio para el caso mixto', () => {
    expect(MIXED_TWEAK).toBeDefined();
    expect(REGISTRY_TWEAK).toBeDefined();
  });

  it('responde success:true cuando todos los pasos corren', async () => {
    const { status, body } = await applyTweak(MIXED_TWEAK!.id);

    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.messageKey).toBe('hostTweakApplied');
    expect(body.failedKeys).toEqual([]);
    expect(body.appliedKeys.length).toBeGreaterThan(0);
  });

  it('responde success:false cuando falla un servicio, y lo nombra', async () => {
    control.failBin = 'sc.exe';

    const { status, body } = await applyTweak(MIXED_TWEAK!.id);

    expect(status).toBe(200);
    expect(body.success).toBe(false);
    expect(body.failedKeys).toHaveLength(1);
    expect(body.failedKeys[0].key).toBe('hostServiceStep');
    expect(body.failedKeys[0].error).toContain(control.failMessage);
    // El registro sí se aplicó: no se miente en ninguna dirección.
    expect(body.appliedKeys.some((step) => step.key === 'hostRegistrySet')).toBe(true);
    expect(body.messageKey).toBe('hostTweakFailed');
  });

  it('responde success:false cuando falla un script', async () => {
    expect(SCRIPT_TWEAK).toBeDefined();
    control.failBin = 'powershell.exe';
    control.failMessage = 'El comando terminó con código 1';

    const { body } = await applyTweak(SCRIPT_TWEAK!.id);

    expect(body.success).toBe(false);
    expect(body.failedKeys.map((step) => step.key).join(' ')).toContain('hostScriptStep');
    control.failMessage = 'El servicio especificado no existe.';
  });

  it('responde success:false cuando falla el registro', async () => {
    // Not a permission message on purpose: this suite must never reach the
    // elevation path, which would open a real UAC prompt on the host.
    control.failBin = 'reg.exe';
    control.failMessage = 'No se encuentra la clave del Registro especificada.';

    const { body } = await applyTweak(REGISTRY_TWEAK!.id);

    expect(body.success).toBe(false);
    expect(body.failedKeys.map((step) => step.key).join(' ')).toContain('hostRegistrySet');
    control.failMessage = 'El servicio especificado no existe.';
  });

  it('traduce al toast la elevación cancelada de un paso del tweak', async () => {
    control.failBin = 'sc.exe';
    control.failKey = 'hostElevationCanceled';

    const { body } = await applyTweak(MIXED_TWEAK!.id);

    expect(body.success).toBe(false);
    expect(body.failedKeys[0].key).toBe('hostServiceStep');
    expect(body.failedKeys[0].error).toBe('');
    expect(body.failedKeys[0].errorKey).toBe('hostElevationCanceled');

    const toast = outcomeText(body, fr) || '';
    expect(toast).toContain(TRANSLATIONS.fr.hostElevationCanceled);
    expect(toast).not.toContain('hostElevationCanceled');
  });
});

describe('/api/system/presets/apply', () => {
  it('traduce al toast la elevación cancelada de un paso del preset', async () => {
    control.failBin = 'reg.exe';
    control.failKey = 'hostElevationCanceled';

    const { body } = await applyPreset('standard');

    expect(body.success).toBe(false);
    expect(body.failedKeys.length).toBeGreaterThan(0);
    expect(body.failedKeys[0].errorKey).toBe('hostElevationCanceled');

    const toast = outcomeText(body, fr) || '';
    expect(toast).toContain(TRANSLATIONS.fr.hostElevationCanceled);
    expect(toast).not.toContain('hostElevationCanceled');
  });
});

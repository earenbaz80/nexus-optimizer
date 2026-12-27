// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { registerUpdaterRoutes, type UpdaterContext, type UpdaterRouteDeps } from '../../server/updater.js';
import { expectedInstallerName } from '../shared/appUpdater.js';

const tempDirs: string[] = [];
const servers: Server[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const sha256 = (value: Buffer) => createHash('sha256').update(value).digest('hex');

const VERSION = '1.2.0';
const INSTALLER_NAME = expectedInstallerName(VERSION) as string;
const INSTALLER_BYTES = Buffer.from('verified installer payload for route test');
const INSTALLER_URL = `https://github.com/earenbaz80/nexus-optimizer/releases/download/v${VERSION}/${INSTALLER_NAME}`;
const CHECKSUM_URL = `https://github.com/earenbaz80/nexus-optimizer/releases/download/v${VERSION}/SHA256SUMS.txt`;

function releaseFetch(): ReturnType<typeof vi.fn> {
  return vi.fn(async (url: string) => {
    if (url.includes('/releases/latest')) {
      return new Response(
        JSON.stringify({
          tag_name: `v${VERSION}`,
          html_url: `https://github.com/earenbaz80/nexus-optimizer/releases/tag/v${VERSION}`,
          assets: [
            { name: INSTALLER_NAME, size: INSTALLER_BYTES.length, browser_download_url: INSTALLER_URL },
            { name: 'SHA256SUMS.txt', size: 128, browser_download_url: CHECKSUM_URL }
          ]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url === CHECKSUM_URL) {
      return new Response(`${sha256(INSTALLER_BYTES)}  ${INSTALLER_NAME}\n`, { status: 200 });
    }
    if (url === INSTALLER_URL) {
      return new Response(new Uint8Array(INSTALLER_BYTES), { status: 200 });
    }
    return new Response('', { status: 404 });
  });
}

async function mount(deps: UpdaterRouteDeps): Promise<string> {
  const app = express();
  app.use(express.json());
  registerUpdaterRoutes(app, deps);
  const server = app.listen(0, '127.0.0.1');
  servers.push(server);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function context(overrides: Partial<UpdaterContext> = {}): UpdaterContext {
  return { version: '1.0.0', packaged: true, portable: false, platform: 'win32', ...overrides };
}

async function post(base: string, route: string, body: unknown = {}) {
  const res = await fetch(base + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

function newDestination(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-updater-routes-'));
  tempDirs.push(dir);
  return dir;
}

describe('rutas del actualizador', () => {
  it('consulta, descarga, verifica y lanza el instalador', async () => {
    const destinationDir = newDestination();
    const launch = vi.fn(async () => ({ success: true }));
    const onBeforeQuit = vi.fn();
    const fetchImpl = releaseFetch();
    const base = await mount({
      getContext: () => context(),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      destinationDir,
      launch,
      onBeforeQuit,
      quitDelayMs: 0
    });

    const check = await fetch(base + '/api/system/app-update');
    expect(check.status).toBe(200);
    await expect(check.json()).resolves.toMatchObject({
      success: true,
      supported: true,
      available: true,
      installable: true,
      currentVersion: '1.0.0',
      latestVersion: VERSION
    });

    const installEarly = await post(base, '/api/system/app-update/install', { version: VERSION });
    expect(installEarly.body).toMatchObject({ success: false, errorKey: 'updaterNothingDownloaded' });

    const mismatch = await post(base, '/api/system/app-update/download', { version: '1.3.0' });
    expect(mismatch.body).toMatchObject({ success: false, errorKey: 'updaterVersionMismatch' });

    const download = await post(base, '/api/system/app-update/download', { version: VERSION });
    expect(download.status).toBe(200);
    expect(download.body).toMatchObject({
      success: true,
      version: VERSION,
      fileName: INSTALLER_NAME,
      sha256: sha256(INSTALLER_BYTES)
    });
    expect(download.body).not.toHaveProperty('filePath');
    const savedPath = path.join(destinationDir, INSTALLER_NAME);
    expect(fs.readFileSync(savedPath)).toEqual(INSTALLER_BYTES);

    const install = await post(base, '/api/system/app-update/install', { version: VERSION });
    expect(install.body).toEqual({ success: true, version: VERSION, launched: true });
    expect(launch).toHaveBeenCalledWith(savedPath);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onBeforeQuit).toHaveBeenCalledTimes(1);

    const again = await post(base, '/api/system/app-update/install', { version: VERSION });
    expect(again.body).toMatchObject({ success: false, errorKey: 'updaterNothingDownloaded' });
  });

  it('no instala si el archivo cambió después de la descarga', async () => {
    const destinationDir = newDestination();
    const launch = vi.fn(async () => ({ success: true }));
    const base = await mount({
      getContext: () => context(),
      fetchImpl: releaseFetch() as unknown as typeof fetch,
      destinationDir,
      launch
    });

    const download = await post(base, '/api/system/app-update/download', { version: VERSION });
    expect(download.body).toMatchObject({ success: true });
    const savedPath = path.join(destinationDir, INSTALLER_NAME);
    fs.writeFileSync(savedPath, Buffer.from('tampered'));

    const install = await post(base, '/api/system/app-update/install', { version: VERSION });
    expect(install.body).toMatchObject({ success: false, errorKey: 'updaterHashMismatch' });
    expect(launch).not.toHaveBeenCalled();
    expect(fs.existsSync(savedPath)).toBe(false);
  });

  it('en portable y Linux responde no soportado sin descargar ni lanzar nada', async () => {
    const fetchImpl = vi.fn();
    const launch = vi.fn(async () => ({ success: true }));
    const destinationDir = newDestination();

    const portableBase = await mount({
      getContext: () => context({ portable: true }),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      destinationDir,
      launch
    });
    const portableCheck = await fetch(portableBase + '/api/system/app-update');
    await expect(portableCheck.json()).resolves.toMatchObject({
      success: true,
      supported: false,
      reason: 'portable'
    });
    const portableDownload = await post(portableBase, '/api/system/app-update/download', { version: VERSION });
    expect(portableDownload.body).toMatchObject({
      success: false,
      supported: false,
      reason: 'portable',
      errorKey: 'updaterUnsupported'
    });

    const linuxBase = await mount({
      getContext: () => context({ platform: 'linux' }),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      destinationDir,
      launch
    });
    const linuxCheck = await fetch(linuxBase + '/api/system/app-update');
    await expect(linuxCheck.json()).resolves.toMatchObject({
      success: true,
      supported: false,
      reason: 'linux'
    });
    const linuxInstall = await post(linuxBase, '/api/system/app-update/install', { version: VERSION });
    expect(linuxInstall.body).toMatchObject({ success: false, errorKey: 'updaterUnsupported' });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(launch).not.toHaveBeenCalled();
    expect(fs.readdirSync(destinationDir)).toEqual([]);
  });

  it('no consulta la red en un build sin empaquetar', async () => {
    const fetchImpl = vi.fn();
    const base = await mount({
      getContext: () => context({ packaged: false }),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      destinationDir: newDestination()
    });
    const res = await fetch(base + '/api/system/app-update');
    await expect(res.json()).resolves.toMatchObject({
      success: true,
      supported: false,
      reason: 'notPackaged'
    });
    const download = await post(base, '/api/system/app-update/download', { version: VERSION });
    expect(download.body).toMatchObject({ success: false, errorKey: 'updaterUnsupported' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('propaga el fallo de descarga y el hash incorrecto sin lanzar el instalador', async () => {
    const destinationDir = newDestination();
    const launch = vi.fn(async () => ({ success: true }));
    const badHashFetch = vi.fn(async (url: string) => {
      if (url.includes('/releases/latest')) {
        return new Response(
          JSON.stringify({
            tag_name: `v${VERSION}`,
            html_url: `https://github.com/earenbaz80/nexus-optimizer/releases/tag/v${VERSION}`,
            assets: [
              { name: INSTALLER_NAME, size: INSTALLER_BYTES.length, browser_download_url: INSTALLER_URL },
              { name: 'SHA256SUMS.txt', size: 128, browser_download_url: CHECKSUM_URL }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === CHECKSUM_URL) {
        return new Response(`${'f'.repeat(64)}  ${INSTALLER_NAME}\n`, { status: 200 });
      }
      return new Response(new Uint8Array(INSTALLER_BYTES), { status: 200 });
    });
    const base = await mount({
      getContext: () => context(),
      fetchImpl: badHashFetch as unknown as typeof fetch,
      destinationDir,
      launch
    });

    const download = await post(base, '/api/system/app-update/download', { version: VERSION });
    expect(download.body).toMatchObject({ success: false, errorKey: 'updaterHashMismatch' });
    expect(launch).not.toHaveBeenCalled();
    expect(fs.readdirSync(destinationDir)).toEqual([]);
  });

  it('no ofrece instalar si la app ya está en la versión descargada', async () => {
    const destinationDir = newDestination();
    let current = '1.0.0';
    const launch = vi.fn(async () => ({ success: true }));
    const base = await mount({
      getContext: () => context({ version: current }),
      fetchImpl: releaseFetch() as unknown as typeof fetch,
      destinationDir,
      launch
    });

    const download = await post(base, '/api/system/app-update/download', { version: VERSION });
    expect(download.body).toMatchObject({ success: true });
    current = VERSION;
    const install = await post(base, '/api/system/app-update/install', { version: VERSION });
    expect(install.body).toMatchObject({ success: false, errorKey: 'updaterNotAvailable' });
    expect(launch).not.toHaveBeenCalled();
  });
});

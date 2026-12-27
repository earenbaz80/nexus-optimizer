// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  RELEASES_API_URL,
  RELEASES_PAGE_URL,
  expectedInstallerName,
  parseVersion,
  normalizeVersion,
  compareVersions,
  isNewerVersion,
  parseChecksums,
  inspectRelease,
  checkForUpdate,
  downloadVerifiedInstaller,
  verifyInstallerHash,
  launchInstaller
} from '../shared/appUpdater.js';

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-updater-test-'));
  tempDirs.push(dir);
  return dir;
}

const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

function releaseDocument(version = '1.2.0', overrides: Record<string, unknown> = {}) {
  const name = `Nexus.Optimizer.Setup.${version}.exe`;
  return {
    tag_name: `v${version}`,
    html_url: `https://github.com/earenbaz80/nexus-optimizer/releases/tag/v${version}`,
    assets: [
      {
        name,
        size: 1234,
        browser_download_url: `https://github.com/earenbaz80/nexus-optimizer/releases/download/v${version}/${name}`
      },
      {
        name: 'SHA256SUMS.txt',
        size: 128,
        browser_download_url: `https://github.com/earenbaz80/nexus-optimizer/releases/download/v${version}/SHA256SUMS.txt`
      }
    ],
    ...overrides
  };
}

describe('versiones', () => {
  it('lee versiones de tres partes con o sin v inicial', () => {
    expect(parseVersion('v1.2.3')).toEqual({ major: 1, minor: 2, patch: 3 });
    expect(normalizeVersion('1.10.0')).toBe('1.10.0');
    expect(normalizeVersion('1.2')).toBeNull();
    expect(normalizeVersion('1.2.3-beta.1')).toBeNull();
    expect(expectedInstallerName('1.2.3')).toBe('Nexus.Optimizer.Setup.1.2.3.exe');
    expect(expectedInstallerName('bad')).toBeNull();
  });

  it('compara versiones numéricamente y no como texto', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.2.0', '1.2.0')).toBe(0);
    expect(compareVersions('1.1.9', '1.2.0')).toBe(-1);
    expect(isNewerVersion('v1.2.0', '1.1.0')).toBe(true);
    expect(isNewerVersion('1.1.0', '1.1.0')).toBe(false);
    expect(isNewerVersion('1.0.9', '1.1.0')).toBe(false);
  });
});

describe('SHA256SUMS.txt', () => {
  it('lee líneas con dos espacios o modo binario y descarta nombres ambiguos', () => {
    const hashA = 'a'.repeat(64);
    const hashB = 'b'.repeat(64);
    const hashes = parseChecksums(
      [
        `${hashA}  Nexus.Optimizer.Setup.1.2.0.exe`,
        `${hashB} *other.bin`,
        `${hashA}  Nexus.Optimizer.Setup.1.2.0.exe`,
        `${hashB}  duplicate.exe`,
        `${hashA}  duplicate.exe`,
        'not a checksum line'
      ].join('\r\n')
    );
    expect(hashes.get('Nexus.Optimizer.Setup.1.2.0.exe')).toBe(hashA);
    expect(hashes.get('other.bin')).toBe(hashB);
    expect(hashes.get('duplicate.exe')).toBe('');
  });
});

describe('inspectRelease', () => {
  it('acepta una versión nueva solo con instalador y checksums del mismo release', () => {
    const result = inspectRelease(releaseDocument(), '1.1.0') as {
      installer?: { name: string };
      checksums?: { name: string };
      releaseUrl?: string;
    };
    expect(result).toMatchObject({
      success: true,
      supported: true,
      available: true,
      installable: true,
      currentVersion: '1.1.0',
      latestVersion: '1.2.0'
    });
    expect(result.installer?.name).toBe('Nexus.Optimizer.Setup.1.2.0.exe');
    expect(result.checksums?.name).toBe('SHA256SUMS.txt');
    expect(result.releaseUrl).toContain('/releases/tag/v1.2.0');
  });

  it('no ofrece actualización si la versión publicada es igual o anterior', () => {
    expect(inspectRelease(releaseDocument('1.1.0'), '1.1.0')).toMatchObject({
      success: true,
      available: false,
      installable: false,
      latestVersion: '1.1.0'
    });
    expect(inspectRelease(releaseDocument('1.0.9'), '1.1.0')).toMatchObject({
      success: true,
      available: false,
      installable: false
    });
  });

  it('no dice "al día" si el release no se puede leer', () => {
    expect(inspectRelease(releaseDocument('1.2.0', { tag_name: 'latest' }), '1.1.0')).toMatchObject({
      success: false,
      errorKey: 'updaterInvalidRelease'
    });
    expect(inspectRelease(null, '1.1.0')).toMatchObject({
      success: false,
      errorKey: 'updaterInvalidRelease'
    });
    expect(inspectRelease(releaseDocument(), 'dev')).toMatchObject({
      success: false,
      errorKey: 'updaterInvalidVersion'
    });
  });

  it('marca no instalable si falta el instalador, los checksums o la URL es ajena', () => {
    const noInstaller = releaseDocument();
    noInstaller.assets = noInstaller.assets.filter((asset) => asset.name === 'SHA256SUMS.txt');
    expect(inspectRelease(noInstaller, '1.1.0')).toMatchObject({
      available: true,
      installable: false,
      reasonKey: 'updaterInstallerMissing'
    });

    const noChecksums = releaseDocument();
    noChecksums.assets = noChecksums.assets.filter((asset) => asset.name !== 'SHA256SUMS.txt');
    expect(inspectRelease(noChecksums, '1.1.0')).toMatchObject({
      available: true,
      installable: false,
      reasonKey: 'updaterChecksumsMissing'
    });

    const foreign = releaseDocument();
    foreign.assets[0].browser_download_url = 'https://example.com/Nexus.Optimizer.Setup.1.2.0.exe';
    expect(inspectRelease(foreign, '1.1.0')).toMatchObject({
      available: true,
      installable: false,
      reasonKey: 'updaterInvalidRelease'
    });
  });
});

describe('checkForUpdate', () => {
  it('no consulta la red en portable, Linux ni build sin empaquetar', async () => {
    const fetchImpl = vi.fn();
    await expect(
      checkForUpdate({ currentVersion: '1.1.0', platform: 'win32', portable: true, fetchImpl })
    ).resolves.toMatchObject({ success: true, supported: false, reason: 'portable' });
    await expect(
      checkForUpdate({ currentVersion: '1.1.0', platform: 'linux', fetchImpl })
    ).resolves.toMatchObject({ success: true, supported: false, reason: 'linux' });
    await expect(
      checkForUpdate({ currentVersion: '1.1.0', platform: 'win32', packaged: false, fetchImpl })
    ).resolves.toMatchObject({ success: true, supported: false, reason: 'notPackaged' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('consulta el último release con cabeceras de GitHub', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(releaseDocument('1.2.0')));
    const result = await checkForUpdate({
      currentVersion: '1.1.0',
      platform: 'win32',
      fetchImpl: fetchImpl as unknown as typeof fetch
    });

    expect(result).toMatchObject({ success: true, available: true, installable: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(RELEASES_API_URL);
    expect((init.headers as Record<string, string>)['User-Agent']).toBe('NexusOptimizer/1.1.0');
    expect((init.headers as Record<string, string>).Accept).toBe('application/vnd.github+json');
  });

  it('informa error de red, 404 o 500 sin inventar que está al día', async () => {
    const network = vi.fn(async () => {
      throw new Error('offline');
    });
    await expect(
      checkForUpdate({
        currentVersion: '1.1.0',
        platform: 'win32',
        fetchImpl: network as unknown as typeof fetch
      })
    ).resolves.toMatchObject({ success: false, errorKey: 'updaterNetworkError' });

    const notFound = vi.fn(async () => jsonResponse({ message: 'Not Found' }, 404));
    await expect(
      checkForUpdate({
        currentVersion: '1.1.0',
        platform: 'win32',
        fetchImpl: notFound as unknown as typeof fetch
      })
    ).resolves.toMatchObject({ success: false, errorKey: 'updaterReleaseNotFound', status: 404 });

    const serverError = vi.fn(async () => jsonResponse({}, 500));
    await expect(
      checkForUpdate({
        currentVersion: '1.1.0',
        platform: 'win32',
        fetchImpl: serverError as unknown as typeof fetch
      })
    ).resolves.toMatchObject({ success: false, errorKey: 'updaterCheckFailed', status: 500 });
  });

  it('rechaza una versión actual inválida antes de consultar', async () => {
    const fetchImpl = vi.fn();
    await expect(
      checkForUpdate({
        currentVersion: 'dev',
        platform: 'win32',
        fetchImpl: fetchImpl as unknown as typeof fetch
      })
    ).resolves.toMatchObject({ success: false, errorKey: 'updaterInvalidVersion' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('downloadVerifiedInstaller', () => {
  const version = '1.2.0';
  const name = expectedInstallerName(version) as string;
  const installerUrl = `https://github.com/earenbaz80/nexus-optimizer/releases/download/v${version}/${name}`;
  const checksumUrl = `https://github.com/earenbaz80/nexus-optimizer/releases/download/v${version}/SHA256SUMS.txt`;
  const bytes = Buffer.from('fake installer bytes for the updater test');

  it('descarga, verifica el hash y deja el instalador con su nombre final', async () => {
    const hash = sha256(bytes);
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === checksumUrl) {
        return new Response(`${hash}  ${name}\n`, { status: 200 });
      }
      if (url === installerUrl) {
        return new Response(new Uint8Array(bytes), { status: 200 });
      }
      return new Response('', { status: 404 });
    });
    const dir = tempDir();
    const result = await downloadVerifiedInstaller({
      version,
      installerName: name,
      installerUrl,
      checksumUrl,
      destinationDir: dir,
      fetchImpl: fetchImpl as unknown as typeof fetch
    });

    expect(result).toMatchObject({ success: true, version, fileName: name, sha256: hash });
    const saved = path.join(dir, name);
    expect(result.filePath).toBe(saved);
    expect(fs.readFileSync(saved)).toEqual(bytes);
    expect(fs.existsSync(`${saved}.part`)).toBe(false);
  });

  it('no deja archivo si el hash no coincide', async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === checksumUrl) {
        return new Response(`${'0'.repeat(64)}  ${name}\n`, { status: 200 });
      }
      return new Response(new Uint8Array(bytes), { status: 200 });
    });
    const dir = tempDir();
    const result = await downloadVerifiedInstaller({
      version,
      installerUrl,
      checksumUrl,
      destinationDir: dir,
      fetchImpl: fetchImpl as unknown as typeof fetch
    });

    expect(result).toMatchObject({ success: false, errorKey: 'updaterHashMismatch' });
    expect(fs.existsSync(path.join(dir, name))).toBe(false);
    expect(fs.existsSync(path.join(dir, `${name}.part`))).toBe(false);
  });

  it('rechaza checksums ausentes, versiones distintas y URLs ajenas', async () => {
    const fetchImpl = vi.fn(async () => new Response(`${'a'.repeat(64)}  other.exe\n`, { status: 200 }));
    const dir = tempDir();
    await expect(
      downloadVerifiedInstaller({
        version,
        installerUrl,
        checksumUrl,
        destinationDir: dir,
        fetchImpl: fetchImpl as unknown as typeof fetch
      })
    ).resolves.toMatchObject({ success: false, errorKey: 'updaterChecksumMissing' });

    await expect(
      downloadVerifiedInstaller({
        version,
        installerName: 'Nexus.Optimizer.Setup.1.3.0.exe',
        installerUrl,
        checksumUrl,
        destinationDir: dir,
        fetchImpl: vi.fn() as unknown as typeof fetch
      })
    ).resolves.toMatchObject({ success: false, errorKey: 'updaterVersionMismatch' });

    const noFetch = vi.fn();
    await expect(
      downloadVerifiedInstaller({
        version,
        installerUrl: 'https://example.com/installer.exe',
        checksumUrl,
        destinationDir: dir,
        fetchImpl: noFetch as unknown as typeof fetch
      })
    ).resolves.toMatchObject({ success: false, errorKey: 'updaterInvalidRelease' });
    expect(noFetch).not.toHaveBeenCalled();
  });

  it('verifica de nuevo el hash del archivo antes de instalarlo', async () => {
    const dir = tempDir();
    const file = path.join(dir, name);
    fs.writeFileSync(file, bytes);
    const hash = sha256(bytes);

    await expect(verifyInstallerHash(file, hash)).resolves.toEqual({ ok: true, actual: hash });
    fs.writeFileSync(file, Buffer.from('changed after download'));
    const changed = await verifyInstallerHash(file, hash);
    expect(changed.ok).toBe(false);
    expect(changed.actual).not.toBe(hash);
    await expect(verifyInstallerHash(file, 'not-a-hash')).resolves.toEqual({ ok: false, actual: '' });
  });
});

describe('launchInstaller', () => {
  it('lanza el instalador en modo silencioso y lo separa del proceso', async () => {
    const child = new EventEmitter() as EventEmitter & { unref: ReturnType<typeof vi.fn> };
    child.unref = vi.fn();
    const spawnImpl = vi.fn(() => child);
    const pending = launchInstaller('C:\\Temp\\Nexus.Optimizer.Setup.1.2.0.exe', {
      spawnImpl: spawnImpl as unknown as typeof import('node:child_process').spawn
    });
    child.emit('spawn');
    await expect(pending).resolves.toEqual({ success: true });
    expect(spawnImpl).toHaveBeenCalledWith(
      'C:\\Temp\\Nexus.Optimizer.Setup.1.2.0.exe',
      ['/S'],
      expect.objectContaining({ detached: true, stdio: 'ignore' })
    );
    expect(child.unref).toHaveBeenCalledTimes(1);
  });

  it('informa el fallo si el proceso no arranca', async () => {
    const child = new EventEmitter();
    const pending = launchInstaller('C:\\Temp\\Nexus.Optimizer.Setup.1.2.0.exe', {
      spawnImpl: vi.fn(() => child) as unknown as typeof import('node:child_process').spawn
    });
    child.emit('error', new Error('not found'));
    await expect(pending).resolves.toMatchObject({ success: false, errorKey: 'updaterInstallLaunchFailed' });

    await expect(
      launchInstaller('x.exe', {
        spawnImpl: vi.fn(() => {
          throw new Error('spawn failed');
        }) as unknown as typeof import('node:child_process').spawn
      })
    ).resolves.toMatchObject({ success: false, errorKey: 'updaterInstallLaunchFailed' });
  });
});

describe('URL de releases', () => {
  it('cae en la página del repositorio cuando el release no trae html_url', () => {
    expect(inspectRelease(releaseDocument('1.2.0', { html_url: 'not a url' }), '1.1.0').releaseUrl).toBe(
      RELEASES_PAGE_URL
    );
  });
});

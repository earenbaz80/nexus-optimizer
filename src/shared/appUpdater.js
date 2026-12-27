/**
 * Built-in updater for the unsigned Windows builds.
 *
 * The release workflow publishes an NSIS installer and `SHA256SUMS.txt` from
 * the same tag. This module checks the latest GitHub release, accepts only a
 * newer semantic version and the installer named after that version, and
 * verifies the downloaded file against the published SHA-256 before launching
 * it. The build is not Authenticode-signed: the hash proves the file matches
 * the release asset, not who built it.
 *
 * Portable builds cannot replace their own executable, and Linux releases are
 * not published by this workflow: both report "unsupported" and the UI tells
 * the person to update by hand.
 *
 * Plain ESM + JSDoc so the server, the packaged shell and the tests share it.
 */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createReadStream, createWriteStream, mkdirSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

export const UPDATE_REPO = 'earenbaz80/nexus-optimizer';
export const RELEASES_API_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
export const RELEASES_PAGE_URL = `https://github.com/${UPDATE_REPO}/releases`;
export const CHECKSUMS_FILE = 'SHA256SUMS.txt';

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;
const INSTALLER_RE = /^Nexus\.Optimizer\.Setup\.(\d+\.\d+\.\d+)\.exe$/;
const CHECKSUM_LINE_RE = /^([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/;

/**
 * Reads a three-part numeric version, with or without a leading v.
 * @param {unknown} value
 * @returns {{ major: number, minor: number, patch: number } | null}
 */
export function parseVersion(value) {
  if (typeof value !== 'string') return null;
  const match = VERSION_RE.exec(value.trim());
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

/**
 * Canonical form of a version, or null when the value is not one.
 * @param {unknown} value
 * @returns {string | null}
 */
export function normalizeVersion(value) {
  const parsed = parseVersion(value);
  return parsed ? `${parsed.major}.${parsed.minor}.${parsed.patch}` : null;
}

/**
 * Compares two three-part versions. Returns 1 when a is newer, -1 when older.
 * Invalid versions sort below valid ones and compare equal to each other.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {number}
 */
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left && !right) return 0;
  if (!left) return -1;
  if (!right) return 1;
  for (const key of ['major', 'minor', 'patch']) {
    if (left[key] !== right[key]) return left[key] > right[key] ? 1 : -1;
  }
  return 0;
}

/**
 * @param {unknown} candidate
 * @param {unknown} current
 * @returns {boolean}
 */
export function isNewerVersion(candidate, current) {
  return compareVersions(candidate, current) > 0;
}

/**
 * The asset name the release workflow uploads for a version.
 * @param {unknown} version
 * @returns {string | null}
 */
export function expectedInstallerName(version) {
  const normalized = normalizeVersion(version);
  return normalized ? `Nexus.Optimizer.Setup.${normalized}.exe` : null;
}

/**
 * Reads `SHA256SUMS.txt`: one `<64 hex>  <filename>` line per file.
 * A duplicated name with two different hashes is dropped, so an ambiguous
 * checksum file can never approve a download.
 * @param {unknown} text
 * @returns {Map<string, string>}
 */
export function parseChecksums(text) {
  const hashes = new Map();
  if (typeof text !== 'string') return hashes;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = CHECKSUM_LINE_RE.exec(trimmed);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const name = match[2].trim();
    if (!name) continue;
    if (hashes.has(name) && hashes.get(name) !== hash) {
      hashes.set(name, '');
    } else {
      hashes.set(name, hash);
    }
  }
  return hashes;
}

/**
 * Only release assets served by HTTPS from this repository are downloaded.
 * The GitHub API hands out `https://github.com/<repo>/releases/download/...`
 * URLs; a release document cannot point the updater at another host.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isGithubDownloadUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      url.pathname.startsWith(`/${UPDATE_REPO}/releases/download/`)
    );
  } catch {
    return false;
  }
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isGithubReleasePage(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      url.pathname.startsWith(`/${UPDATE_REPO}/releases`)
    );
  } catch {
    return false;
  }
}

/**
 * Turns a GitHub release document into the update decision for this version.
 * It never claims "up to date" for a document it could not read.
 * @param {unknown} release
 * @param {unknown} currentVersion
 */
export function inspectRelease(release, currentVersion) {
  const current = normalizeVersion(currentVersion);
  if (!current) {
    return {
      success: false,
      supported: true,
      errorKey: 'updaterInvalidVersion',
      currentVersion: typeof currentVersion === 'string' ? currentVersion : ''
    };
  }
  if (!release || typeof release !== 'object') {
    return { success: false, supported: true, errorKey: 'updaterInvalidRelease', currentVersion: current };
  }
  const data = /** @type {{ tag_name?: unknown, html_url?: unknown, assets?: unknown }} */ (release);
  const latest = normalizeVersion(typeof data.tag_name === 'string' ? data.tag_name : '');
  if (!latest) {
    return { success: false, supported: true, errorKey: 'updaterInvalidRelease', currentVersion: current };
  }
  const releaseUrl = isGithubReleasePage(data.html_url) ? String(data.html_url) : RELEASES_PAGE_URL;
  if (!isNewerVersion(latest, current)) {
    return {
      success: true,
      supported: true,
      available: false,
      installable: false,
      currentVersion: current,
      latestVersion: latest,
      releaseUrl
    };
  }

  const assets = Array.isArray(data.assets) ? data.assets : [];
  const installerName = expectedInstallerName(latest);
  const installer = assets.find(
    (asset) => asset && typeof asset === 'object' && asset.name === installerName
  );
  const checksums = assets.find(
    (asset) => asset && typeof asset === 'object' && asset.name === CHECKSUMS_FILE
  );
  const base = {
    success: true,
    supported: true,
    available: true,
    currentVersion: current,
    latestVersion: latest,
    releaseUrl
  };
  if (!installer) return { ...base, installable: false, reasonKey: 'updaterInstallerMissing' };
  if (!isGithubDownloadUrl(installer.browser_download_url)) {
    return { ...base, installable: false, reasonKey: 'updaterInvalidRelease' };
  }
  if (!checksums) return { ...base, installable: false, reasonKey: 'updaterChecksumsMissing' };
  if (!isGithubDownloadUrl(checksums.browser_download_url)) {
    return { ...base, installable: false, reasonKey: 'updaterInvalidRelease' };
  }
  return {
    ...base,
    installable: true,
    installer: {
      name: installerName,
      url: installer.browser_download_url,
      size: Number.isFinite(Number(installer.size)) ? Number(installer.size) : 0
    },
    checksums: { name: CHECKSUMS_FILE, url: checksums.browser_download_url }
  };
}

/**
 * Checks the latest GitHub release against the running app.
 *
 * Unsupported builds (not packaged, portable, non-Windows) answer at once
 * without touching the network, so the UI can say what happens in each case.
 * @param {{
 *   currentVersion: string,
 *   platform: string,
 *   portable?: boolean,
 *   packaged?: boolean,
 *   fetchImpl?: typeof fetch,
 *   apiUrl?: string,
 *   timeoutMs?: number
 * }} options
 */
export async function checkForUpdate(options) {
  const {
    currentVersion,
    platform,
    portable = false,
    packaged = true,
    fetchImpl = fetch,
    apiUrl = RELEASES_API_URL,
    timeoutMs = 15000
  } = options;

  if (!packaged) {
    return { success: true, supported: false, reason: 'notPackaged', currentVersion };
  }
  if (platform !== 'win32') {
    return {
      success: true,
      supported: false,
      reason: platform === 'linux' ? 'linux' : 'platform',
      currentVersion
    };
  }
  if (portable) {
    return { success: true, supported: false, reason: 'portable', currentVersion };
  }
  if (!normalizeVersion(currentVersion)) {
    return { success: false, supported: true, errorKey: 'updaterInvalidVersion', currentVersion };
  }

  let response;
  try {
    response = await fetchImpl(apiUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `NexusOptimizer/${normalizeVersion(currentVersion)}`
      }
    });
  } catch {
    return { success: false, supported: true, errorKey: 'updaterNetworkError', currentVersion };
  }
  if (!response.ok) {
    return {
      success: false,
      supported: true,
      errorKey: response.status === 404 ? 'updaterReleaseNotFound' : 'updaterCheckFailed',
      status: response.status,
      currentVersion
    };
  }
  let release;
  try {
    release = await response.json();
  } catch {
    return { success: false, supported: true, errorKey: 'updaterInvalidRelease', currentVersion };
  }
  return inspectRelease(release, currentVersion);
}

/**
 * SHA-256 of a file, read in chunks so a large installer is not held in memory.
 * @param {string} filePath
 * @returns {Promise<string>}
 */
export function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Downloads the installer and its checksum file, verifies the SHA-256 against
 * `SHA256SUMS.txt` and only then moves the installer to its final name.
 * A missing or different hash leaves no installer behind.
 * @param {{
 *   version: string,
 *   installerName?: string,
 *   installerUrl: string,
 *   checksumUrl: string,
 *   destinationDir: string,
 *   fetchImpl?: typeof fetch,
 *   timeoutMs?: number
 * }} options
 */
export async function downloadVerifiedInstaller(options) {
  const {
    version,
    installerName,
    installerUrl,
    checksumUrl,
    destinationDir,
    fetchImpl = fetch,
    timeoutMs = 120000
  } = options;

  const normalized = normalizeVersion(version);
  const expectedName = expectedInstallerName(version);
  if (
    !normalized ||
    !expectedName ||
    !INSTALLER_RE.test(expectedName) ||
    typeof destinationDir !== 'string' ||
    !destinationDir ||
    !isGithubDownloadUrl(installerUrl) ||
    !isGithubDownloadUrl(checksumUrl)
  ) {
    return { success: false, errorKey: 'updaterInvalidRelease' };
  }
  if (installerName && installerName !== expectedName) {
    return { success: false, errorKey: 'updaterVersionMismatch' };
  }

  let checksumsText;
  try {
    const checksumResponse = await fetchImpl(checksumUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(30000)
    });
    if (!checksumResponse.ok) {
      return { success: false, errorKey: 'updaterChecksumUnavailable', status: checksumResponse.status };
    }
    checksumsText = await checksumResponse.text();
  } catch {
    return { success: false, errorKey: 'updaterNetworkError' };
  }
  const expectedHash = parseChecksums(checksumsText).get(expectedName);
  if (!expectedHash || !/^[0-9a-f]{64}$/.test(expectedHash)) {
    return { success: false, errorKey: 'updaterChecksumMissing' };
  }

  let response;
  try {
    response = await fetchImpl(installerUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch {
    return { success: false, errorKey: 'updaterNetworkError' };
  }
  if (!response.ok) {
    return { success: false, errorKey: 'updaterDownloadFailed', status: response.status };
  }

  mkdirSync(destinationDir, { recursive: true });
  const target = path.join(destinationDir, expectedName);
  const partial = `${target}.part`;
  try {
    await rm(partial, { force: true });
    await rm(target, { force: true });
  } catch {
    // A leftover that cannot be removed fails the write below.
  }

  const hash = createHash('sha256');
  const output = createWriteStream(partial);
  try {
    if (!response.body) throw new Error('empty body');
    for await (const chunk of Readable.fromWeb(response.body)) {
      const buffer = Buffer.from(chunk);
      hash.update(buffer);
      if (!output.write(buffer)) await once(output, 'drain');
    }
    await new Promise((resolve, reject) => {
      output.end((err) => (err ? reject(err) : resolve(undefined)));
    });
  } catch {
    output.destroy();
    await rm(partial, { force: true }).catch(() => {});
    return { success: false, errorKey: 'updaterDownloadFailed' };
  }

  const actualHash = hash.digest('hex');
  if (actualHash !== expectedHash) {
    await rm(partial, { force: true }).catch(() => {});
    return { success: false, errorKey: 'updaterHashMismatch', expected: expectedHash, actual: actualHash };
  }
  try {
    await rename(partial, target);
  } catch {
    await rm(partial, { force: true }).catch(() => {});
    return { success: false, errorKey: 'updaterDownloadFailed' };
  }
  return {
    success: true,
    version: normalized,
    fileName: expectedName,
    filePath: target,
    sha256: actualHash
  };
}

/**
 * Recomputes the hash before an install, so a file changed after the download
 * is not launched.
 * @param {string} filePath
 * @param {string} expectedHash
 */
export async function verifyInstallerHash(filePath, expectedHash) {
  if (typeof expectedHash !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedHash)) {
    return { ok: false, actual: '' };
  }
  try {
    const actual = await sha256File(filePath);
    return { ok: actual === expectedHash.toLowerCase(), actual };
  } catch {
    return { ok: false, actual: '' };
  }
}

/**
 * Runs the verified NSIS installer silently and detaches it from this process.
 * The caller closes the app so the installer can replace its files.
 * @param {string} filePath
 * @param {{ spawnImpl?: typeof spawn }} [options]
 * @returns {Promise<{ success: boolean, errorKey?: string }>}
 */
export function launchInstaller(filePath, options = {}) {
  const spawnImpl = options.spawnImpl ?? spawn;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    let child;
    try {
      child = spawnImpl(filePath, ['/S'], {
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      });
    } catch {
      finish({ success: false, errorKey: 'updaterInstallLaunchFailed' });
      return;
    }
    if (!child || typeof child.once !== 'function') {
      finish({ success: false, errorKey: 'updaterInstallLaunchFailed' });
      return;
    }
    child.once('spawn', () => {
      try {
        child.unref();
      } catch {
        // The child is already running; an unref failure changes nothing.
      }
      finish({ success: true });
    });
    child.once('error', () => finish({ success: false, errorKey: 'updaterInstallLaunchFailed' }));
  });
}

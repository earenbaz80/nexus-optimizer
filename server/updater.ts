import type { Express } from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  checkForUpdate,
  downloadVerifiedInstaller,
  verifyInstallerHash,
  launchInstaller,
  isNewerVersion,
  normalizeVersion,
  expectedInstallerName
} from '../src/shared/appUpdater.js';

/** Build facts the updater needs; the Electron shell passes them by env. */
export interface UpdaterContext {
  version: string;
  packaged: boolean;
  portable: boolean;
  platform: string;
}

export interface UpdaterRouteDeps {
  getContext?: () => UpdaterContext;
  fetchImpl?: typeof fetch;
  destinationDir?: string;
  launch?: (filePath: string) => Promise<{ success: boolean; errorKey?: string }>;
  onBeforeQuit?: () => void;
  quitDelayMs?: number;
}

type CheckReply = {
  success: boolean;
  supported?: boolean;
  reason?: string;
  errorKey?: string;
  status?: number;
  currentVersion?: string;
  latestVersion?: string;
  available?: boolean;
  installable?: boolean;
  reasonKey?: string;
  releaseUrl?: string;
  installer?: { name: string; url: string; size: number };
  checksums?: { name: string; url: string };
};

type DownloadReply = {
  success: boolean;
  errorKey?: string;
  status?: number;
  version?: string;
  fileName?: string;
  filePath?: string;
  sha256?: string;
  expected?: string;
  actual?: string;
};

function defaultContext(): UpdaterContext {
  return {
    version: process.env.NEXUS_APP_VERSION || '',
    packaged: process.env.NEXUS_APP_PACKAGED === '1',
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
    platform: process.platform
  };
}

function unsupportedReason(context: UpdaterContext): string | null {
  if (!context.packaged) return 'notPackaged';
  if (context.platform !== 'win32') {
    return context.platform === 'linux' ? 'linux' : 'platform';
  }
  if (context.portable) return 'portable';
  return null;
}

function unsupportedReply(context: UpdaterContext): Record<string, unknown> | null {
  const reason = unsupportedReason(context);
  if (!reason) return null;
  return {
    success: false,
    supported: false,
    reason,
    errorKey: 'updaterUnsupported',
    currentVersion: context.version
  };
}

/**
 * Local API for the unsigned updater.
 *
 * GET  /api/system/app-update           checks the latest release
 * POST /api/system/app-update/download  downloads and verifies SHA-256
 * POST /api/system/app-update/install   re-verifies and launches the installer
 *
 * Downloaded paths never travel through the client: the server keeps the
 * verified file it wrote, so a request can only launch that exact installer.
 */
export function registerUpdaterRoutes(app: Express, deps: UpdaterRouteDeps = {}): void {
  const getContext = deps.getContext ?? defaultContext;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const destinationDir =
    deps.destinationDir ?? path.join(os.tmpdir(), 'nexus-optimizer-updater');
  const launch = deps.launch ?? ((filePath: string) => launchInstaller(filePath));

  let pending: { version: string; filePath: string; fileName: string; sha256: string } | null = null;

  app.get('/api/system/app-update', async (_req, res) => {
    const context = getContext();
    try {
      const result = (await checkForUpdate({
        currentVersion: context.version,
        platform: context.platform,
        portable: context.portable,
        packaged: context.packaged,
        fetchImpl
      })) as CheckReply;
      res.json(result);
    } catch {
      res.status(500).json({
        success: false,
        supported: true,
        errorKey: 'updaterCheckFailed',
        currentVersion: context.version
      });
    }
  });

  app.post('/api/system/app-update/download', async (req, res) => {
    const context = getContext();
    const unsupported = unsupportedReply(context);
    if (unsupported) return res.json(unsupported);

    const requested =
      typeof req.body?.version === 'string' ? req.body.version.trim() : '';
    const current = normalizeVersion(context.version);
    if (!current) {
      return res.json({ success: false, errorKey: 'updaterInvalidVersion' });
    }

    try {
      const check = (await checkForUpdate({
        currentVersion: current,
        platform: context.platform,
        portable: context.portable,
        packaged: context.packaged,
        fetchImpl
      })) as CheckReply;

      if (!check.success) {
        return res.json({
          success: false,
          errorKey: check.errorKey ?? 'updaterCheckFailed',
          ...(check.status ? { status: check.status } : {})
        });
      }
      if (!check.supported) {
        return res.json({
          success: false,
          supported: false,
          reason: check.reason,
          errorKey: 'updaterUnsupported'
        });
      }
      if (!check.available || !check.latestVersion) {
        return res.json({
          success: false,
          errorKey: 'updaterNotAvailable',
          currentVersion: check.currentVersion,
          latestVersion: check.latestVersion
        });
      }
      if (!check.installable || !check.installer || !check.checksums) {
        return res.json({
          success: false,
          errorKey: check.reasonKey ?? 'updaterInstallerMissing',
          latestVersion: check.latestVersion,
          releaseUrl: check.releaseUrl
        });
      }
      if (requested && requested !== check.latestVersion) {
        return res.json({
          success: false,
          errorKey: 'updaterVersionMismatch',
          latestVersion: check.latestVersion
        });
      }

      const downloaded = (await downloadVerifiedInstaller({
        version: check.latestVersion,
        installerName: check.installer.name,
        installerUrl: check.installer.url,
        checksumUrl: check.checksums.url,
        destinationDir,
        fetchImpl
      })) as DownloadReply;

      if (!downloaded.success) {
        return res.json({
          success: false,
          errorKey: downloaded.errorKey ?? 'updaterDownloadFailed',
          ...(downloaded.status ? { status: downloaded.status } : {}),
          ...(downloaded.expected ? { expected: downloaded.expected } : {}),
          ...(downloaded.actual ? { actual: downloaded.actual } : {})
        });
      }

      pending = {
        version: downloaded.version as string,
        filePath: downloaded.filePath as string,
        fileName: downloaded.fileName as string,
        sha256: downloaded.sha256 as string
      };
      return res.json({
        success: true,
        version: pending.version,
        fileName: pending.fileName,
        sha256: pending.sha256
      });
    } catch {
      return res.status(500).json({ success: false, errorKey: 'updaterDownloadFailed' });
    }
  });

  app.post('/api/system/app-update/install', async (req, res) => {
    const context = getContext();
    const unsupported = unsupportedReply(context);
    if (unsupported) return res.json(unsupported);

    const current = normalizeVersion(context.version);
    if (!current) {
      return res.json({ success: false, errorKey: 'updaterInvalidVersion' });
    }
    if (!pending) {
      return res.json({ success: false, errorKey: 'updaterNothingDownloaded' });
    }
    const requested =
      typeof req.body?.version === 'string' ? req.body.version.trim() : '';
    if (requested && requested !== pending.version) {
      return res.json({ success: false, errorKey: 'updaterVersionMismatch' });
    }
    if (!isNewerVersion(pending.version, current)) {
      return res.json({ success: false, errorKey: 'updaterNotAvailable', currentVersion: current });
    }
    if (pending.fileName !== expectedInstallerName(pending.version)) {
      return res.json({ success: false, errorKey: 'updaterInvalidRelease' });
    }
    if (!fs.existsSync(pending.filePath)) {
      pending = null;
      return res.json({ success: false, errorKey: 'updaterInstallerMissing' });
    }

    const expectedHash = pending.sha256;
    const verified = await verifyInstallerHash(pending.filePath, expectedHash);
    if (!verified.ok) {
      try {
        fs.rmSync(pending.filePath, { force: true });
      } catch {
        // The corrupted file stays in temp; it will never be launched.
      }
      pending = null;
      return res.json({
        success: false,
        errorKey: 'updaterHashMismatch',
        expected: expectedHash,
        actual: verified.actual
      });
    }

    let launched: { success: boolean; errorKey?: string };
    try {
      launched = await launch(pending.filePath);
    } catch {
      launched = { success: false, errorKey: 'updaterInstallLaunchFailed' };
    }
    if (!launched.success) {
      return res.json({
        success: false,
        errorKey: launched.errorKey ?? 'updaterInstallLaunchFailed'
      });
    }

    const installedVersion = pending.version;
    pending = null;
    res.json({ success: true, version: installedVersion, launched: true });
    const quit = deps.onBeforeQuit;
    if (quit) {
      const delay = Math.max(0, deps.quitDelayMs ?? 500);
      setTimeout(() => quit(), delay);
    }
  });
}

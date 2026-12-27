import type { Express } from 'express';
import { permissionFailure } from '../src/shared/privileges.js';
import { scanLargeFiles, scanDuplicates, scanEmptyFolders, shredFile, createScannedFiles } from '../src/shared/spaceScan.js';
import { readBootEvents } from '../src/shared/bootTime.js';
import {
  scanLeftovers,
  deleteLeftovers,
  deleteLeftoverBackup,
  listLeftoverBackups,
  restoreLeftoverBackup
} from '../src/shared/leftovers.js';
import {
  listDriverBackups,
  listDriverBackupFiles,
  deleteDriverBackup,
  exportDrivers,
  restoreDrivers,
  readRestoreProgress,
  stopRestore
} from '../src/shared/driverBackup.js';
import { listUpdatableSoftware, installSoftwareUpdate } from '../src/shared/softwareUpdates.js';
import { readProcessDetails, startTask } from '../src/shared/processDetail.js';
import { readPendingUpdates, readQuickSecurityChecks } from '../src/shared/securityCheck.js';
import { scheduleShutdown, cancelShutdown, readScheduledShutdown } from '../src/shared/autoShutdown.js';

function number(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Read-only disk searches, the shredder, boot time, leftovers, driver backups,
 *  winget updates, process detail and the power timer. Each route answers the
 *  result its module built: no value is filled in here. */
export function registerAdvancedRoutes(app: Express): void {
  // A scan of this app instance records every file it offered. The shredder
  // accepts only those paths: a request cannot erase a file that never came
  // from a list the person saw.
  const scanned = createScannedFiles();
  const rememberScan = (reply: unknown): void => {
    const data = reply as {
      files?: Array<{ path?: unknown }>;
      groups?: Array<{ files?: unknown }>;
    } | null;
    if (!data) return;
    const paths: string[] = [];
    for (const file of Array.isArray(data.files) ? data.files : []) {
      if (file && typeof file.path === 'string') paths.push(file.path);
    }
    for (const group of Array.isArray(data.groups) ? data.groups : []) {
      if (!group || !Array.isArray(group.files)) continue;
      for (const file of group.files) if (typeof file === 'string') paths.push(file);
    }
    scanned.remember(paths);
  };

  app.get('/api/system/space/large', async (req, res) => {
    try {
      const reply = await scanLargeFiles({
        root: text(req.query.root),
        minMb: number(req.query.minMb, 50),
        limit: number(req.query.limit, 200)
      });
      rememberScan(reply);
      res.json(reply);
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/space/duplicates', async (req, res) => {
    try {
      const reply = await scanDuplicates({
        root: text(req.query.root),
        minKb: number(req.query.minKb, 512),
        limit: number(req.query.limit, 100)
      });
      rememberScan(reply);
      res.json(reply);
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/space/empty-folders', async (req, res) => {
    try {
      res.json(await scanEmptyFolders({ root: text(req.query.root), limit: number(req.query.limit, 500) }));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.post('/api/system/space/shred', async (req, res) => {
    const target = text(req.body?.path);
    if (!target) return res.json({ success: false, errorKey: 'advShredMissingPath' });
    if (!scanned.has(target)) {
      return res.status(403).json({ success: false, errorKey: 'advShredNotScanned' });
    }
    try {
      const reply = await shredFile(target, { passes: number(req.body?.passes, 3) });
      if (reply.success) scanned.take(target);
      res.json(reply);
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  // The panel polls this while a restore runs: 144 packages take minutes.
  app.get('/api/system/drivers/backup/restore/progress', (_req, res) => {
    res.json(readRestoreProgress());
  });

  app.post('/api/system/drivers/backup/restore/stop', (_req, res) => {
    res.json(stopRestore());
  });

  app.get('/api/system/security/checks', async (_req, res) => {
    try {
      res.json(await readQuickSecurityChecks());
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  // The update search is its own request: the other five show at once.
  app.get('/api/system/security/updates', async (_req, res) => {
    try {
      res.json(await readPendingUpdates());
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/boot-times', async (_req, res) => {
    try {
      res.json(await readBootEvents());
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/apps/leftovers', async (req, res) => {
    try {
      res.json(await scanLeftovers({ name: text(req.query.name), publisher: text(req.query.publisher) }));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.post('/api/system/apps/leftovers/delete', async (req, res) => {
    const raw = req.body?.paths;
    const paths = Array.isArray(raw)
      ? raw.filter((item: unknown): item is string => typeof item === 'string').slice(0, 200)
      : [];
    if (paths.length === 0) return res.json({ success: false, errorKey: 'advNoSelection' });
    try {
      res.json(await deleteLeftovers(paths));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/apps/leftovers/backups', async (_req, res) => {
    try {
      res.json(await listLeftoverBackups());
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.post('/api/system/apps/leftovers/backup/delete', async (req, res) => {
    const folder = text(req.body?.folder);
    if (!folder) return res.json({ success: false, errorKey: 'advLeftoversBackupInvalid' });
    try {
      res.json(await deleteLeftoverBackup(folder));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.post('/api/system/apps/leftovers/restore', async (req, res) => {
    const folder = text(req.body?.folder);
    if (!folder) return res.json({ success: false, errorKey: 'advLeftoversBackupInvalid' });
    const raw = req.body?.items;
    const items = Array.isArray(raw)
      ? raw.filter((item: unknown): item is string => typeof item === 'string').slice(0, 200)
      : [];
    try {
      res.json(await restoreLeftoverBackup(folder, items));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/drivers/backups', async (_req, res) => {
    try {
      res.json(await listDriverBackups());
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  // Windows can allow pnputil /export-driver as the standard user: in that
  // case the export finishes without any UAC prompt. The prompt appears only
  // when Windows denies the export and it is retried elevated.
  app.post('/api/system/drivers/backup/export', async (_req, res) => {
    try {
      res.json(await exportDrivers());
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.post('/api/system/drivers/backup/delete', async (req, res) => {
    const folder = text(req.body?.folder);
    if (!folder) return res.json({ success: false, errorKey: 'advDrvBackupErrFolder' });
    try {
      res.json(await deleteDriverBackup(folder));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/drivers/backup/files', async (req, res) => {
    const folder = text(req.query?.folder);
    if (!folder) return res.json({ success: false, errorKey: 'advDrvBackupErrFolder' });
    try {
      res.json(await listDriverBackupFiles(folder));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.post('/api/system/drivers/backup/restore', async (req, res) => {
    const folder = text(req.body?.folder);
    if (!folder) return res.json({ success: false, errorKey: 'advDrvBackupErrFolder' });
    const files = Array.isArray(req.body?.files)
      ? req.body.files.filter((item: unknown): item is string => typeof item === 'string').slice(0, 5000)
      : [];
    try {
      res.json(await restoreDrivers(folder, { files }));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/software/updates', async (_req, res) => {
    try {
      res.json(await listUpdatableSoftware());
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.post('/api/system/software/updates/install', async (req, res) => {
    const id = text(req.body?.id);
    if (!id) return res.json({ success: false, errorKey: 'advInvalidPackage' });
    try {
      res.json(await installSoftwareUpdate(id));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/processes/details', async (_req, res) => {
    try {
      res.json(await readProcessDetails());
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.post('/api/system/processes/start', async (req, res) => {
    const command = text(req.body?.command);
    if (!command) return res.json({ success: false, errorKey: 'advUnsafeCommand' });
    try {
      res.json(await startTask(command));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.get('/api/system/power/shutdown', (_req, res) => {
    res.json(readScheduledShutdown());
  });

  app.post('/api/system/power/shutdown', async (req, res) => {
    try {
      res.json(await scheduleShutdown(text(req.body?.action), Number(req.body?.seconds)));
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });

  app.post('/api/system/power/shutdown/cancel', async (_req, res) => {
    try {
      res.json(await cancelShutdown());
    } catch (err) {
      res.status(500).json(await permissionFailure(err));
    }
  });
}

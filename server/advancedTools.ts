import type { Express } from 'express';
import { permissionDetail } from '../src/shared/privileges.js';
import { scanLargeFiles, scanDuplicates, scanEmptyFolders, shredFile } from '../src/shared/spaceScan.js';
import { readBootEvents } from '../src/shared/bootTime.js';
import { scanLeftovers, deleteLeftovers } from '../src/shared/leftovers.js';
import { listDriverBackups, exportDrivers, restoreDrivers } from '../src/shared/driverBackup.js';
import { listUpdatableSoftware, installSoftwareUpdate } from '../src/shared/softwareUpdates.js';
import { readProcessDetails, startTask } from '../src/shared/processDetail.js';
import { scheduleShutdown, cancelShutdown, readScheduledShutdown } from '../src/shared/autoShutdown.js';

/**
 * Plain text for a failure, never Node's `Command failed: ...` line. The
 * modules clean their own errors; this covers a throw that got past them.
 */
async function reason(err: unknown): Promise<string> {
  const detail = await permissionDetail(err);
  return typeof detail === 'string' && detail ? detail : 'the system did not report a reason';
}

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
  app.get('/api/system/space/large', async (req, res) => {
    try {
      res.json(
        await scanLargeFiles({
          root: text(req.query.root),
          minMb: number(req.query.minMb, 50),
          limit: number(req.query.limit, 200)
        })
      );
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.get('/api/system/space/duplicates', async (req, res) => {
    try {
      res.json(
        await scanDuplicates({
          root: text(req.query.root),
          minKb: number(req.query.minKb, 512),
          limit: number(req.query.limit, 100)
        })
      );
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.get('/api/system/space/empty-folders', async (req, res) => {
    try {
      res.json(
        await scanEmptyFolders({
          root: text(req.query.root),
          limit: number(req.query.limit, 500)
        })
      );
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.post('/api/system/space/shred', async (req, res) => {
    const target = text(req.body?.path);
    if (!target) return res.json({ success: false, errorKey: 'advShredMissingPath' });
    try {
      res.json(await shredFile(target, { passes: number(req.body?.passes, 3) }));
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.get('/api/system/boot-times', async (req, res) => {
    try {
      res.json(await readBootEvents({ limit: number(req.query.limit, 10) }));
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.get('/api/system/apps/leftovers', async (req, res) => {
    try {
      res.json(
        await scanLeftovers({ name: text(req.query.name), publisher: text(req.query.publisher) })
      );
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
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
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.get('/api/system/drivers/backups', async (req, res) => {
    try {
      res.json(await listDriverBackups(text(req.query.dir) || undefined));
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.post('/api/system/drivers/backup/export', async (req, res) => {
    try {
      res.json(await exportDrivers({ destination: text(req.body?.destination) || undefined }));
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.post('/api/system/drivers/backup/restore', async (req, res) => {
    const folder = text(req.body?.folder);
    if (!folder) return res.json({ success: false, errorKey: 'advInvalidBackupFolder' });
    try {
      res.json(await restoreDrivers(folder));
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.get('/api/system/software/updates', async (req, res) => {
    try {
      res.json(await listUpdatableSoftware());
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.post('/api/system/software/updates/install', async (req, res) => {
    const id = text(req.body?.id);
    if (!id) return res.json({ success: false, errorKey: 'advInvalidPackage' });
    try {
      res.json(await installSoftwareUpdate(id));
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.get('/api/system/processes/details', async (req, res) => {
    try {
      res.json(await readProcessDetails({ limit: number(req.query.limit, 200) }));
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.post('/api/system/processes/start', async (req, res) => {
    const command = text(req.body?.command);
    if (!command) return res.json({ success: false, errorKey: 'advUnsafeCommand' });
    try {
      res.json(await startTask(command));
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.get('/api/system/power/shutdown', (_req, res) => {
    res.json(readScheduledShutdown());
  });

  app.post('/api/system/power/shutdown', async (req, res) => {
    try {
      res.json(await scheduleShutdown(text(req.body?.action), Number(req.body?.seconds)));
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });

  app.post('/api/system/power/shutdown/cancel', async (_req, res) => {
    try {
      res.json(await cancelShutdown());
    } catch (err) {
      res.status(500).json({ success: false, error: await reason(err) });
    }
  });
}

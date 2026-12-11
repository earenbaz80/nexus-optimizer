import { execFile } from 'child_process';
import { promisify } from 'util';
import { runPowerShellSlot, POWER_SHELL_PRIORITY } from './powerShellGate.js';

const execFileAsync = promisify(execFile);

const isWindows = process.platform === 'win32';
const isLinux = process.platform === 'linux';

/** A size in KiB, or null when `df` did not print a number. */
function kb(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Real mounted disks. A disk without a readable size or mount point is left
 * out: one invented as "1 MB on C:" describes a disk the machine does not have.
 */
export async function getRealDisks() {
  const disks = [];
  try {
    if (isLinux) {
      const { stdout } = await execFileAsync('df', ['-kP', '/', '/tmp'], { timeout: 10000 });
      const lines = stdout.trim().split('\n');
      lines.slice(1).forEach((line) => {
        const parts = line.trim().split(/\s+/);
        const totalKb = kb(parts[1]);
        const usedKb = kb(parts[2]);
        const availKb = kb(parts[3]);
        const mount = parts[5];
        if (totalKb === null || totalKb === 0 || usedKb === null || !mount) return;
        const percent = Number.parseInt((parts[4] || '').replace('%', ''), 10);
        // A partition with an unreadable size or use is left out: drawing it as
        // 0 GB used describes a state nobody measured.
        disks.push({
          mount,
          totalMb: Math.round(totalKb / 1024),
          usedMb: Math.round(usedKb / 1024),
          availMb: availKb === null ? null : Math.round(availKb / 1024),
          percentage: Number.isFinite(percent) ? percent : null
        });
      });
    } else if (isWindows) {
      const psScript = `$ErrorActionPreference='SilentlyContinue'
Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 3 } | ForEach-Object {
  [PSCustomObject]@{ mount=[string]$_.DeviceID; totalBytes=[double]$_.Size; freeBytes=[double]$_.FreeSpace }
} | ConvertTo-Json -Compress`;
      const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
      const { stdout } = await runPowerShellSlot(
        () =>
          execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { timeout: 15000, windowsHide: true }),
        POWER_SHELL_PRIORITY.INTERACTIVE
      );
      if (stdout.trim()) {
        const parsed = JSON.parse(stdout.trim());
        const list = Array.isArray(parsed) ? parsed : [parsed];
        list.forEach((d) => {
          // Without Size the disk is not published: no placeholder size, no
          // guessed drive letter.
          const totalBytes = Number(d.totalBytes);
          const freeBytes = Number(d.freeBytes);
          const mount = String(d.mount || '').trim();
          // No size or no free space: the partition is not published, because
          // either figure would have to be invented to draw it.
          if (!mount || !Number.isFinite(totalBytes) || totalBytes <= 0 || !Number.isFinite(freeBytes)) return;
          const totalMb = Math.round(totalBytes / (1024 * 1024));
          const availMb = Math.round(freeBytes / (1024 * 1024));
          const usedMb = Math.max(0, totalMb - availMb);
          disks.push({
            mount,
            totalMb,
            usedMb,
            availMb,
            percentage: Math.round((usedMb / totalMb) * 100)
          });
        });
      }
    }
  } catch (err) {
    // swallow; return whatever collected
  }
  return disks;
}

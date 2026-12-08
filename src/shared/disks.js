import { execFile } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import { runPowerShellSlot, POWER_SHELL_PRIORITY } from './powerShellGate.js';

const execFileAsync = promisify(execFile);

const isWindows = process.platform === 'win32';
const isLinux = process.platform === 'linux';

export async function getRealDisks() {
  const disks = [];
  try {
    if (isLinux) {
      const { stdout } = await execFileAsync('df', ['-kP', '/', '/tmp'], { timeout: 10000 });
      const lines = stdout.trim().split('\n');
      lines.slice(1).forEach((line) => {
        const parts = line.trim().split(/\s+/);
        const totalKb = parseInt(parts[1], 10) || 0;
        const usedKb = parseInt(parts[2], 10) || 0;
        const availKb = parseInt(parts[3], 10) || 0;
        const pctStr = parts[4] || '0%';
        const mount = parts[5] || '/';
        disks.push({
          mount,
          totalMb: Math.round(totalKb / 1024),
          usedMb: Math.round(usedKb / 1024),
          availMb: Math.round(availKb / 1024),
          percentage: parseInt(pctStr.replace('%', ''), 10) || 0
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
          const totalMb = Math.round((d.totalBytes || 1) / (1024 * 1024));
          const freeMb = Math.round((d.freeBytes || 0) / (1024 * 1024));
          const usedMb = Math.max(0, totalMb - freeMb);
          disks.push({
            mount: d.mount || 'C:',
            totalMb,
            usedMb,
            availMb: freeMb,
            percentage: Math.round((usedMb / (totalMb || 1)) * 100)
          });
        });
      }
    }
  } catch (err) {
    // swallow; return whatever collected
  }
  return disks;
}
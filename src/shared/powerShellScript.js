/**
 * Wraps a PowerShell snippet so its exit code means something.
 *
 * `powershell.exe -File script.ps1` exits 0 even when a command inside failed,
 * because native failures (`reg add` …) and most cmdlet errors are not
 * terminating by default. A tweak step that runs such a script therefore looked
 * applied while nothing had been written. The wrapper turns both kinds of
 * failure into a non-zero exit code, which is what the caller checks.
 *
 * Kept as plain ESM + JSDoc so it can be tested without running anything.
 */
import fs from 'fs';

/** byte order mark: Windows PowerShell 5.1 reads a .ps1 without one as ANSI. */
export const POWER_SHELL_SCRIPT_BOM = '\ufeff';

/**
 * Writes a temporary .ps1 as UTF-8 with a BOM.
 *
 * `powershell.exe -File` decodes a BOM-less file with the system code page, so
 * a path with a tilde or an ñ (`C:\\Users\\José\\AppData\\Local\\Temp`) arrived
 * corrupted and the script could not find its own list or output files.
 *
 * @param {string} file
 * @param {unknown} script
 */
export function writePowerShellScript(file, script) {
  fs.writeFileSync(file, POWER_SHELL_SCRIPT_BOM + String(script ?? ''), 'utf8');
}

/**
 * @param {unknown} script
 * @returns {string} the script to write to the temporary .ps1, or '' if empty
 */
export function wrapPowerShellScript(script) {
  const body = String(script ?? '').trim();
  if (!body) return '';

  return [
    "$ErrorActionPreference = 'Stop'",
    'try {',
    body,
    '  if ($LASTEXITCODE -ne $null -and $LASTEXITCODE -ne 0) {',
    '    [Console]::Error.WriteLine("El comando terminó con código $LASTEXITCODE")',
    '    exit $LASTEXITCODE',
    '  }',
    '  exit 0',
    '} catch {',
    '  [Console]::Error.WriteLine($_.Exception.Message)',
    '  exit 1',
    '}',
  ].join('\r\n');
}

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

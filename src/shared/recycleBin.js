/**
 * Windows Recycle Bin, so a wrong delete can be undone.
 *
 * `fs.rmSync` erases a folder for good. A backup is small in clicks and big in
 * value, so a delete from the app sends the folder to the Recycle Bin instead:
 * Windows keeps it until the person empties the bin or restores it.
 *
 * The call goes to `Microsoft.VisualBasic.FileIO.FileSystem.DeleteDirectory`,
 * the same API the Explorer uses. The script is encoded, so the path never
 * passes through a shell.
 */
import { execFile } from 'child_process';
import { promisify } from 'util';
import { psQuote } from './privileges.js';

const execFileAsync = promisify(execFile);

/**
 * Moves a folder to the Windows Recycle Bin.
 * Throws when Windows cannot move it, so the caller reports a real failure.
 * @param {string} folder
 * @returns {Promise<void>}
 */
export async function moveFolderToRecycleBin(folder) {
  const script = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    "Add-Type -AssemblyName Microsoft.VisualBasic",
    `$target = ${psQuote(folder)}`,
    'if (-not (Test-Path -LiteralPath $target)) { throw "The folder is gone." }',
    "[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($target, 'OnlyErrorDialogs', 'SendToRecycleBin')",
    'if (Test-Path -LiteralPath $target) { throw "Windows could not move the folder to the Recycle Bin." }'
  ].join('\r\n');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { timeout: 120000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }
  );
}

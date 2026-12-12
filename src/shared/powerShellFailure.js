/**
 * Why a PowerShell run failed, in the words Windows used.
 *
 * `exec` turns a timeout or a non-zero exit into
 * `Command failed: powershell.exe ... -File "C:\...\nexus-ps-1.ps1"`, which
 * names our temporary script and drops what the command printed. Callers need
 * the reason, and need to know whether Windows failed or never answered, so
 * this module replaces that sentence with what the command wrote.
 *
 * Plain ESM + JSDoc so it can be unit tested without Windows.
 */

/** Milliseconds a PowerShell run may take before the host gives up. */
export const POWERSHELL_TIMEOUT_MS = 30000;

/** Longer text is cut: a toast cannot show a whole PowerShell error block. */
const MAX_REASON_LENGTH = 240;

/**
 * First non-empty line of the output, as a single line.
 * @param {unknown} text
 * @returns {string}
 */
function firstLine(text) {
  if (typeof text !== 'string') return '';
  const line = text
    .split(/\r?\n/)
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  if (!line) return '';
  const flat = line.replace(/\s+/g, ' ');
  return flat.length > MAX_REASON_LENGTH ? `${flat.slice(0, MAX_REASON_LENGTH - 1)}…` : flat;
}

/**
 * What Windows printed inside `err.message`, after the `Command failed:` line.
 * Node puts the output of a failed inline `-Command` run here, with an empty
 * `stderr`, so the reason is only in this text.
 * @param {unknown} message
 * @returns {string}
 */
function reasonFromMessage(message) {
  if (typeof message !== 'string') return '';
  const lines = message.split(/\r?\n/);
  if (lines.length > 0 && /^command failed\b/i.test(lines[0].trim())) lines.shift();
  return firstLine(lines.join('\n'));
}

/**
 * Tells a run that never finished from one that failed and said why.
 *
 * `exec` marks a process it killed with `killed`/`signal` (a timeout sets
 * `signal` to SIGTERM), while a refused command keeps its exit code. The reason
 * is what the command wrote: our temp script path says nothing about the cause.
 *
 * @param {unknown} err
 * @returns {{ timedOut: boolean, reason: string }}
 */
export function powerShellFailure(err) {
  const value = err && typeof err === 'object' ? err : {};
  const timedOut =
    value.timedOut === true ||
    value.code === 'ETIMEDOUT' ||
    value.killed === true ||
    value.signal === 'SIGTERM';
  // PowerShell writes its own errors to stderr; a native tool it starts may
  // write to stdout instead, and an inline run puts the text in the message.
  const reason = firstLine(value.stderr) || firstLine(value.stdout) || reasonFromMessage(value.message);
  return { timedOut, reason };
}

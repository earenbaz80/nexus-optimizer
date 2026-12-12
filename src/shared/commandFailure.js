/**
 * Why a command failed, in the words Windows used.
 *
 * `exec` turns a timeout or a non-zero exit of any child into
 * `Command failed: powershell.exe ... -File "C:\...\nexus-ps-1.ps1"`, which
 * names our command line and drops what the tool printed. The same happens with
 * pnputil, reg.exe, netsh and taskkill. Callers need the reason, and need to
 * know whether the tool failed or never answered, so this module replaces that
 * sentence with what the command wrote.
 *
 * Plain ESM + JSDoc so it can be unit tested without Windows.
 */

/** Milliseconds a PowerShell run may take before the host gives up. */
export const POWERSHELL_TIMEOUT_MS = 30000;

/** Longer text is cut: a toast cannot show a whole error block. */
const MAX_REASON_LENGTH = 240;

/** `Microsoft PnP Utility`: the tool name, not the reason. */
const PRODUCT_BANNER = /^(microsoft\s+)?[\w .-]{0,40}\butility$/i;

/**
 * The first non-empty lines that carry the reason, flattened into one line.
 * @param {unknown} text
 * @param {number} count
 * @returns {string}
 */
function reasonLines(text, count) {
  if (typeof text !== 'string') return '';
  const lines = text
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (lines.length > 1 && PRODUCT_BANNER.test(lines[0])) lines.shift();
  if (lines.length === 0) return '';
  const flat = lines.slice(0, count).join(' ').replace(/\s+/g, ' ');
  return flat.length > MAX_REASON_LENGTH ? `${flat.slice(0, MAX_REASON_LENGTH - 1)}…` : flat;
}

/**
 * What the command printed inside `err.message`, after the `Command failed:`
 * line. Node puts the output of a failed run here, with an empty `stderr`, when
 * the tool writes to the console and not to the error stream.
 * @param {unknown} message
 * @returns {string}
 */
function reasonFromMessage(message) {
  if (typeof message !== 'string') return '';
  const lines = message.split(/\r?\n/);
  if (lines.length > 0 && /^command failed\b/i.test(lines[0].trim())) lines.shift();
  return reasonLines(lines.join('\n'), 1);
}

/**
 * Tells a run that never finished from one that failed and said why.
 *
 * `exec` marks a process it killed with `killed`/`signal` (a timeout sets
 * `signal` to SIGTERM), while a refused command keeps its exit code. The reason
 * is what the command wrote: our command line says nothing about the cause.
 *
 * @param {unknown} err
 * @returns {{ timedOut: boolean, reason: string }}
 */
export function commandFailure(err) {
  const value = err && typeof err === 'object' ? err : {};
  const timedOut =
    value.timedOut === true ||
    value.code === 'ETIMEDOUT' ||
    value.killed === true ||
    value.signal === 'SIGTERM';
  // PowerShell writes its own errors to stderr; pnputil, netsh and taskkill
  // print them to stdout, and Node may leave the text inside the message.
  const reason =
    reasonLines(value.stderr, 1) || reasonFromMessage(value.message) || reasonLines(value.stdout, 2);
  return { timedOut, reason };
}

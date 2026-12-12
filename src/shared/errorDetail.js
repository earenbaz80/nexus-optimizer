import { powerShellFailure } from './powerShellFailure.js';

/**
 * `exec` reports every failure of the PowerShell helper as
 * `Command failed: powershell.exe ... -File "C:\...\nexus-ps-1.ps1"`: that
 * sentence names our temporary script and hides what Windows printed, so it
 * must not reach a sentence that carries the reason.
 * @param {string} text
 * @returns {boolean}
 */
function isPowerShellWrapper(text) {
  return /command failed:.*powershell\.exe/i.test(text);
}

/**
 * Value for a translated sentence that carries the reason of a failure.
 *
 * An elevation error has a message key (the host cannot translate), so the
 * caller sends `{ key, params }` and the renderer resolves it. Any other error
 * sends its own text, which is data, not app copy.
 *
 * @param {unknown} err
 * @returns {string | { key: string, params?: Record<string, string | number> }}
 */
export function errorDetail(err) {
  const value = err && typeof err === 'object' ? err : {};
  if (typeof value.messageKey === 'string' && value.messageKey) {
    return value.messageParams ? { key: value.messageKey, params: value.messageParams } : { key: value.messageKey };
  }
  const text = typeof value.message === 'string' && value.message ? value.message : String(err);
  if (!isPowerShellWrapper(text)) return text;

  const { timedOut, reason } = powerShellFailure(value);
  // What Windows printed is the reason; the wrapper is not.
  if (reason) return reason;
  // A run that printed nothing and never finished: say that, not the path of
  // our temp script.
  if (timedOut) return { key: 'hostPowerShellTimeout' };
  return text;
}

import { commandFailure } from './commandFailure.js';

/**
 * `exec` reports every failure of a child as
 * `Command failed: powershell.exe ... -File "C:\...\nexus-ps-1.ps1"`, or with
 * the path of pnputil, reg.exe, netsh or taskkill: that sentence names our
 * command line and hides what the tool printed, so it must not reach a sentence
 * that carries the reason.
 * @param {string} text
 * @returns {boolean}
 */
function isCommandWrapper(text) {
  return /^command failed:/i.test(text.trim());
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
  if (!isCommandWrapper(text)) return text;

  const { timedOut, reason } = commandFailure(value);
  // What the tool printed is the reason; the wrapper is not.
  if (reason) return reason;
  // A run that printed nothing and never finished: say that, not our command
  // line.
  if (timedOut) return { key: 'hostCommandTimeout' };
  return text;
}

/**
 * A failed reply for a handler: the reason as text, or the key that holds it.
 * One shape for every module, so a panel reads `error`/`errorKey` the same way.
 * @param {unknown} err
 * @returns {{ success: false, error?: string, errorKey?: string, errorParams?: Record<string, string | number> }}
 */
export function failureReply(err) {
  const detail = errorDetail(err);
  return typeof detail === 'string'
    ? { success: false, error: detail }
    : { success: false, errorKey: detail.key, ...(detail.params ? { errorParams: detail.params } : {}) };
}

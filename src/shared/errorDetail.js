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
  return typeof value.message === 'string' && value.message ? value.message : String(err);
}

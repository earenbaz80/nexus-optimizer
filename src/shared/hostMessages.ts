/**
 * Messages that come from the host side (the local API or the Electron shell).
 *
 * Those processes cannot translate: they do not know the active language. They
 * send a key and its values instead, and the renderer turns them into text. A
 * plain `text` is kept for a message that is data, not app copy, e.g. what a
 * system command printed.
 */

/** A value for a sentence: text, a number, or another message to translate. */
export type HostParam = string | number | { key: string; params?: Record<string, HostParam> };

export type HostMessage =
  | { key: string; params?: Record<string, HostParam> }
  | { text: string };

/** Params object, or undefined when the body sent something else. */
function paramsOf(raw: unknown): Record<string, HostParam> | undefined {
  return raw && typeof raw === 'object' ? (raw as Record<string, HostParam>) : undefined;
}

/** A param can be its own message, e.g. an elevation error inside a sentence. */
function paramText(value: HostParam, translate: (key: string) => string): string {
  if (value && typeof value === 'object' && 'key' in value) return hostText(value, translate);
  return String(value);
}

/**
 * Text of an API response: the key it sent, else its plain text, else the
 * caller's fallback. Keeps the panels from showing the host's language.
 */
export function responseText(
  body: unknown,
  translate: (key: string) => string,
  fallback: string
): string {
  const value = body as {
    messageKey?: unknown;
    messageParams?: unknown;
    errorKey?: unknown;
    errorParams?: unknown;
    message?: unknown;
    error?: unknown;
  } | null;
  if (typeof value?.messageKey === 'string' && value.messageKey) {
    return hostText({ key: value.messageKey, params: paramsOf(value.messageParams) }, translate);
  }
  if (typeof value?.errorKey === 'string' && value.errorKey) {
    return hostText({ key: value.errorKey, params: paramsOf(value.errorParams) }, translate);
  }
  if (typeof value?.message === 'string' && value.message) return value.message;
  if (typeof value?.error === 'string' && value.error) return value.error;
  return fallback;
}

/**
 * Text for a single action reply: the host sentence when it sent one (a tweak
 * reply may list its steps), else the key for a confirmed success or a
 * failure. One function for every panel, so an error never shows the success
 * text.
 */
export function replyText(
  body: unknown,
  translate: (key: string) => string,
  successKey: string,
  errorKey: string
): string {
  const success = (body as { success?: unknown } | null)?.success === true;
  return (
    outcomeText(body, translate) ??
    responseText(body, translate, translate(success ? successKey : errorKey))
  );
}

/**
 * Text of a tweak or preset run. The host sends the steps as keys or as data
 * (a tweak name); the sentence itself is built here, in the active language.
 */
export function outcomeText(
  body: unknown,
  translate: (key: string) => string
): string | null {
  const value = body as {
    messageKey?: unknown;
    messageParams?: Record<string, string | number>;
    message?: unknown;
    appliedKeys?: unknown;
    failedKeys?: unknown;
  } | null;
  if (typeof value?.messageKey !== 'string' || !value.messageKey) {
    return typeof value?.message === 'string' && value.message ? value.message : null;
  }
  const list = (raw: unknown) => (Array.isArray(raw) ? (raw as HostMessage[]) : []);
  const steps = list(value.appliedKeys).map((step) => hostText(step, translate)).join(', ');
  const errors = list(value.failedKeys)
    .map((step) => {
      const entry = step as { error?: unknown; errorKey?: unknown; errorParams?: unknown };
      const detail =
        typeof entry.errorKey === 'string' && entry.errorKey
          ? hostText({ key: entry.errorKey, params: paramsOf(entry.errorParams) }, translate)
          : typeof entry.error === 'string' && entry.error
            ? entry.error
            : '';
      return `${hostText(step, translate)}${detail ? `: ${detail}` : ''}`;
    })
    .join(' | ');
  return hostText({ key: value.messageKey, params: { ...(value.messageParams || {}), list: errors || steps } }, translate);
}

/** Resolves a host message with the translator of the active language. */
export function hostText(message: HostMessage, translate: (key: string) => string): string {
  if ('text' in message) return message.text;
  const template = translate(message.key);
  if (!message.params) return template;
  return Object.entries(message.params).reduce(
    (acc, [name, value]) => acc.replace(`{${name}}`, paramText(value, translate)),
    template
  );
}

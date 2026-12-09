/**
 * How a run's completed steps are reported.
 *
 * The optimization and the RAM purge both printed "1 acciones completadas" in
 * their failure toast, and the audit log always headed the list with
 * "Acciones completadas", even for a single step. The count lives here, out of
 * React, and every text comes from the caller: this module has no language of
 * its own.
 */

/** Singular and plural text for a number of steps; `many` gets `{count}`. */
export interface CountTexts {
  one: string;
  many: string;
}

/** e.g. "1 acción completada", "0 acciones completadas", "2 acciones completadas". */
export function describeActions(count: number, texts: CountTexts): string {
  return count === 1 ? texts.one : texts.many.replace('{count}', String(count));
}

/** The audit log's list header for those same steps. */
export function actionsHeading(count: number, texts: CountTexts): string {
  return count === 1 ? texts.one : texts.many;
}

/**
 * Texts for an incomplete run, so the caller can pass the active language:
 * `template` gets `{subject}`, `{actions}` and `{failed}`, `many` gets `{count}`.
 */
export interface RunTexts extends CountTexts {
  template: string;
}

/** The toast for a run that finished with failures, e.g. "Optimización incompleta: …". */
export function incompleteRunMessage(
  subject: string,
  appliedCount: number,
  failed: string[],
  texts: RunTexts
): string {
  const actions = describeActions(appliedCount, texts);
  return texts.template
    .replace('{subject}', subject)
    .replace('{actions}', actions)
    .replace('{failed}', failed.join(' '));
}

/**
 * How a run's completed steps are reported.
 *
 * The optimization and the RAM purge both printed "1 acciones completadas" in
 * their failure toast, and the audit log always headed the list with
 * "Acciones completadas", even for a single step. The count and the wording
 * live here, out of React, so every caller says the same thing and it can be
 * tested once.
 */

/** e.g. "1 acción completada", "0 acciones completadas", "2 acciones completadas". */
export function describeActions(count: number): string {
  return count === 1 ? '1 acción completada' : `${count} acciones completadas`;
}

/** The audit log's list header for those same steps. */
export function actionsHeading(count: number): string {
  return count === 1 ? 'Acción completada' : 'Acciones completadas';
}

/**
 * Texts for an incomplete run, so the caller can pass the active language:
 * `template` gets `{subject}`, `{actions}` and `{failed}`, `many` gets `{count}`.
 */
export interface RunTexts {
  template: string;
  one: string;
  many: string;
}

const SPANISH_RUN_TEXTS: RunTexts = {
  template: '{subject} incompleta: {actions}. {failed}',
  one: '1 acción completada',
  many: '{count} acciones completadas'
};

/** The toast for a run that finished with failures, e.g. "Optimización incompleta: …". */
export function incompleteRunMessage(
  subject: string,
  appliedCount: number,
  failed: string[],
  texts: RunTexts = SPANISH_RUN_TEXTS
): string {
  const actions = appliedCount === 1 ? texts.one : texts.many.replace('{count}', String(appliedCount));
  return texts.template
    .replace('{subject}', subject)
    .replace('{actions}', actions)
    .replace('{failed}', failed.join(' '));
}

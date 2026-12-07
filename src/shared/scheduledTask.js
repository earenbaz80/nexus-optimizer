/**
 * Validation + script building for Windows scheduled-task operations.
 *
 * Security invariant: request body values are NEVER interpolated into a
 * PowerShell script. They are validated against a fixed character set first,
 * and then embedded as single-quoted PowerShell literals with `'` doubled.
 *
 * Kept as plain ESM + JSDoc so `server.ts` and the tests import the same code.
 */

/** Leaf task names: letters, digits, space, dot, underscore, hyphen, parentheses. */
const TASK_NAME_PATTERN = /^[A-Za-z0-9 ._\-()]{1,200}$/;

/** Task folders: must be rooted and end with a backslash, e.g. `\Microsoft\Windows\`. */
const TASK_PATH_PATTERN = /^\\[A-Za-z0-9 ._\-()\\]{0,300}$/;

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidTaskName(value) {
  if (typeof value !== 'string') return false;
  if (!TASK_NAME_PATTERN.test(value)) return false;
  if (value.includes('..')) return false;
  // No leading/trailing whitespace: PowerShell would accept it, but it is
  // never how a real TaskName is stored.
  return value.trim() === value;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidTaskPath(value) {
  if (typeof value !== 'string') return false;
  if (!TASK_PATH_PATTERN.test(value)) return false;
  if (value.includes('..')) return false;
  return value.endsWith('\\');
}

/**
 * Quotes a value as a PowerShell single-quoted literal (no expansion, no
 * substitution). A single quote is escaped by doubling it.
 * @param {string} value
 * @returns {string}
 */
export function quotePowerShellLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Builds the disable-task script. Callers MUST validate both arguments first;
 * the quoting below is defense in depth, not the primary control.
 * @param {string} taskName
 * @param {string} [taskPath]
 * @returns {string}
 */
export function buildDisableScheduledTaskScript(taskName, taskPath = '\\') {
  return `Disable-ScheduledTask -TaskPath ${quotePowerShellLiteral(taskPath)} -TaskName ${quotePowerShellLiteral(taskName)} -ErrorAction Stop | Out-Null; Write-Host "Done"`;
}

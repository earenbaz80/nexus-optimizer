/**
 * Decides whether an uninstall really happened.
 *
 * `executeRealUninstall` reports success when the uninstaller process exited (or
 * the AppX package was removed), which is not proof the application is gone: the
 * process can exit because the user cancelled the wizard, or because it handed
 * the work to another process. The only authority is the host inventory read
 * afterwards, so callers compare against that instead of assuming.
 */

/**
 * @param {string[]} attemptedIds apps whose uninstaller ran
 * @param {string[] | null} hostIds ids the host still reports; null = unreadable
 * @returns {{ confirmedRemoved: string[], stillInstalled: string[] | null }}
 */
export function verifyUninstallOutcome(attemptedIds, hostIds) {
  const attempted = Array.isArray(attemptedIds) ? attemptedIds : [];

  // Unreadable is not the same as empty: keep the app in the list and say so.
  if (!Array.isArray(hostIds)) {
    return { confirmedRemoved: [], stillInstalled: null };
  }

  const present = new Set(hostIds);
  return {
    confirmedRemoved: attempted.filter((id) => !present.has(id)),
    stillInstalled: attempted.filter((id) => present.has(id)),
  };
}

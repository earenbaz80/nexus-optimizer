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
 * Ids the host still reports for the uninstall check, or null when the read
 * cannot prove the removal. The Store list is the only proof for a Store
 * package: if Windows refused that read, a Store package's removal is unknown.
 * @param {{ apps: Array<{ id: string }>, storeUnreadable?: boolean } | null} inventory
 * @param {Array<{ isUwp?: boolean }>} attemptedApps
 * @returns {string[] | null}
 */
export function uninstallHostIds(inventory, attemptedApps) {
  if (!inventory || !Array.isArray(inventory.apps)) return null;
  const tried = Array.isArray(attemptedApps) ? attemptedApps : [];
  if (inventory.storeUnreadable && tried.some((app) => Boolean(app && app.isUwp))) return null;
  return inventory.apps.map((item) => item.id);
}

/**
 * @param {string[]} attemptedIds apps whose uninstaller ran
 * @param {string[] | null} hostIds ids the host still reports; null = unreadable
 * @returns {{ confirmedRemoved: string[], stillInstalled: string[] | null }}
 */
export function verifyUninstallOutcome(attemptedIds, hostIds) {
  const attempted = Array.isArray(attemptedIds) ? attemptedIds : [];

  // Unreadable is not the same as empty, and an empty inventory is not evidence
  // that every installed app disappeared: on a real machine it means the read
  // failed (scanner timeout, uninstaller holding locks). Treat both as unknown
  // and keep the apps, so "no pude confirmarlo" never becomes "se desinstaló".
  if (!Array.isArray(hostIds) || hostIds.length === 0) {
    return { confirmedRemoved: [], stillInstalled: null };
  }

  const present = new Set(hostIds);
  return {
    confirmedRemoved: attempted.filter((id) => !present.has(id)),
    stillInstalled: attempted.filter((id) => present.has(id)),
  };
}

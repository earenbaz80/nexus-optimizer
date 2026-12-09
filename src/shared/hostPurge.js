/**
 * What the Electron host purge reports now.
 *
 * It used to trim the working set of Nexus' own processes through PowerShell
 * (`EmptyWorkingSet`) and measure that drop. The drop was real but cosmetic:
 * the pages go to standby, the host's used memory does not change, and the app
 * paged the same memory back in seconds; it also spawned PowerShell on every
 * click. So the host purge no longer runs or measures anything: it answers
 * "not measured" with the reason, and the JS buffers/caches purge is the only
 * measured action the button reports.
 */

/**
 * @typedef {{ success: boolean, measured: false, scope: null, freedMb: 0, messageKey: string }} HostPurgeResult
 */

/** The host does not translate: the renderer turns this key into text. */
export const HOST_PURGE_NOT_MEASURED_KEY = 'hostPurgeNotMeasured';

/**
 * Builds the result the IPC handler returns: nothing ran, so nothing is claimed.
 *
 * @returns {HostPurgeResult}
 */
export function buildHostPurgeResult() {
  return {
    success: false,
    measured: false,
    scope: null,
    freedMb: 0,
    messageKey: HOST_PURGE_NOT_MEASURED_KEY
  };
}

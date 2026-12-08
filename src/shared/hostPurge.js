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
 * @typedef {{ success: boolean, measured: false, scope: null, freedMb: 0, message: string }} HostPurgeResult
 */

export const HOST_PURGE_NOT_MEASURED_MESSAGE =
  'La purga del working set no se ejecuta ni se mide: recortar el working set no devuelve RAM al host y la app vuelve a paginar la misma memoria. La purga de búferes JS y cachés es la única acción medida.';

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
    message: HOST_PURGE_NOT_MEASURED_MESSAGE
  };
}

/**
 * One queue for every PowerShell child the backend spawns.
 *
 * The UI reads the host from several places at once (telemetry poll, process
 * list, network counters, the cached hardware refresh), and each of those used
 * to spawn its own `powershell.exe`. With the app open that meant six children
 * fighting over the same WMI queries: one process read stalled past 60 s and
 * the HTTP handlers queued behind it stopped answering.
 *
 * Now every spawn in `src/shared/` goes through this gate. At most
 * `MAX_POWERSHELL_CHILDREN` run at the same time and the rest wait in FIFO
 * order, so a burst of reads slows down instead of starving the server.
 */

export const MAX_POWERSHELL_CHILDREN = 2;

let running = 0;
/** @type {{ task: () => Promise<any>, resolve: (value: any) => void, reject: (reason: any) => void }[]} */
const waiting = [];

function pump() {
  while (running < MAX_POWERSHELL_CHILDREN && waiting.length > 0) {
    const job = waiting.shift();
    running += 1;
    Promise.resolve()
      .then(job.task)
      .then(
        (value) => {
          running -= 1;
          pump();
          job.resolve(value);
        },
        (error) => {
          running -= 1;
          pump();
          job.reject(error);
        }
      );
  }
}

/**
 * Runs `task` (which spawns one PowerShell child) once a slot is free.
 * @template T
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
export function runPowerShellSlot(task) {
  return new Promise((resolve, reject) => {
    waiting.push({ task, resolve, reject });
    pump();
  });
}

/** Current queue state, for diagnostics and tests. */
export function powerShellGateStats() {
  return { running, queued: waiting.length, max: MAX_POWERSHELL_CHILDREN };
}

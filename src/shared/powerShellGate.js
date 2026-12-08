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
 *
 * A plain FIFO was not enough: a cleaning run holds a slot for up to 120 s, and
 * a telemetry read that queued behind it waited the whole job just to read a
 * few counters. The queue therefore has two classes — short status reads jump
 * ahead of long jobs, and each class keeps its own FIFO order so nothing is
 * starved.
 */

export const MAX_POWERSHELL_CHILDREN = 2;

/**
 * Who gets the next free slot.
 *
 * - `interactive`: short reads of live state (host info, network counters,
 *   disks, process list). The poll must not wait behind a long job.
 * - `background`: everything else, including the long ones (cleaning, scans).
 *
 * @type {{ INTERACTIVE: 'interactive', BACKGROUND: 'background' }}
 */
export const POWER_SHELL_PRIORITY = {
  INTERACTIVE: 'interactive',
  BACKGROUND: 'background'
};

let running = 0;
/** @type {{ interactive: any[], background: any[] }} */
const waiting = { interactive: [], background: [] };

function takeNextJob() {
  return waiting.interactive.shift() ?? waiting.background.shift() ?? null;
}

function pump() {
  while (running < MAX_POWERSHELL_CHILDREN) {
    const job = takeNextJob();
    if (!job) return;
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
 * @param {'interactive' | 'background'} [priority] short status reads pass first
 * @returns {Promise<T>}
 */
export function runPowerShellSlot(task, priority = POWER_SHELL_PRIORITY.BACKGROUND) {
  return new Promise((resolve, reject) => {
    const queue = priority === POWER_SHELL_PRIORITY.INTERACTIVE ? waiting.interactive : waiting.background;
    queue.push({ task, resolve, reject });
    pump();
  });
}

/** Current queue state, for diagnostics and tests. */
export function powerShellGateStats() {
  return {
    running,
    queued: waiting.interactive.length + waiting.background.length,
    queuedInteractive: waiting.interactive.length,
    queuedBackground: waiting.background.length,
    max: MAX_POWERSHELL_CHILDREN
  };
}

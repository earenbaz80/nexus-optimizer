/**
 * Whitelist of everything the host is allowed to execute for the CLI terminal.
 *
 * Security invariant: user input is NEVER interpolated into a shell command.
 * The client sends a command `id`; this module decides what binary runs and
 * with which fixed argv. Anything not listed here cannot be executed.
 *
 * Kept as plain ESM + JSDoc (not .ts) so the Express server, the Vite/React
 * client AND the Electron main process can import the exact same list.
 */

/**
 * @typedef {'win32' | 'linux'} CommandPlatform
 *
 * @typedef {Object} InProcessContext
 * @property {string} platform
 * @property {string} type
 * @property {string} release
 * @property {string} arch
 * @property {string} hostname
 * @property {string} username
 * @property {number} uptimeSec
 * @property {number} cpuCount
 *
 * @typedef {Object} CommandDefinition
 * @property {string} id
 * @property {string} label
 * @property {string[]} aliases
 * @property {((ctx: InProcessContext) => string)} [inProcess] Resolved inside the current process. No child process is spawned.
 * @property {Partial<Record<CommandPlatform, { bin: string, args: string[] }>>} [exec] Fixed binary + argv. Executed with execFile (no shell).
 */

/**
 * @param {number} seconds
 * @returns {string}
 */
function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${d}d ${h}h ${m}m (${Math.floor(seconds)}s)`;
}

/** @type {CommandDefinition[]} */
export const COMMAND_CATALOG = [
  {
    id: 'sysinfo',
    label: 'System and kernel summary',
    aliases: ['sysinfo', 'uname', 'uname -a', 'ver'],
    inProcess: (ctx) =>
      [
        `OS        : ${ctx.type} ${ctx.release} (${ctx.platform})`,
        `Arch      : ${ctx.arch}`,
        `Host      : ${ctx.hostname}`,
        `User      : ${ctx.username}`,
        `CPU cores : ${ctx.cpuCount}`,
        `Uptime    : ${formatUptime(ctx.uptimeSec)}`
      ].join('\n')
  },
  {
    id: 'hostname',
    label: 'Machine hostname',
    aliases: ['hostname'],
    inProcess: (ctx) => ctx.hostname
  },
  {
    id: 'whoami',
    label: 'Current user',
    aliases: ['whoami'],
    inProcess: (ctx) => ctx.username
  },
  {
    id: 'uptime',
    label: 'System uptime',
    aliases: ['uptime'],
    inProcess: (ctx) => formatUptime(ctx.uptimeSec)
  },
  {
    id: 'nproc',
    label: 'Logical CPU count',
    aliases: ['nproc', 'cpu'],
    inProcess: (ctx) => String(ctx.cpuCount)
  },
  {
    id: 'processes',
    label: 'Running processes',
    aliases: ['ps', 'tasklist', 'get-process'],
    exec: {
      win32: { bin: 'tasklist.exe', args: ['/FO', 'TABLE'] },
      linux: { bin: 'ps', args: ['-eo', 'pid,user,%cpu,%mem,comm', '--sort=-%cpu'] }
    }
  },
  {
    id: 'network-config',
    label: 'Network interface configuration',
    aliases: ['ipconfig', 'ipconfig /all', 'ip', 'ifconfig'],
    exec: {
      win32: { bin: 'ipconfig.exe', args: ['/all'] },
      linux: { bin: 'ip', args: ['addr'] }
    }
  },
  {
    id: 'network-connections',
    label: 'Active network connections',
    aliases: ['netstat', 'netstat -ano'],
    exec: {
      win32: { bin: 'netstat.exe', args: ['-ano'] },
      linux: { bin: 'ss', args: ['-tupn'] }
    }
  },
  {
    id: 'drivers',
    label: 'Installed driver list',
    aliases: ['driverquery', 'drivers'],
    exec: {
      win32: { bin: 'driverquery.exe', args: ['/V', '/FO', 'TABLE'] }
    }
  },
  {
    id: 'disk-usage',
    label: 'Filesystem usage',
    aliases: ['df', 'df -h'],
    exec: {
      win32: { bin: 'wmic.exe', args: ['logicaldisk', 'get', 'Caption,FreeSpace,Size'] },
      linux: { bin: 'df', args: ['-h'] }
    }
  },
  {
    id: 'memory',
    label: 'Memory usage',
    aliases: ['free', 'free -h', 'mem'],
    exec: {
      // The Windows values come from the same WMI class the hardware panel
      // reads, in KB, so the output names its unit.
      win32: {
        bin: 'powershell.exe',
        args: [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          "Get-CimInstance Win32_OperatingSystem | ForEach-Object { 'Total (KB): ' + $_.TotalVisibleMemorySize; 'Free  (KB): ' + $_.FreePhysicalMemory }"
        ]
      },
      linux: { bin: 'free', args: ['-h'] }
    }
  },
  {
    id: 'os-info',
    label: 'Full operating system report',
    aliases: ['systeminfo'],
    exec: {
      win32: { bin: 'systeminfo.exe', args: [] },
      linux: { bin: 'uname', args: ['-a'] }
    }
  }
];

export const COMMAND_IDS = COMMAND_CATALOG.map((c) => c.id);

/**
 * Exact, case-insensitive match on id or alias. Never fuzzy, never prefix.
 * @param {string} input
 * @returns {string | null}
 */
export function resolveCommandId(input) {
  const needle = String(input || '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!needle) return null;
  const hit = COMMAND_CATALOG.find(
    (c) => c.id === needle || c.aliases.some((a) => a.toLowerCase() === needle)
  );
  return hit ? hit.id : null;
}

/**
 * @param {string} id
 * @returns {CommandDefinition | null}
 */
export function getCommandById(id) {
  const needle = String(id || '').trim().toLowerCase();
  return COMMAND_CATALOG.find((c) => c.id === needle) || null;
}

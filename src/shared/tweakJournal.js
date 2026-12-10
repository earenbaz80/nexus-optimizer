import fs from 'fs';
import os from 'os';
import path from 'path';

/**
 * Journal of the tweak state that must survive a restart: the value Windows had
 * before each change, and which tweaks are applied. Undo reads it, so closing
 * the app no longer turns "put it back" into "no previous value was saved".
 *
 * Plain ESM + JSDoc so it can be tested without Windows or elevation.
 */

const VERSION = 1;

/**
 * Where the journal lives. `NEXUS_STATE_FILE` overrides it (tests and the
 * desktop shell); under vitest there is no file unless one is asked for, so a
 * test can never read or write the user's real state.
 * @param {Record<string, string | undefined>} [env]
 * @returns {string | null}
 */
export function defaultTweakStateFile(env = process.env) {
  if (env.NEXUS_STATE_FILE) return env.NEXUS_STATE_FILE;
  if (env.VITEST) return null;
  if (env.APPDATA) return path.join(env.APPDATA, 'nexus-optimizer', 'tweak-state.json');
  const base = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'nexus-optimizer', 'tweak-state.json');
}

/** @returns {{ version: number, registry: Record<string, unknown>, services: Record<string, string | null>, applied: string[] }} */
export function emptyTweakState() {
  return { version: VERSION, registry: {}, services: {}, applied: [] };
}

/** `null` means the read failed; `{ absent: true }` means the value did not exist. */
function isRegistryOriginal(value) {
  if (value === null) return true;
  if (!value || typeof value !== 'object') return false;
  if (value.absent === true) return true;
  return typeof value.kind === 'string' && typeof value.value === 'string';
}

/**
 * Reads the journal. A missing or damaged file is an empty journal, never an
 * exception: the app has to start even if the file was cut by a power loss.
 * @param {string | null} file
 */
export function loadTweakState(file) {
  const state = emptyTweakState();
  if (!file) return state;

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return state;
  }
  if (!parsed || typeof parsed !== 'object') return state;

  const registry = parsed.registry && typeof parsed.registry === 'object' ? parsed.registry : {};
  for (const [key, value] of Object.entries(registry)) {
    if (typeof key === 'string' && key && isRegistryOriginal(value)) state.registry[key] = value;
  }

  const services = parsed.services && typeof parsed.services === 'object' ? parsed.services : {};
  for (const [key, value] of Object.entries(services)) {
    if (typeof key === 'string' && key && (value === null || typeof value === 'string')) {
      state.services[key] = value;
    }
  }

  if (Array.isArray(parsed.applied)) {
    state.applied = parsed.applied.filter((id) => typeof id === 'string' && id);
  }
  return state;
}

/**
 * Writes the journal to a temporary file and renames it: a crash leaves the
 * previous file intact instead of a half-written one.
 * @param {string | null} file
 * @param {{ registry: Record<string, unknown>, services: Record<string, string | null>, applied: string[] }} state
 */
export function saveTweakState(file, state) {
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const body = JSON.stringify(
    { version: VERSION, registry: state.registry, services: state.services, applied: state.applied },
    null,
    2
  );
  fs.writeFileSync(tmp, body, 'utf8');
  fs.renameSync(tmp, file);
}

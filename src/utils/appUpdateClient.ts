import { apiFetch } from './realSystemEngine';

/**
 * Renderer-side update status shared by the header and the settings panel.
 *
 * The startup check runs once; opening Settings reuses that answer and the
 * manual "check" button forces a fresh request. Nothing here downloads or
 * installs: those actions stay behind the explicit button in Settings.
 */
export type AppUpdateStatus = {
  success?: boolean;
  supported?: boolean;
  reason?: string;
  errorKey?: string;
  currentVersion?: string;
  latestVersion?: string;
  available?: boolean;
  installable?: boolean;
  reasonKey?: string;
  releaseUrl?: string;
};

let cached: AppUpdateStatus | null = null;
let inflight: Promise<AppUpdateStatus> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function store(status: AppUpdateStatus): AppUpdateStatus {
  cached = status;
  emit();
  return status;
}

export function getCachedAppUpdate(): AppUpdateStatus | null {
  return cached;
}

export function subscribeAppUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateHasNewVersion(status: AppUpdateStatus | null): boolean {
  return Boolean(
    status &&
      status.success !== false &&
      status.supported !== false &&
      status.available === true
  );
}

export async function fetchAppUpdate(options: { force?: boolean } = {}): Promise<AppUpdateStatus> {
  const force = options.force === true;
  // Always reuse an in-flight request, including a manual force while the
  // startup check is still waiting: only one GitHub lookup runs at a time.
  if (inflight) return inflight;
  if (!force && cached) return cached;

  const request = (async () => {
    try {
      const res = await apiFetch('/api/system/app-update');
      const data = (await res.json().catch(() => ({}))) as AppUpdateStatus;
      if (!res.ok) {
        return store({
          success: false,
          errorKey:
            typeof data.errorKey === 'string' && data.errorKey ? data.errorKey : 'updaterCheckFailed'
        });
      }
      return store(data);
    } catch {
      return store({ success: false, errorKey: 'updaterNetworkError' });
    }
  })();

  inflight = request;
  try {
    return await request;
  } finally {
    if (inflight === request) inflight = null;
  }
}

/** Test helper: forget the cached answer and subscribers. */
export function resetAppUpdateCacheForTests(): void {
  cached = null;
  inflight = null;
  listeners.clear();
}

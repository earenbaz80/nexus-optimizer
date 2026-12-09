import { useCallback, useEffect, useRef, useState } from 'react';
import { getFullSystemReport, type FullSystemReport } from '../utils/hardwareDetector';
import { translateStored } from '../i18n/translations';
import {
  auditRealClientStorage,
  fetchRealHostConfiguration,
  fetchRealHostDrivers,
  fetchRealHostInfo,
  fetchRealHostProcesses,
  fetchRealHostServices,
  fetchRealHostSoftware,
  measureRealPing,
  type RealHostInfo,
  type RealHostProcess
} from '../utils/realSystemEngine';

/**
 * The host layer of SystemContext.
 *
 * It reads the host once, keeps the phase of that read (`idle`, `loading`,
 * `ready`, `error`) and offers a retry. The provider maps the result into the
 * UI state; the screens read the phase. A failed read is an error that the app
 * can report, not "this device is a phone".
 */

export type HostPhase = 'idle' | 'loading' | 'ready' | 'error';

export interface HostInspection {
  report: FullSystemReport;
  host: RealHostInfo;
  audit: Awaited<ReturnType<typeof auditRealClientStorage>>;
  processes: RealHostProcess[];
  drivers: any[];
  software: any[];
  services: any[];
  configs: any[];
  /** null when the ping did not answer; it is not zero milliseconds. */
  pingMs: number | null;
}

/** The local server did not answer: the read returned no host info at all. */
export function hostUnreachableMessage(): string {
  return translateStored('hostUnreachable');
}

export interface HostInspectionState {
  phase: HostPhase;
  /** Readable reason of the last failed read, or null. */
  error: string | null;
  /** Runs the read again and moves the phase to loading. */
  reload: () => Promise<void>;
}

/**
 * @param apply Maps one successful inspection into the UI state. It runs only
 * when the read completes and the host answered.
 */
export function useHostInspection(apply: (inspection: HostInspection) => void): HostInspectionState {
  const [phase, setPhase] = useState<HostPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const applyRef = useRef(apply);
  const runRef = useRef(0);

  useEffect(() => {
    applyRef.current = apply;
  });

  const reload = useCallback(async () => {
    runRef.current += 1;
    const runId = runRef.current;
    setPhase('loading');
    setError(null);

    try {
      const [
        report,
        audit,
        host,
        processes,
        drivers,
        software,
        services,
        configs,
        ping
      ] = await Promise.all([
        getFullSystemReport(),
        auditRealClientStorage(),
        fetchRealHostInfo(),
        fetchRealHostProcesses(),
        fetchRealHostDrivers(),
        fetchRealHostSoftware(),
        fetchRealHostServices(),
        fetchRealHostConfiguration(),
        measureRealPing()
      ]);

      // A slower, older read must not overwrite the newer one.
      if (runId !== runRef.current) return;

      if (!host) {
        setError(hostUnreachableMessage());
        setPhase('error');
        return;
      }

      applyRef.current({
        report,
        audit,
        host,
        processes,
        drivers,
        software,
        services,
        configs,
        pingMs: ping?.latencyMs ?? null
      });
      setPhase('ready');
    } catch (err) {
      if (runId !== runRef.current) return;
      console.error('Host inspection failed:', err);
      setError(err instanceof Error ? err.message : String(err));
      setPhase('error');
    }
  }, []);

  // One read at mount; the retry is the user's.
  useEffect(() => {
    void reload();
  }, [reload]);

  return { phase, error, reload };
}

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
 *
 * The read goes in three steps: the host reading draws the app, the client
 * probes (report, storage audit, ping) follow, and the inventories (processes,
 * drivers, software, services, configuration) fill in last. None of them block
 * the screen after the host answers.
 */

export type HostPhase = 'idle' | 'loading' | 'ready' | 'error';

export interface HostInspection {
  /** null on the first pass, while the client probe is still running. */
  report: FullSystemReport | null;
  host: RealHostInfo;
  /** null on the first pass, with the report. */
  audit: Awaited<ReturnType<typeof auditRealClientStorage>> | null;
  /** false until the inventories (drivers, software, apps, services) arrived. */
  listsReady: boolean;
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
      // First read: only the host reading, which is what the header needs. It
      // answers in about a second; the client probe below takes several, and
      // waiting for it kept the app on the POST card for about ten seconds.
      const host = await fetchRealHostInfo();

      // A slower, older read must not overwrite the newer one.
      if (runId !== runRef.current) return;

      if (!host) {
        setError(hostUnreachableMessage());
        setPhase('error');
        return;
      }

      applyRef.current({
        report: null,
        audit: null,
        host,
        listsReady: false,
        processes: [],
        drivers: [],
        software: [],
        services: [],
        configs: [],
        pingMs: null
      });
      setPhase('ready');

      // Second read: the client probes that depend on the renderer. A failure
      // here keeps the host reading on screen; the app stays usable without it.
      let report: Awaited<ReturnType<typeof getFullSystemReport>>;
      let audit: Awaited<ReturnType<typeof auditRealClientStorage>>;
      let ping: Awaited<ReturnType<typeof measureRealPing>>;
      try {
        [report, audit, ping] = await Promise.all([
          getFullSystemReport(),
          auditRealClientStorage(),
          measureRealPing()
        ]);
      } catch (err) {
        console.warn('Client probe failed:', err);
        return;
      }

      if (runId !== runRef.current) return;

      applyRef.current({
        report,
        audit,
        host,
        listsReady: false,
        processes: [],
        drivers: [],
        software: [],
        services: [],
        configs: [],
        pingMs: ping?.latencyMs ?? null
      });

      // Third read: the lists fill in behind the screen. A failure here keeps
      // the host reading on screen instead of replacing it with the error card.
      let lists: {
        processes: Awaited<ReturnType<typeof fetchRealHostProcesses>>;
        drivers: any[];
        software: any[];
        services: any[];
        configs: any[];
      };
      try {
        const [processes, drivers, software, services, configs] = await Promise.all([
          fetchRealHostProcesses(),
          fetchRealHostDrivers(),
          fetchRealHostSoftware(),
          fetchRealHostServices(),
          fetchRealHostConfiguration()
        ]);
        lists = { processes, drivers, software, services, configs };
      } catch (err) {
        console.warn('Host inventory read failed:', err);
        return;
      }

      if (runId !== runRef.current) return;
      applyRef.current({
        report,
        audit,
        host,
        listsReady: true,
        ...lists,
        pingMs: ping?.latencyMs ?? null
      });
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

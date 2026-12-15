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
  fetchRealHostRegisteredApps,
  fetchRealHostStoreApps,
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
  /** false until every inventory arrived. */
  listsReady: boolean;
  /**
   * Which inventory already arrived. Each screen reads its own entry: an empty
   * list whose flag is false means "not read yet", not "none installed".
   */
  inventoryReady: {
    processes: boolean;
    drivers: boolean;
    software: boolean;
    /** false while the Store packages are still on their way. */
    storeApps: boolean;
    services: boolean;
    configs: boolean;
  };
  /** True when Windows refused or failed the Store package read. */
  storeAppsUnreadable: boolean;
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

      const noLists = { processes: false, drivers: false, software: false, storeApps: false, services: false, configs: false };

      applyRef.current({
        report: null,
        audit: null,
        host,
        listsReady: false,
        inventoryReady: noLists,
        processes: [],
        drivers: [],
        software: [],
        services: [],
        configs: [],
        pingMs: null,
        storeAppsUnreadable: false
      });
      setPhase('ready');

      // Each inventory is applied as soon as it arrives, after the report:
      // the screens stop saying "reading" one by one, and an empty list is
      // never published before its flag is true.
      const lists: {
        processes: RealHostProcess[];
        drivers: any[];
        software: any[];
        services: any[];
        configs: any[];
      } = { processes: [], drivers: [], software: [], services: [], configs: [] };
      const ready = { ...noLists };
      let report: Awaited<ReturnType<typeof getFullSystemReport>> | null = null;
      let audit: Awaited<ReturnType<typeof auditRealClientStorage>> | null = null;
      let ping: Awaited<ReturnType<typeof measureRealPing>> | null = null;
      let reportApplied = false;
      let storeUnreadable = false;

      // The report draws the rest of the screen; a partial list waits for it so
      // no inventory is published while the host reading is still alone.
      const publish = () => {
        if (!reportApplied || !report || runId !== runRef.current) return;
        applyRef.current({
          report,
          audit,
          host,
          listsReady: ready.processes && ready.drivers && ready.software && ready.storeApps && ready.services && ready.configs,
          inventoryReady: { ...ready },
          ...lists,
          pingMs: ping?.latencyMs ?? null,
          storeAppsUnreadable: ready.storeApps && storeUnreadable
        });
      };

      const load = (key: keyof typeof lists, fetcher: () => Promise<any>) =>
        fetcher().then(
          (value) => {
            lists[key] = value;
            ready[key] = true;
            publish();
          },
          (err) => console.warn(`Host inventory read failed (${key}):`, err)
        );

      // Second read: the client probes that depend on the renderer. A failure
      // here keeps the host reading on screen; the app stays usable without it.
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
      reportApplied = true;
      // Publishes the report before any list: the lists start now, so they do
      // not compete with the probe's own PowerShell reads.
      publish();
      // The startup list takes the first slot: the boot screen waits for it.
      void load('services', fetchRealHostServices);
      // The drivers follow it. The process list is the only other read of the
      // batch that asks WMI, so it starts after the driver query answers: two
      // CIM queries at once make each one slower.
      const driversLoaded = load('drivers', fetchRealHostDrivers);
      const softwareLoaded = load('software', fetchRealHostRegisteredApps);
      // The Store packages start here, with the registry list, not after it:
      // waiting for the registry pushed the uninstaller two seconds later, and
      // the two queries do not read the same keys. They merge when both are in.
      const storeLoaded = fetchRealHostStoreApps();
      void driversLoaded.then(() => {
        void load('processes', fetchRealHostProcesses);
      });
      void load('configs', fetchRealHostConfiguration);
      void Promise.all([softwareLoaded, storeLoaded]).then(
        ([, store]) => {
          if (runId !== runRef.current || !ready.software) return;
          if (store === null) {
            // Refused or failed read: the registry list stays and the screen
            // says the Store list could not be read, not that it has 0 apps.
            storeUnreadable = true;
            ready.storeApps = true;
            publish();
            return;
          }
          // A package the registry also lists is one program. Store rows with
          // the same visible name but different packages are both real, so they
          // are deduped by package instead of by name.
          const registryNames = new Set(lists.software.map((app: any) => String(app?.name || '').toLowerCase()));
          const seenPackages = new Set<string>();
          const extra = store.filter((app: any) => {
            const name = String(app?.name || '').toLowerCase();
            if (!name || registryNames.has(name)) return false;
            const pkg = String(app?.packageName || app?.id || name).toLowerCase();
            if (seenPackages.has(pkg)) return false;
            seenPackages.add(pkg);
            return true;
          });
          if (extra.length) lists.software = [...lists.software, ...extra];
          ready.storeApps = true;
          publish();
        },
        (err) => {
          // A failed package read ends the wait: the registry list is the
          // answer, and the screen says the Store list could not be read.
          storeUnreadable = true;
          ready.storeApps = true;
          console.warn('Host inventory read failed (storeApps):', err);
          publish();
        }
      );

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

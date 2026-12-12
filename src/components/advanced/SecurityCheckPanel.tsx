import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useSystem } from '../../context/SystemContext';
import { apiFetch } from '../../utils/realSystemEngine';
import { hostText } from '../../shared/hostMessages';

interface SecurityChecks {
  defender: { available: boolean; enabled?: boolean; realTime?: boolean };
  firewall: { available: boolean; on?: number; total?: number };
  uac: { available: boolean; enabled?: boolean; prompt?: number | null };
  smartScreen: { available: boolean; explorer?: string; appHost?: boolean | null };
  bitLocker: { available: boolean; protected?: number; total?: number };
  updates: { available: boolean; pending?: number };
}

/** ok = as it should be, warn = partly off, off = off, none = could not read. */
type Tone = 'ok' | 'warn' | 'off' | 'none';

interface Row {
  key: string;
  label: string;
  state: string;
  detail: string;
  tone: Tone;
}

export const SecurityCheckPanel: React.FC = () => {
  const { t, showToast } = useSystem();
  const [checks, setChecks] = useState<SecurityChecks | null>(null);
  const [loading, setLoading] = useState(false);
  const [updatesLoading, setUpdatesLoading] = useState(false);

  // The update search can take up to 90 seconds: it asks on its own and fills
  // the last row when it ends, so the other five never wait for it.
  const loadUpdates = async () => {
    setUpdatesLoading(true);
    try {
      const res = await apiFetch('/api/system/security/updates');
      const data = await res.json();
      const updates = data?.success && data.updates ? data.updates : { available: false };
      setChecks((prev) => (prev ? { ...prev, updates } : prev));
    } catch {
      setChecks((prev) => (prev ? { ...prev, updates: { available: false } } : prev));
    } finally {
      setUpdatesLoading(false);
    }
  };

  const run = async () => {
    setLoading(true);
    void loadUpdates();
    try {
      const res = await apiFetch('/api/system/security/checks');
      const data = await res.json();
      if (!data.success || !data.checks) {
        showToast(data.errorKey ? t(data.errorKey) : t('secScanFailed'));
        return;
      }
      const quick = data.checks as SecurityChecks;
      // A search that answered first keeps its value.
      setChecks((prev) => ({ ...quick, ...(prev?.updates ? { updates: prev.updates } : {}) }));
    } catch {
      showToast(t('secErrRead'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows: Row[] = [];
  if (checks) {
    const defender = checks.defender;
    rows.push({
      key: 'defender',
      label: t('secDefender'),
      state: !defender?.available
        ? t('secUnavailable')
        : defender.enabled && defender.realTime
          ? t('secOn')
          : defender.enabled
            ? t('secPartial')
            : t('secOff'),
      detail: '',
      tone: !defender?.available ? 'none' : defender.enabled && defender.realTime ? 'ok' : defender.enabled ? 'warn' : 'off'
    });

    const firewall = checks.firewall;
    const on = firewall?.on ?? 0;
    const total = firewall?.total ?? 0;
    rows.push({
      key: 'firewall',
      label: t('secFirewall'),
      state: !firewall?.available
        ? t('secUnavailable')
        : total > 0 && on === total
          ? t('secOn')
          : on > 0
            ? t('secPartial')
            : t('secOff'),
      detail: firewall?.available ? hostText({ key: 'secFirewallDetail', params: { on, total } }, t) : '',
      tone: !firewall?.available ? 'none' : total > 0 && on === total ? 'ok' : on > 0 ? 'warn' : 'off'
    });

    const uac = checks.uac;
    const prompt = uac?.prompt ?? null;
    const promptKey =
      prompt === 0 ? 'secUacNone' : prompt === 1 || prompt === 3 ? 'secUacCredentials' : 'secUacConsent';
    rows.push({
      key: 'uac',
      label: t('secUac'),
      state: !uac?.available ? t('secUnavailable') : uac.enabled ? t('secOn') : t('secOff'),
      detail: uac?.available && uac.enabled ? t(promptKey) : '',
      tone: !uac?.available ? 'none' : uac.enabled ? 'ok' : 'off'
    });

    const smartScreen = checks.smartScreen;
    const explorerValue = (smartScreen?.explorer || '').toLowerCase();
    const hasExplorerValue = explorerValue !== '';
    const explorerOn = hasExplorerValue && explorerValue !== '0' && explorerValue !== 'off';
    const appsOn = smartScreen?.appHost === true;
    // Windows 11 often keeps only the apps value; judge by what is there.
    let smartTone: Tone = 'none';
    if (smartScreen?.available) {
      if (!hasExplorerValue) smartTone = appsOn ? 'ok' : 'off';
      else if (explorerOn && appsOn) smartTone = 'ok';
      else if (explorerOn || appsOn) smartTone = 'warn';
      else smartTone = 'off';
    }
    rows.push({
      key: 'smartScreen',
      label: t('secSmartScreen'),
      state:
        smartTone === 'none'
          ? t('secUnavailable')
          : smartTone === 'ok'
            ? t('secOn')
            : smartTone === 'warn'
              ? t('secPartial')
              : t('secOff'),
      detail: '',
      tone: smartTone
    });

    const bitLocker = checks.bitLocker;
    const protectedVolumes = bitLocker?.protected ?? 0;
    const volumes = bitLocker?.total ?? 0;
    rows.push({
      key: 'bitLocker',
      label: t('secBitLocker'),
      state: !bitLocker?.available
        ? t('secUnavailable')
        : volumes > 0 && protectedVolumes === volumes
          ? t('secOn')
          : protectedVolumes > 0
            ? t('secPartial')
            : t('secOff'),
      detail: !bitLocker?.available
        ? ''
        : volumes === 0
          ? t('secBitLockerNone')
          : hostText({ key: 'secBitLockerDetail', params: { protected: protectedVolumes, total: volumes } }, t),
      tone: !bitLocker?.available ? 'none' : volumes > 0 && protectedVolumes === volumes ? 'ok' : protectedVolumes > 0 ? 'warn' : 'off'
    });

    const updates = checks.updates;
    rows.push({
      key: 'updates',
      label: t('secUpdates'),
      state: updatesLoading
        ? t('secRunning')
        : !updates?.available
          ? t('secUnavailable')
          : (updates.pending ?? 0) === 0
            ? t('secUpdatesNone')
            : hostText({ key: 'secUpdatesDetail', params: { count: updates.pending ?? 0 } }, t),
      detail: '',
      tone: updatesLoading ? 'none' : !updates?.available ? 'none' : (updates.pending ?? 0) === 0 ? 'ok' : 'warn'
    });
  }

  const toneClass = (tone: Tone): string =>
    tone === 'ok'
      ? 'text-emerald-300'
      : tone === 'warn'
        ? 'text-amber-300'
        : tone === 'off'
          ? 'text-rose-300'
          : 'text-slate-400 border-slate-500';

  return (
    <div className="space-y-2 font-mono">
      <div className="border-2 border-cyan-400 bg-[var(--panel-bar)] p-2 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-yellow-300 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>{t('secTitle')}</span>
            </h3>
            <p className="text-[11px] text-slate-300 mt-1">{t('secSubtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => void run()}
            disabled={loading}
            className="px-2 py-1 text-[11px] font-bold bg-cyan-400 text-black hover:bg-cyan-300 disabled:opacity-60 cursor-pointer flex items-center gap-1 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? t('secRunning') : t('secRun')}</span>
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="text-[11px] text-slate-300 p-1">{loading ? t('secRunning') : t('secUnavailable')}</p>
        ) : (
          <div className="divide-y divide-cyan-900/60">
            {rows.map((row) => (
              <div key={row.key} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 text-[11px]">
                <span className="text-slate-200 w-40 shrink-0">{row.label}</span>
                <span className={`font-bold ${toneClass(row.tone)}`}>{row.state}</span>
                {row.detail && <span className="text-slate-400">{row.detail}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

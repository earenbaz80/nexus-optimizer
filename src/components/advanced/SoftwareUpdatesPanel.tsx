import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { apiFetch } from '../../utils/realSystemEngine';
import { responseText } from '../../shared/hostMessages';
import { RefreshCw, ArrowUpCircle } from 'lucide-react';

interface SoftwareUpdate {
  id: string;
  name: string;
  current: string;
  available: string;
  source: string;
}

interface UpdatesReply {
  success?: boolean;
  available?: boolean;
  updates?: SoftwareUpdate[];
  note?: string;
  error?: string;
  errorKey?: string;
}

export const SoftwareUpdatesPanel: React.FC = () => {
  const { showToast, t } = useSystem();
  const [updates, setUpdates] = useState<SoftwareUpdate[]>([]);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const scan = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/system/software/updates');
      const data = (await res.json()) as UpdatesReply;
      if (data.success === false) {
        setUpdates([]);
        setAvailable(null);
        showToast(responseText(data, t, t('advSoftError')));
        return;
      }
      setAvailable(data.available !== false);
      setUpdates(Array.isArray(data.updates) ? data.updates : []);
      setChecked(true);
      if (data.note) showToast(data.note);
    } catch {
      showToast(t('advSoftError'));
    } finally {
      setLoading(false);
    }
  };

  const install = async (id: string) => {
    if (!window.confirm(t('advSoftConfirm'))) return;
    setBusyId(id);
    try {
      const res = await apiFetch('/api/system/software/updates/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      const data = (await res.json()) as UpdatesReply & { id?: string };
      if (data.success) {
        showToast(t('advSoftInstallDone').replace('{id}', data.id || id), true);
        // Only a valid reply is worth a new list: a failed reload would erase it.
        await scan();
      } else {
        showToast(responseText(data, t, t('advSoftInstallFailed').replace('{id}', id)));
      }
    } catch {
      showToast(t('advSoftInstallFailed').replace('{id}', id));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="border-2 border-cyan-400 bg-[var(--panel-bar)] p-2 space-y-2">
        <div className="flex items-start justify-between gap-2 border-b border-cyan-500/40 pb-1.5">
          <div>
            <h3 className="text-sm font-bold text-yellow-300 tracking-wide">{t('advSoftTitle')}</h3>
            <p className="text-[11px] text-slate-300 leading-relaxed">{t('advSoftSubtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => void scan()}
            disabled={loading}
            className="shrink-0 px-2 py-1 text-[11px] font-bold border border-cyan-400 bg-cyan-950 text-cyan-200 hover:bg-cyan-800 disabled:opacity-60 cursor-pointer flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? t('advSoftScanning') : t('advSoftScan')}</span>
          </button>
        </div>

        {available === false && (
          <p className="text-[11px] text-yellow-200 bg-[var(--panel-deep)] border border-yellow-600/60 p-2">
            {t('advSoftUnavailable')}
          </p>
        )}

        {checked && available !== false && updates.length === 0 && (
          <p className="text-[11px] text-emerald-200 bg-[var(--panel-deep)] border border-emerald-600/60 p-2">
            {t('advSoftNone')}
          </p>
        )}

        {updates.length > 0 && (
          <div className="overflow-x-auto">
            <div className="text-[11px] text-cyan-200 pb-1">
              {t('advSoftCount').replace('{count}', String(updates.length))}
            </div>
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-[var(--table-head)] text-black">
                  <th className="text-left px-1.5 py-1 font-bold">{t('advSoftName')}</th>
                  <th className="text-left px-1.5 py-1 font-bold">{t('advSoftCurrent')}</th>
                  <th className="text-left px-1.5 py-1 font-bold">{t('advSoftAvailable')}</th>
                  <th className="text-left px-1.5 py-1 font-bold">{t('advSoftId')}</th>
                  <th className="text-right px-1.5 py-1 font-bold">{t('advSoftAction')}</th>
                </tr>
              </thead>
              <tbody>
                {updates.map((row) => (
                  <tr key={row.id} className="border-b border-cyan-800/60 text-slate-200">
                    <td className="px-1.5 py-1">{row.name}</td>
                    <td className="px-1.5 py-1 text-slate-400">{row.current || '—'}</td>
                    <td className="px-1.5 py-1 text-emerald-300">{row.available || '—'}</td>
                    <td className="px-1.5 py-1 text-cyan-300 break-all">{row.id}</td>
                    <td className="px-1.5 py-1 text-right">
                      <button
                        type="button"
                        onClick={() => void install(row.id)}
                        disabled={busyId !== null}
                        className="px-1.5 py-0.5 text-[10px] font-bold border border-emerald-400 text-emerald-200 hover:bg-emerald-900 disabled:opacity-60 cursor-pointer inline-flex items-center gap-1"
                      >
                        <ArrowUpCircle className="w-3 h-3" />
                        <span>{busyId === row.id ? t('advSoftUpdating') : t('advSoftUpdate')}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

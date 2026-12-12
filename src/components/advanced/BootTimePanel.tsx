import React, { useCallback, useEffect, useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { apiFetch } from '../../utils/realSystemEngine';
import { responseText } from '../../shared/hostMessages';
import { Clock, RefreshCw, AlertTriangle } from 'lucide-react';

interface BootSample {
  startedAt: string;
  durationMs: number;
}

interface BootResponse {
  success: boolean;
  samples: BootSample[];
  lastBootAt?: string;
  needsAdmin?: boolean;
  errorKey?: string;
  error?: string;
}

/** Seconds with one decimal, from the milliseconds Windows reports. */
function toSeconds(ms: number): string {
  return (ms / 1000).toFixed(1);
}

export const BootTimePanel: React.FC = () => {
  const { t, showToast } = useSystem();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<BootResponse | null>(null);
  const [failure, setFailure] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setFailure('');
    try {
      const res = await apiFetch('/api/system/boot-times');
      const body = (await res.json()) as BootResponse;
      setData(body);
      if (!body.success && !body.needsAdmin) {
        setFailure(responseText(body, t, t('advBootError')));
      }
    } catch {
      setFailure(t('advBootError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const samples = data?.samples ?? [];
  const last = samples[0];

  return (
    <div className="space-y-3 font-mono">
      <div className="border-2 border-cyan-400 bg-[var(--panel-bar)] p-3 space-y-2">
        <div className="flex items-center justify-between border-b border-cyan-500/50 pb-1">
          <h3 className="text-[13px] font-bold text-yellow-300 flex items-center gap-2">
            <Clock className="w-4 h-4 text-cyan-300" />
            {t('advBootTitle')}
          </h3>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="px-2 py-1 text-[11px] font-bold bg-cyan-400 text-black hover:bg-cyan-300 disabled:opacity-60 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('advBootRefresh')}
          </button>
        </div>
        <p className="text-[11px] text-slate-300">{t('advBootSubtitle')}</p>

        {loading && <p className="text-[11px] text-cyan-300">{t('advBootLoading')}</p>}

        {!loading && failure && (
          <p className="text-[11px] text-rose-300 border border-rose-500 bg-[var(--danger-surface)] p-2 break-words">
            {failure}
          </p>
        )}

        {!loading && data?.needsAdmin && (
          <p className="text-[11px] text-amber-200 border border-amber-500 bg-[var(--danger-surface)] p-2 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              {t('advBootNeedsAdmin')}
              {data.error ? ` — ${data.error}` : ''}
            </span>
          </p>
        )}

        {!loading && !data?.needsAdmin && last && (
          <div className="border border-cyan-600 bg-[var(--panel-softest)] p-2 space-y-1">
            <div className="text-[11px] text-cyan-200">{t('advBootLast')}</div>
            <div className="text-2xl font-black text-cyan-300 font-orbitron tracking-wider">
              {toSeconds(last.durationMs)} {t('advBootUnit')}
            </div>
            <div className="text-[11px] text-slate-300">
              {t('advBootStarted')}: {new Date(last.startedAt).toLocaleString()}
            </div>
          </div>
        )}

        {/* Only a successful read can say the log has no starts: a failed read
            already shows its reason above, and two messages would contradict. */}
        {!loading && !failure && !data?.needsAdmin && data?.success === true && !last && (
          <p className="text-[11px] text-slate-300 border border-cyan-700/60 p-2">{t('advBootNoSamples')}</p>
        )}

        {!loading && data?.lastBootAt && (
          <p className="text-[10px] text-slate-400">
            {t('advBootUptime')}: {new Date(data.lastBootAt).toLocaleString()}
          </p>
        )}
      </div>

      {samples.length > 0 && (
        <div className="border-2 border-cyan-400 bg-[var(--panel-bar)] p-3">
          <h4 className="text-[12px] font-bold text-yellow-300 mb-1">{t('advBootSamples')}</h4>
          <table className="w-full text-[11px] text-slate-200">
            <thead>
              <tr className="bg-[var(--table-head)] text-black">
                <th className="text-left px-1.5 py-0.5 font-bold">{t('advBootStarted')}</th>
                <th className="text-right px-1.5 py-0.5 font-bold">{t('advBootDuration')}</th>
              </tr>
            </thead>
            <tbody>
              {samples.map((sample, index) => (
                <tr key={`${sample.startedAt}-${index}`} className="border-b border-cyan-800/50">
                  <td className="px-1.5 py-0.5">{new Date(sample.startedAt).toLocaleString()}</td>
                  <td className="px-1.5 py-0.5 text-right text-cyan-300 font-bold">
                    {toSeconds(sample.durationMs)} {t('advBootUnit')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[10px] text-slate-400 mt-1">{t('advBootNote')}</p>
        </div>
      )}
    </div>
  );
};

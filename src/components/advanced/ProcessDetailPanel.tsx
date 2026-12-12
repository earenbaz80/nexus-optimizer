import React, { useCallback, useEffect, useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { apiFetch } from '../../utils/realSystemEngine';
import { responseText } from '../../shared/hostMessages';

interface HostProcessRow {
  pid: number;
  name: string;
  cpuSeconds: number | null;
  workingSetBytes: number | null;
}

/** Bytes to a readable megabyte figure; a missing read stays unknown. */
function formatMemory(bytes: number | null): string {
  if (bytes === null) return '—';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCpu(seconds: number | null): string {
  if (seconds === null) return '—';
  return seconds.toFixed(1);
}

export const ProcessDetailPanel: React.FC = () => {
  const { showToast, t } = useSystem();
  const [processes, setProcesses] = useState<HostProcessRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [command, setCommand] = useState('');
  const [opening, setOpening] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/system/processes/details');
      const data = await res.json();
      if (!data.success) {
        showToast(responseText(data, t, t('advProcError')));
        setProcesses([]);
        return;
      }
      setProcesses(Array.isArray(data.processes) ? data.processes : []);
    } catch {
      showToast(t('advProcError'));
    } finally {
      setLoading(false);
    }
  }, [showToast, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const openTask = async () => {
    if (!command.trim()) return;
    setOpening(true);
    try {
      const res = await apiFetch('/api/system/processes/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command })
      });
      const data = await res.json();
      showToast(responseText(data, t, t('advProcTaskOpened')), Boolean(data.success));
      if (data.success) setCommand('');
    } catch {
      showToast(t('advProcTaskError'));
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title={t('advProcTitle')}>
        <CollapsibleSection id="adv-processes" title={t('advProcTitle')} contentClassName="space-y-2">
          <p className="text-xs text-slate-300">{t('advProcDesc')}</p>
          <p className="text-[11px] text-yellow-300 border border-yellow-500/40 bg-[var(--panel-sunken)] p-2">
            {t('advProcSnapshot')}
          </p>

          <div className="flex items-center gap-2">
            <button
              onClick={() => void load()}
              disabled={loading}
              className="px-3 py-1.5 text-xs font-bold bg-cyan-400 text-black border border-white hover:bg-cyan-300 cursor-pointer disabled:opacity-50"
            >
              {loading ? t('advProcLoading') : t('advProcRefresh')}
            </button>
            {processes.length > 0 && (
              <span className="text-[11px] text-slate-400">{processes.length}</span>
            )}
          </div>

          <div className="overflow-x-auto border border-cyan-800">
            <table className="w-full text-xs">
              <thead className="bg-[var(--table-head)] text-black">
                <tr>
                  <th className="px-2 py-1 text-left font-bold">{t('advProcColPid')}</th>
                  <th className="px-2 py-1 text-left font-bold">{t('advProcColName')}</th>
                  <th className="px-2 py-1 text-right font-bold">{t('advProcColCpu')}</th>
                  <th className="px-2 py-1 text-right font-bold">{t('advProcColMemory')}</th>
                </tr>
              </thead>
              <tbody>
                {processes.map((proc) => (
                  <tr key={`${proc.pid}-${proc.name}`} className="border-t border-cyan-900/60">
                    <td className="px-2 py-1 text-slate-400">{proc.pid}</td>
                    <td className="px-2 py-1 text-white truncate max-w-[16rem]">{proc.name}</td>
                    <td className="px-2 py-1 text-right text-cyan-300">{formatCpu(proc.cpuSeconds)}</td>
                    <td className="px-2 py-1 text-right text-slate-300">{formatMemory(proc.workingSetBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && processes.length === 0 && (
              <p className="p-2 text-xs text-slate-400">{t('advProcEmpty')}</p>
            )}
          </div>

          <div className="border-t border-cyan-800/60 pt-2 space-y-2">
            <p className="text-xs font-bold text-yellow-300">{t('advProcTaskTitle')}</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                placeholder={t('advProcTaskPlaceholder')}
                maxLength={260}
                className="flex-1 px-2 py-1.5 text-xs bg-[var(--panel-sunken)] border border-cyan-800 text-white placeholder:text-slate-500 focus:border-cyan-400 outline-none"
              />
              <button
                onClick={() => void openTask()}
                disabled={opening || !command.trim()}
                className="px-3 py-1.5 text-xs font-bold bg-cyan-400 text-black border border-white hover:bg-cyan-300 cursor-pointer disabled:opacity-50"
              >
                {opening ? t('advProcLoading') : t('advProcTaskOpen')}
              </button>
            </div>
          </div>
        </CollapsibleSection>
      </LiquidGlassCard>
    </div>
  );
};

import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { rankProcessesByMemory, memorySharePercent } from '../../shared/memoryProcesses';
import { MemoryStick, AlertTriangle, X } from 'lucide-react';
import type { ProcessItem } from '../../types/system';

const TOP_PROCESSES = 6;

/**
 * The host process list (the same data `/api/system/processes` serves) ranked by
 * real memory use, with a kill that only runs after an explicit confirmation.
 * This is the action that actually changes the host's RAM; the JS buffers purge
 * cannot.
 */
export const MemoryPanel: React.FC = () => {
  const { processes, killProcess, hostInfo, telemetry, language, t } = useSystem();
  const [pending, setPending] = useState<ProcessItem | null>(null);
  const [killing, setKilling] = useState(false);

  const totalMemMb =
    typeof hostInfo?.totalMemMb === 'number' && hostInfo.totalMemMb > 0
      ? hostInfo.totalMemMb
      : telemetry.ramTotalGb
        ? telemetry.ramTotalGb * 1024
        : null;

  const top = rankProcessesByMemory(processes, TOP_PROCESSES);

  const confirmKill = async () => {
    if (!pending || killing) return;
    setKilling(true);
    try {
      await killProcess(pending.pid);
    } finally {
      setKilling(false);
      setPending(null);
    }
  };

  return (
    <CollapsibleSection
      id="monitor-top-memory"
      title={t('memPanelTitle')}
      icon={<MemoryStick className="w-3.5 h-3.5" />}
      badge={top.length > 0 ? t('memPanelBadgeTop').replace('{count}', String(top.length)) : t('memPanelBadgeEmpty')}
      subtitle={t('memPanelSubtitle')}
      contentClassName="pt-2"
    >
      <div className="border border-cyan-500/50 bg-[var(--panel-soft)]">
        {top.length === 0 ? (
          <p className="p-3 text-[11px] text-slate-300">
            {t('memPanelEmpty')}
          </p>
        ) : (
          <div className="divide-y divide-cyan-500/20">
            {top.map((proc) => {
              const share = memorySharePercent(proc.memoryMb, totalMemMb);
              return (
                <div key={proc.pid} className="p-2 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-white font-bold truncate">{proc.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono shrink-0">PID {proc.pid}</span>
                      {proc.isSystem && (
                        <span className="text-[9px] text-amber-300 border border-amber-500/50 px-1 shrink-0">{t('memPanelSystemBadge')}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-yellow-300 font-bold tabular-nums">{proc.memoryMb} MB</span>
                      <button
                        type="button"
                        onClick={() => setPending(proc)}
                        className="px-2 py-0.5 text-[10px] font-bold bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500/40 cursor-pointer"
                        title={t('memPanelKillTitle').replace('{name}', proc.name).replace('{pid}', String(proc.pid))}
                      >
                        {t('memPanelKill')}
                      </button>
                    </div>
                  </div>
                  <div className="h-1.5 bg-[var(--chrome)] border border-cyan-800/60">
                    <div
                      className="h-full bg-yellow-400"
                      style={{ width: share === null ? '0%' : `${Math.min(100, Math.max(2, share))}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {share === null
                      ? t('memPanelRamUnknown')
                      : t('memPanelRamShare').replace(
                          '{share}',
                          share.toLocaleString(language, { maximumFractionDigits: 1 })
                        )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="p-2 border-t border-cyan-500/30 text-[10px] text-slate-400">
          {t('memPanelFootnote')}
        </p>
      </div>

      {pending && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPending(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="memory-kill-title"
            className="w-full max-w-md border-2 border-rose-400 bg-[var(--chrome)] p-4 space-y-3 font-mono shadow-[0_0_25px_rgba(244,63,94,0.4)]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-rose-500/50 pb-2">
              <h3 id="memory-kill-title" className="text-sm font-bold text-rose-300 uppercase tracking-wide flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> {t('memPanelConfirmAction')}
              </h3>
              <button
                type="button"
                onClick={() => setPending(null)}
                className="p-0.5 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                aria-label={t('memPanelCancel')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-xs text-slate-200">
              {t('memPanelConfirm')
                .replace('{name}', pending.name)
                .replace('{pid}', String(pending.pid))
                .replace('{mb}', String(pending.memoryMb))}
            </p>

            {pending.isSystem && (
              <p className="text-[11px] text-amber-300 border border-amber-500/60 bg-amber-500/10 p-2">
                {t('memPanelSystemWarning')}
              </p>
            )}

            <p className="text-[10px] text-slate-400">
              {t('memPanelMemoryNote')}
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPending(null)}
                disabled={killing}
                className="px-3 py-1.5 text-xs font-bold border border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/20 cursor-pointer disabled:opacity-50"
              >
                {t('memPanelCancel')}
              </button>
              <button
                type="button"
                onClick={confirmKill}
                disabled={killing}
                className="px-3 py-1.5 text-xs font-bold bg-rose-500 text-black hover:bg-rose-400 cursor-pointer disabled:opacity-50"
              >
                {killing ? t('memPanelKilling') : t('memPanelConfirmAction')}
              </button>
            </div>
          </div>
        </div>
      )}
    </CollapsibleSection>
  );
};

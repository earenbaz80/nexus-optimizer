import React, { useCallback, useEffect, useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { apiFetch } from '../../utils/realSystemEngine';
import { replyText } from '../../shared/hostMessages';

type PowerAction = 'shutdown' | 'restart' | 'sleep';

interface PendingShutdown {
  pending: boolean;
  action?: string;
  seconds?: number;
  at?: string;
}

export const AutoShutdownPanel: React.FC = () => {
  const { showToast, t } = useSystem();
  const [action, setAction] = useState<PowerAction>('shutdown');
  const [minutes, setMinutes] = useState('15');
  const [pending, setPending] = useState<PendingShutdown>({ pending: false });
  const [busy, setBusy] = useState(false);

  const loadPending = useCallback(async () => {
    try {
      const res = await apiFetch('/api/system/power/shutdown');
      const data = await res.json();
      setPending(data.pending ? data : { pending: false });
    } catch {
      setPending({ pending: false });
    }
  }, []);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  const schedule = async () => {
    const parsed = Number(minutes);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1440) {
      showToast(t('advPowerInvalid'));
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/system/power/shutdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, seconds: parsed * 60 })
      });
      const data = await res.json();
      showToast(replyText(data, t, 'advPowerDone', 'advPowerError'), Boolean(data.success));
      if (data.success) await loadPending();
    } catch {
      showToast(t('advPowerError'));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      const res = await apiFetch('/api/system/power/shutdown/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json();
      showToast(replyText(data, t, 'advPowerCanceled', 'advPowerError'), Boolean(data.success));
      await loadPending();
    } catch {
      showToast(t('advPowerError'));
    } finally {
      setBusy(false);
    }
  };

  const actionLabel: Record<PowerAction, string> = {
    shutdown: t('advPowerShutdown'),
    restart: t('advPowerRestart'),
    sleep: t('advPowerSleep')
  };

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title={t('advPowerTitle')}>
        <CollapsibleSection id="adv-auto-shutdown" title={t('advPowerTitle')} contentClassName="space-y-2">
          <p className="text-xs text-slate-300">{t('advPowerDesc')}</p>

          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[11px] text-cyan-200">
              <span>{t('advPowerAction')}</span>
              <select
                value={action}
                onChange={(event) => setAction(event.target.value as PowerAction)}
                className="px-2 py-1.5 text-xs bg-[var(--panel-sunken)] border border-cyan-800 text-white focus:border-cyan-400 outline-none"
              >
                {(['shutdown', 'restart', 'sleep'] as const).map((id) => (
                  <option key={id} value={id}>
                    {actionLabel[id]}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11px] text-cyan-200">
              <span>{t('advPowerMinutes')}</span>
              <input
                type="number"
                min={1}
                max={1440}
                value={minutes}
                disabled={action === 'sleep'}
                onChange={(event) => setMinutes(event.target.value)}
                className="w-24 px-2 py-1.5 text-xs bg-[var(--panel-sunken)] border border-cyan-800 text-white focus:border-cyan-400 outline-none disabled:opacity-50"
              />
            </label>

            <button
              onClick={() => void schedule()}
              disabled={busy || action === 'sleep'}
              className="px-3 py-1.5 text-xs font-bold bg-cyan-400 text-black border border-white hover:bg-cyan-300 cursor-pointer disabled:opacity-50"
            >
              {t('advPowerSchedule')}
            </button>

            <button
              onClick={() => void cancel()}
              disabled={busy || !pending.pending}
              className="px-3 py-1.5 text-xs font-bold bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500/30 cursor-pointer disabled:opacity-50"
            >
              {t('advPowerCancel')}
            </button>
          </div>

          <p className="text-[11px] text-yellow-300 border border-yellow-500/40 bg-[var(--panel-sunken)] p-2">
            {t('advPowerSleepNote')}
          </p>

          <p className="text-xs text-slate-300">
            {pending.pending
              ? `${t('advPowerPending')} ${actionLabel[(pending.action as PowerAction) ?? 'shutdown']} · ${pending.at ?? ''}`
              : t('advPowerNone')}
          </p>
        </CollapsibleSection>
      </LiquidGlassCard>
    </div>
  );
};

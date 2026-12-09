import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { apiFetch } from '../../utils/realSystemEngine';
import { outcomeText } from '../../shared/hostMessages';

export const WindowsUpdatePanel: React.FC = () => {
  const { showToast, t } = useSystem();
  const [pauseDays, setPauseDays] = useState(0);
  const [applying, setApplying] = useState(false);

  const applyWuTweak = async (tweakId: string) => {
    setApplying(true);
    try {
      const res = await apiFetch('/api/system/tweaks/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tweakId, action: 'apply' }),
      });
      const data = await res.json();
      showToast(outcomeText(data, t) ?? (data.success ? t('winUpdateApplied') : t('winUpdateError')), true);
    } catch {
      showToast(t('winUpdateErrConnection'));
    } finally {
      setApplying(false);
    }
  };

  const pauseUpdates = async (days: number) => {
    setApplying(true);
    try {
      const res = await apiFetch('/api/system/tweaks/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tweakId: 'wu-pause-updates', action: 'apply' }),
      });
      const data = await res.json();
      showToast(outcomeText(data, t) ?? t('winUpdatePaused'), true);
    } catch {
      showToast(t('winUpdateErrPause'));
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title={t('winUpdateTitle')}>
        <p className="text-xs text-slate-300 mb-3">
          {t('winUpdateDesc')}
        </p>
        <CollapsibleSection
          id="winupdate-policies"
          title={t('winUpdateSectionTitle')}
          contentClassName="space-y-2"
        >
        <div className="space-y-2">
          <button
            onClick={() => applyWuTweak('wu-disable-auto-update')}
            disabled={applying}
            className="w-full px-3 py-2 text-xs bg-rose-500/20 border border-rose-400/30 text-rose-300 hover:bg-rose-500/30 cursor-pointer disabled:opacity-50 text-left"
          >
            {t('winUpdateDisableAuto')}
          </button>
          <button
            onClick={() => applyWuTweak('wu-disable-driver-updates')}
            disabled={applying}
            className="w-full px-3 py-2 text-xs bg-rose-500/20 border border-rose-400/30 text-rose-300 hover:bg-rose-500/30 cursor-pointer disabled:opacity-50 text-left"
          >
            {t('winUpdateDisableDrivers')}
          </button>
          <button
            onClick={() => pauseUpdates(35)}
            disabled={applying}
            className="w-full px-3 py-2 text-xs bg-amber-500/20 border border-amber-400/30 text-amber-300 hover:bg-amber-500/30 cursor-pointer disabled:opacity-50 text-left"
          >
            {t('winUpdatePause35')}
          </button>
          <div className="pt-2 border-t border-cyan-800">
            <p className="text-[10px] text-slate-400">
              {t('winUpdateNote')}
            </p>
          </div>
        </div>
        </CollapsibleSection>
      </LiquidGlassCard>
    </div>
  );
};
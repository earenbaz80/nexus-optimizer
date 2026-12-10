import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { apiFetch } from '../../utils/realSystemEngine';
import { outcomeText } from '../../shared/hostMessages';

interface Tweak {
  id: string;
  name: string;
  description: string;
  category: string;
  type: string;
}

export const TweaksPanel: React.FC = () => {
  const { showToast, soundBeepEnabled, t } = useSystem();
  const [tweaks, setTweaks] = useState<Tweak[]>([]);
  const [applying, setApplying] = useState<string | null>(null);
  const [applied, setApplied] = useState<Set<string>>(new Set());

  useEffect(() => {
    apiFetch('/api/system/tweaks')
      .then((r: Response) => r.json())
      .then((data: { tweaks?: Tweak[]; applied?: string[] }) => {
        setTweaks(data.tweaks || []);
        // The host keeps the applied set in its journal, so a restart shows it.
        setApplied(new Set(Array.isArray(data.applied) ? data.applied : []));
      })
      .catch(() => showToast(t('tweaksErrLoad')));
  }, []);

  const handleApply = async (tweakId: string, action: 'apply' | 'undo') => {
    setApplying(tweakId);
    if (soundBeepEnabled) {
      // placeholder
    }
    try {
      const res = await apiFetch('/api/system/tweaks/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tweakId, action }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(outcomeText(data, t) ?? t('tweaksApplied'), true);
        if (action === 'apply') {
          setApplied((prev) => new Set(prev).add(tweakId));
        } else {
          setApplied((prev) => {
            const next = new Set(prev);
            next.delete(tweakId);
            return next;
          });
        }
      } else {
        showToast(outcomeText(data, t) ?? t('tweaksErrApply'), true);
      }
    } catch (err) {
      showToast(t('tweaksErrConnection'));
    } finally {
      setApplying(null);
    }
  };

  const categories = [...new Set(tweaks.map((t) => t.category))];

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title={t('tweaksTitle')}>
        <p className="text-xs text-slate-300 mb-3">
          {t('tweaksDesc')}
        </p>
        <CollapsibleSection
          id="tweaks-categories"
          title={t('tweaksSectionTitle')}
          badge={tweaks.length}
          contentClassName="space-y-2"
        >
        {categories.map((cat) => (
          <div key={cat} className="mb-4">
            <h3 className="text-sm font-bold text-cyan-300 mb-2">{cat}</h3>
            <div className="space-y-2">
              {tweaks
                .filter((t) => t.category === cat)
                .map((tweak) => (
                  <LiquidGlassCard key={tweak.id} className="p-3">
                    <div className="flex items-center justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-white">{tweak.name}</div>
                      <div className="text-[10px] text-slate-400">{tweak.description}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {applied.has(tweak.id) ? (
                        <button
                          onClick={() => handleApply(tweak.id, 'undo')}
                          disabled={applying === tweak.id}
                          className="px-2.5 py-1 text-xs bg-rose-500/20 border border-rose-400/30 text-rose-300 hover:bg-rose-500/30 cursor-pointer disabled:opacity-50"
                        >
                          {applying === tweak.id ? '...' : t('tweaksUndo')}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleApply(tweak.id, 'apply')}
                          disabled={applying === tweak.id}
                          className="px-2.5 py-1 text-xs bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50"
                        >
                          {applying === tweak.id ? '...' : t('tweaksApply')}
                        </button>
                      )}
                    </div>
                    </div>
                  </LiquidGlassCard>
                ))}
            </div>
          </div>
        ))}
        </CollapsibleSection>
      </LiquidGlassCard>
    </div>
  );
};
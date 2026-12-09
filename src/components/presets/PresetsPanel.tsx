import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { apiFetch } from '../../utils/realSystemEngine';

interface Preset {
  id: string;
  name: string;
  description: string;
  tweakIds: string[];
}

export const PresetsPanel: React.FC = () => {
  const { showToast, soundBeepEnabled } = useSystem();
  const [presets, setPresets] = useState<Preset[]>([]);
  const [applying, setApplying] = useState<string | null>(null);

  useEffect(() => {
    apiFetch('/api/system/presets')
      .then((r) => r.json())
      .then((d) => setPresets(d.presets || []))
      .catch(() => showToast('No se pudieron cargar los presets.'));
  }, []);

  const handleApply = async (presetId: string) => {
    setApplying(presetId);
    try {
      const res = await apiFetch('/api/system/presets/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ presetId }),
      });
      const data = await res.json();
      showToast(data.message || (data.success ? 'Preset aplicado.' : 'Error.'));
    } catch {
      showToast('Error de conexión al aplicar preset.');
    } finally {
      setApplying(null);
    }
  };

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title="Presets">
        <p className="text-xs text-slate-300 mb-3">
          Aplica configuraciones predefinidas sin seleccion manual.
        </p>
        <CollapsibleSection
          id="presets-list"
          title="Configuraciones listas"
          badge={presets.length}
          contentClassName="space-y-2"
        >
        <div className="space-y-2">
          {presets.map((preset) => (
            <LiquidGlassCard key={preset.id} className="p-3">
              <div className="flex items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-xs font-bold text-white">{preset.name}</div>
                <div className="text-[10px] text-slate-400">{preset.description}</div>
                <div className="text-[10px] text-cyan-300 mt-1">{preset.tweakIds.length} tweaks incluidos</div>
                <details className="mt-1">
                  <summary className="text-[10px] text-[var(--muted-ink)] cursor-pointer hover:text-slate-300">Ver tweaks</summary>
                  <ul className="text-[10px] text-slate-400 mt-1 list-disc list-inside">
                    {preset.tweakIds.map((id) => (
                      <li key={id}>{id}</li>
                    ))}
                  </ul>
                </details>
              </div>
              <button
                onClick={() => handleApply(preset.id)}
                disabled={applying === preset.id}
                className="px-3 py-1.5 text-xs bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50"
              >
                {applying === preset.id ? 'Aplicando...' : 'Aplicar'}
              </button>
              </div>
            </LiquidGlassCard>
          ))}
        </div>
        </CollapsibleSection>
      </LiquidGlassCard>
    </div>
  );
};
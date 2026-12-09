import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { apiFetch } from '../../utils/realSystemEngine';

interface App {
  id: string;
  name: string;
  description: string;
  category: string;
  wingetId: string;
}

export const AppInstallerPanel: React.FC = () => {
  const { showToast, soundBeepEnabled } = useSystem();
  const [apps, setApps] = useState<App[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [installing, setInstalling] = useState<string | null>(null);
  const [batchInstalling, setBatchInstalling] = useState(false);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    apiFetch('/api/system/apps/catalog')
      .then((r) => r.json())
      .then((d) => setApps(d.apps || []))
      .catch(() => showToast('No se pudo cargar el catalogo de apps.'));
  }, []);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const installApp = async (wingetId: string, id: string) => {
    setInstalling(id);
    try {
      const res = await apiFetch('/api/system/apps/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wingetId }),
      });
      const data = await res.json();
      showToast(data.message || (data.success ? 'Instalado.' : 'Error.'));
    } catch {
      showToast('Error de conexión al instalar.');
    } finally {
      setInstalling(null);
    }
  };

  const installSelected = async () => {
    if (selected.size === 0) {
      showToast('Selecciona al menos una app.');
      return;
    }
    setBatchInstalling(true);
    const selectedApps = apps.filter((a) => selected.has(a.id));
    let succeeded = 0;
    const failed: string[] = [];
    for (const app of selectedApps) {
      showToast(`Instalando ${app.name}...`);
      try {
        const res = await apiFetch('/api/system/apps/install', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wingetId: app.wingetId }),
        });
        const data = await res.json();
        if (data.success) succeeded += 1;
        else failed.push(app.name);
        showToast(data.message || (data.success ? `${app.name} instalado.` : `Error: ${app.name}`));
      } catch {
        failed.push(app.name);
        showToast(`Error instalando ${app.name}.`);
      }
    }
    setBatchInstalling(false);
    setSelected(new Set());
    showToast(
      failed.length === 0
        ? `Instalación batch completada: ${succeeded} apps.`
        : `Instalación batch: ${succeeded} instaladas, ${failed.length} con error.`
    );
  };

  const categories = [...new Set(apps.map((a) => a.category))];
  const filtered = apps.filter((a) =>
    a.name.toLowerCase().includes(filter.toLowerCase()) ||
    a.description.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title="Application Installer (winget)">
        <p className="text-xs text-slate-300 mb-3">
          Instala aplicaciones vía Windows Package Manager (winget). Requiere winget instalado.
        </p>
        <CollapsibleSection
          id="appinstaller-catalog"
          title="Catálogo de aplicaciones"
          badge={apps.length}
          contentClassName="space-y-2"
        >
        <input
          type="text"
          placeholder="Filtrar apps..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-full bg-[var(--panel-sunken)] border border-cyan-800 px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 mb-3"
        />
        {selected.size > 0 && (
          <button
            onClick={installSelected}
            disabled={batchInstalling}
            className="w-full mb-3 px-3 py-2 text-xs bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50 font-bold"
          >
            {batchInstalling ? 'Instalando...' : `Instalar seleccionados (${selected.size})`}
          </button>
        )}
        {categories.map((cat) => {
          const catApps = filtered.filter((a) => a.category === cat);
          if (catApps.length === 0) return null;
          return (
            <div key={cat} className="mb-4">
              <h3 className="text-sm font-bold text-cyan-300 mb-2">{cat}</h3>
              <div className="space-y-1">
                {catApps.map((app) => (
                  <div key={app.id} className="flex items-center justify-between p-2 bg-[var(--panel-sunken)] border border-cyan-800 text-xs">
                    <input
                      type="checkbox"
                      checked={selected.has(app.id)}
                      onChange={() => toggleSelect(app.id)}
                      className="mr-2 accent-cyan-400 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-white font-bold truncate">{app.name}</div>
                      <div className="text-slate-400 text-[10px] truncate">{app.description}</div>
                    </div>
                    <button
                      onClick={() => installApp(app.wingetId, app.id)}
                      disabled={installing === app.id}
                      className="px-2.5 py-1 text-xs bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50"
                    >
                      {installing === app.id ? 'Instalando...' : 'Instalar'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        </CollapsibleSection>
      </LiquidGlassCard>
    </div>
  );
};
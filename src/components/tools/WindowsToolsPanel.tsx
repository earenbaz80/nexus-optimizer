import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { apiFetch } from '../../utils/realSystemEngine';

interface DnsPreset {
  id: string;
  name: string;
  primary: string;
  secondary: string;
}

interface AppxApp {
  Name: string;
  PackageFullName: string;
  Publisher: string;
  Version: string;
}

interface WinFeature {
  FeatureName: string;
  State: string;
}

export const WindowsToolsPanel: React.FC = () => {
  const { showToast, soundBeepEnabled } = useSystem();
  const [tab, setTab] = useState<'dns' | 'appx' | 'features'>('dns');

  // DNS
  const [dnsPresets, setDnsPresets] = useState<DnsPreset[]>([]);
  const [dnsLoading, setDnsLoading] = useState(false);

  // AppX
  const [appxList, setAppxList] = useState<AppxApp[]>([]);
  const [appxLoading, setAppxLoading] = useState(false);

  // Features
  const [features, setFeatures] = useState<WinFeature[]>([]);
  const [featuresLoading, setFeaturesLoading] = useState(false);
  const [featureFilter, setFeatureFilter] = useState('');

  useEffect(() => {
    apiFetch('/api/system/dns/presets')
      .then((r) => r.json())
      .then((d) => setDnsPresets(d.presets || []))
      .catch(() => {});
  }, []);

  const loadAppx = () => {
    setAppxLoading(true);
    apiFetch('/api/system/appx')
      .then((r) => r.json())
      .then((d) => setAppxList(d.apps || []))
      .catch(() => showToast('Error cargando AppX.'))
      .finally(() => setAppxLoading(false));
  };

  const loadFeatures = () => {
    setFeaturesLoading(true);
    apiFetch('/api/system/features')
      .then((r) => r.json())
      .then((d) => setFeatures(d.features || []))
      .catch(() => showToast('Error cargando features.'))
      .finally(() => setFeaturesLoading(false));
  };

  const setDns = async (primary: string, secondary: string) => {
    setDnsLoading(true);
    try {
      const res = await apiFetch('/api/system/dns/set', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ primary, secondary }),
      });
      const data = await res.json();
      showToast(data.message || 'DNS actualizado.');
    } catch {
      showToast('Error configurando DNS.');
    } finally {
      setDnsLoading(false);
    }
  };

  const removeAppx = async (pkg: string) => {
    try {
      const res = await apiFetch('/api/system/appx/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageFullName: pkg }),
      });
      const data = await res.json();
      showToast(data.message || 'AppX eliminado.');
      setAppxList((prev) => prev.filter((a) => a.PackageFullName !== pkg));
    } catch {
      showToast('Error eliminando AppX.');
    }
  };

  const toggleFeature = async (name: string, enable: boolean) => {
    try {
      const res = await apiFetch('/api/system/features/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ featureName: name, enable }),
      });
      const data = await res.json();
      showToast(data.message || 'Feature actualizada.');
      setFeatures((prev) =>
        prev.map((f) => (f.FeatureName === name ? { ...f, State: enable ? 'Enabled' : 'Disabled' } : f))
      );
    } catch {
      showToast('Error actualizando feature.');
    }
  };

  const filteredFeatures = features.filter((f) =>
    f.FeatureName.toLowerCase().includes(featureFilter.toLowerCase())
  );

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title="Windows Tools (DNS, AppX, Features)">
        <CollapsibleSection
          id="wintools-tools"
          title="Herramientas disponibles"
          contentClassName="space-y-2"
        >
        <div className="flex items-center gap-2 mb-3">
          {(['dns', 'appx', 'features'] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t);
                if (t === 'appx' && appxList.length === 0) loadAppx();
                if (t === 'features' && features.length === 0) loadFeatures();
              }}
              className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                tab === t ? 'bg-cyan-400 text-black border-white' : 'bg-[var(--panel-sunken)] text-slate-300 border-cyan-800 hover:border-cyan-400'
              }`}
            >
              {t === 'dns' ? 'DNS' : t === 'appx' ? 'AppX' : 'Features'}
            </button>
          ))}
        </div>

        {tab === 'dns' && (
          <div className="space-y-2">
            <p className="text-xs text-slate-300">Configurar servidores DNS del sistema.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {dnsPresets.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => setDns(preset.primary, preset.secondary)}
                  disabled={dnsLoading}
                  className="px-3 py-2 text-xs bg-[var(--panel-sunken)] border border-cyan-800 text-cyan-300 hover:border-cyan-400 cursor-pointer disabled:opacity-50 text-left"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'appx' && (
          <div className="space-y-2">
            <p className="text-xs text-slate-300">Eliminar aplicaciones UWP/AppX (requiere admin).</p>
            {appxLoading && <p className="text-xs text-slate-400">Cargando...</p>}
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {appxList.map((app) => (
                <div key={app.PackageFullName} className="flex items-center justify-between p-2 bg-[var(--panel-sunken)] border border-cyan-800 text-xs">
                  <div className="flex-1 min-w-0">
                    <div className="text-white font-bold truncate">{app.Name}</div>
                    <div className="text-slate-400 text-[10px] truncate">{app.Version}</div>
                  </div>
                  <button
                    onClick={() => removeAppx(app.PackageFullName)}
                    className="px-2 py-1 text-xs bg-rose-500/20 border border-rose-400/30 text-rose-300 hover:bg-rose-500/30 cursor-pointer"
                  >
                    Eliminar
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'features' && (
          <div className="space-y-2">
            <input
              type="text"
              placeholder="Filtrar features..."
              value={featureFilter}
              onChange={(e) => setFeatureFilter(e.target.value)}
              className="w-full bg-[var(--panel-sunken)] border border-cyan-800 px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
            {featuresLoading && <p className="text-xs text-slate-400">Cargando...</p>}
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {filteredFeatures.map((feat) => (
                <div key={feat.FeatureName} className="flex items-center justify-between p-2 bg-[var(--panel-sunken)] border border-cyan-800 text-xs">
                  <div className="flex-1 min-w-0">
                    <div className="text-white font-bold truncate">{feat.FeatureName}</div>
                    <div className="text-slate-400 text-[10px]">{feat.State}</div>
                  </div>
                  <button
                    onClick={() => toggleFeature(feat.FeatureName, feat.State !== 'Enabled')}
                    className={`px-2 py-1 text-xs border cursor-pointer ${
                      feat.State === 'Enabled'
                        ? 'bg-rose-500/20 border-rose-400/30 text-rose-300'
                        : 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300'
                    }`}
                  >
                    {feat.State === 'Enabled' ? 'Deshabilitar' : 'Habilitar'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        </CollapsibleSection>
      </LiquidGlassCard>
    </div>
  );
};
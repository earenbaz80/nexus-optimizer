import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { apiFetch } from '../../utils/realSystemEngine';
import { responseText } from '../../shared/hostMessages';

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
  const { showToast, soundBeepEnabled, t } = useSystem();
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
      .then((d) => {
        if (d.errorKey) showToast(responseText(d, t, t('wintoolsErrLoadAppx')));
        setAppxList(d.apps || []);
      })
      .catch(() => showToast(t('wintoolsErrLoadAppx')))
      .finally(() => setAppxLoading(false));
  };

  const loadFeatures = () => {
    setFeaturesLoading(true);
    apiFetch('/api/system/features')
      .then((r) => r.json())
      .then((d) => {
        if (d.errorKey) showToast(responseText(d, t, t('wintoolsErrLoadFeatures')));
        setFeatures(d.features || []);
      })
      .catch(() => showToast(t('wintoolsErrLoadFeatures')))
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
      showToast(responseText(data, t, t('wintoolsDnsUpdated')), true);
    } catch {
      showToast(t('wintoolsErrDns'));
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
      showToast(responseText(data, t, t('hostAppxRemoved')), true);
      // Keep the row when the host refused: the package is still installed.
      if (data.success) setAppxList((prev) => prev.filter((a) => a.PackageFullName !== pkg));
    } catch {
      showToast(t('wintoolsErrAppx'));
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
      showToast(responseText(data, t, t('wintoolsFeatureUpdated')), true);
      // Keep the old state when the host refused: the feature did not change.
      if (data.success) {
        setFeatures((prev) =>
          prev.map((f) => (f.FeatureName === name ? { ...f, State: enable ? 'Enabled' : 'Disabled' } : f))
        );
      }
    } catch {
      showToast(t('wintoolsErrFeature'));
    }
  };

  const filteredFeatures = features.filter((f) =>
    f.FeatureName.toLowerCase().includes(featureFilter.toLowerCase())
  );

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title={t('wintoolsTitle')}>
        <CollapsibleSection
          id="wintools-tools"
          title={t('wintoolsSectionTitle')}
          contentClassName="space-y-2"
        >
        <div className="flex items-center gap-2 mb-3">
          {(['dns', 'appx', 'features'] as const).map((tabId) => (
            <button
              key={tabId}
              onClick={() => {
                setTab(tabId);
                if (tabId === 'appx' && appxList.length === 0) loadAppx();
                if (tabId === 'features' && features.length === 0) loadFeatures();
              }}
              className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                tab === tabId ? 'bg-cyan-400 text-black border-white' : 'bg-[var(--panel-sunken)] text-slate-300 border-cyan-800 hover:border-cyan-400'
              }`}
            >
              {tabId === 'dns' ? t('wintoolsTabDns') : tabId === 'appx' ? t('wintoolsTabAppx') : t('wintoolsTabFeatures')}
            </button>
          ))}
        </div>

        {tab === 'dns' && (
          <div className="space-y-2">
            <p className="text-xs text-slate-300">{t('wintoolsDnsDesc')}</p>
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
            <p className="text-xs text-slate-300">{t('wintoolsAppxDesc')}</p>
            {appxLoading && <p className="text-xs text-slate-400">{t('commonLoading')}</p>}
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
                    {t('wintoolsRemove')}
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
              placeholder={t('wintoolsFilterPlaceholder')}
              value={featureFilter}
              onChange={(e) => setFeatureFilter(e.target.value)}
              className="w-full bg-[var(--panel-sunken)] border border-cyan-800 px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
            {featuresLoading && <p className="text-xs text-slate-400">{t('commonLoading')}</p>}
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
                    {feat.State === 'Enabled' ? t('wintoolsDisable') : t('wintoolsEnable')}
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
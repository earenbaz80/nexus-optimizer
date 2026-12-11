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
  const { showToast, soundBeepEnabled, t } = useSystem();
  const [apps, setApps] = useState<App[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [installing, setInstalling] = useState<string | null>(null);
  const [batchInstalling, setBatchInstalling] = useState(false);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    apiFetch('/api/system/apps/catalog')
      .then((r) => r.json())
      .then((d) => setApps(d.apps || []))
      .catch(() => showToast(t('appInstErrLoad')));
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
      // The command may have run while the installed list could not be read:
      // say that instead of claiming the install.
      showToast(
        data.verified === false
          ? t('changeNotVerified')
          : data.message || (data.success ? t('appInstInstalled') : t('appInstError'))
      );
    } catch {
      showToast(t('appInstErrConnection'));
    } finally {
      setInstalling(null);
    }
  };

  const installSelected = async () => {
    if (selected.size === 0) {
      showToast(t('appInstSelectAtLeast'));
      return;
    }
    setBatchInstalling(true);
    const selectedApps = apps.filter((a) => selected.has(a.id));
    let succeeded = 0;
    const failed: string[] = [];
    // The command ran but the installed list could not be read: neither a
    // success nor a failure.
    const unverified: string[] = [];
    for (const app of selectedApps) {
      showToast(t('appInstInstallingApp').replace('{name}', app.name));
      try {
        const res = await apiFetch('/api/system/apps/install', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wingetId: app.wingetId }),
        });
        const data = await res.json();
        if (data.verified === false) unverified.push(app.name);
        else if (data.success) succeeded += 1;
        else failed.push(app.name);
        showToast(
          data.verified === false
            ? `${app.name}: ${t('changeNotVerified')}`
            : data.message ||
                (data.success ? t('appInstAppInstalled').replace('{name}', app.name) : t('appInstAppError').replace('{name}', app.name))
        );
      } catch {
        failed.push(app.name);
        showToast(t('appInstErrInstalling').replace('{name}', app.name));
      }
    }
    setBatchInstalling(false);
    setSelected(new Set());
    let summaryText = t('appInstBatchDone').replace('{count}', String(succeeded));
    if (unverified.length > 0) {
      const key = failed.length === 0 ? 'appInstBatchUnverified' : 'appInstBatchUnverifiedFailed';
      summaryText = t(key)
        .replace('{ok}', String(succeeded))
        .replace('{unverified}', String(unverified.length))
        .replace('{failed}', String(failed.length));
    } else if (failed.length > 0) {
      summaryText = t('appInstBatchPartial')
        .replace('{ok}', String(succeeded))
        .replace('{failed}', String(failed.length));
    }
    showToast(summaryText);
  };

  const categories = [...new Set(apps.map((a) => a.category))];
  const filtered = apps.filter((a) =>
    a.name.toLowerCase().includes(filter.toLowerCase()) ||
    a.description.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title={t('appInstTitle')}>
        <p className="text-xs text-slate-300 mb-3">
          {t('appInstDesc')}
        </p>
        <CollapsibleSection
          id="appinstaller-catalog"
          title={t('appInstCatalog')}
          badge={apps.length}
          contentClassName="space-y-2"
        >
        <input
          type="text"
          placeholder={t('appInstFilterPlaceholder')}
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
            {batchInstalling
              ? t('appInstInstalling')
              : t('appInstInstallSelected').replace('{count}', String(selected.size))}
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
                      {installing === app.id ? t('appInstInstalling') : t('appInstInstall')}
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
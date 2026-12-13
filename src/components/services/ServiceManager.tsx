import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { apiFetch } from '../../utils/realSystemEngine';
import { responseText } from '../../shared/hostMessages';

interface WinService {
  Name: string;
  DisplayName: string;
  Status: string;
  StartType: string;
}

export const ServiceManager: React.FC = () => {
  const { showToast, t } = useSystem();
  const [services, setServices] = useState<WinService[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');

  const loadServices = () => {
    setLoading(true);
    apiFetch('/api/system/win-services')
      .then((r) => r.json())
      .then((d) => {
        if (d.errorKey) showToast(responseText(d, t, t('svcErrLoad')));
        setServices(d.services || []);
      })
      .catch(() => showToast(t('svcErrLoad')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadServices();
  }, []);

  const setStartupType = async (name: string, type: string) => {
    try {
      const res = await apiFetch('/api/system/win-services/set', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, startupType: type }),
      });
      const data = await res.json();
      showToast(responseText(data, t, t('svcUpdated')), true);
      // Only a confirmed change moves the row: on an error the service keeps
      // the type it really has.
      if (!res.ok || data?.success !== true) return;
      setServices((prev) =>
        prev.map((s) => (s.Name === name ? { ...s, StartType: type } : s))
      );
    } catch {
      showToast(t('svcErrUpdate'));
    }
  };

  const filtered = services.filter(
    (s) =>
      s.Name.toLowerCase().includes(filter.toLowerCase()) ||
      (s.DisplayName || '').toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="space-y-3 font-mono">
      <LiquidGlassCard variant="elevated" title={t('svcTitle')}>
        <p className="text-xs text-slate-300 mb-3">
          {t('svcDesc')}
        </p>
        <CollapsibleSection
          id="services-list"
          title={t('svcSectionTitle')}
          badge={loading ? t('hostInventoryReading') : filtered.length}
          contentClassName="space-y-2"
        >
        <div className="flex items-center gap-2 mb-3">
          <input
            type="text"
            placeholder={t('svcFilterPlaceholder')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="flex-1 bg-[var(--panel-sunken)] border border-cyan-800 px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <button
            onClick={loadServices}
            disabled={loading}
            className="px-3 py-1 text-xs bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 hover:bg-cyan-500/30 cursor-pointer disabled:opacity-50"
          >
            {loading ? t('commonLoading') : t('svcRefresh')}
          </button>
        </div>
        <div className="space-y-1 max-h-96 overflow-y-auto">
          {filtered.map((svc) => (
            <div key={svc.Name} className="flex items-center justify-between p-2 bg-[var(--panel-sunken)] border border-cyan-800 text-xs">
              <div className="flex-1 min-w-0">
                <div className="text-white font-bold truncate">{svc.DisplayName || svc.Name}</div>
                <div className="text-slate-400 text-[10px] truncate">{svc.Name} — {svc.Status}</div>
              </div>
              <select
                value={svc.StartType}
                onChange={(e) => setStartupType(svc.Name, e.target.value)}
                className="bg-[var(--panel-sunken)] border border-cyan-800 text-cyan-300 text-xs px-1 py-0.5 cursor-pointer"
              >
                <option value="Automatic">{t('svcStartAutomatic')}</option>
                <option value="Manual">{t('svcStartManual')}</option>
                <option value="Disabled">{t('svcStartDisabled')}</option>
              </select>
            </div>
          ))}
        </div>
        </CollapsibleSection>
      </LiquidGlassCard>
    </div>
  );
};
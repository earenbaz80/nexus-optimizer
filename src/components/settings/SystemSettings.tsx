import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { 
  Settings, 
  Clock, 
  Volume2, 
  Globe, 
  Monitor,
  Bell,
  CheckCircle2
} from 'lucide-react';
import { LANGUAGE_LABELS, Language } from '../../i18n/translations';

export const SystemSettings: React.FC = () => {
  const { 
    showToast,
    soundBeepEnabled,
    setSoundBeepEnabled,
    theme,
    setTheme,
    language,
    setLanguage,
    t,
    crtTheme,
    setCrtTheme,
    telemetryAlertsEnabled,
    setTelemetryAlertsEnabled,
    telemetryAlertThreshold,
    setTelemetryAlertThreshold,
    desktopNotifPermission,
    requestDesktopNotificationPermission
  } = useSystem();

  const [autoCleanIdle, setAutoCleanIdle] = useState(true);
  const [autoPurgeRam, setAutoPurgeRam] = useState(true);
  const [ramThreshold, setRamThreshold] = useState(80);
  const [scheduledMaintenance, setScheduledMaintenance] = useState<'daily' | 'weekly' | 'manual'>('daily');
  const [crtEffect, setCrtEffect] = useState(true);

  const handleSave = () => {
    showToast(t('saveSettings'));
  };

  const handleRequestNotif = async () => {
    const perm = await requestDesktopNotificationPermission();
    if (perm === 'granted') {
      showToast(t('notifPermissionGranted'));
    } else {
      showToast('Permiso de notificaciones denegado o no disponible en este navegador.');
    }
  };

  return (
    <div className="space-y-2 max-w-4xl font-mono">
      <LiquidGlassCard variant="elevated" title={t('settingsTitle')}>
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-black border border-cyan-300 flex items-center justify-center text-cyan-300">
            <Settings className="w-3.5 h-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-white uppercase">
              {t('settingsTitle')}
            </h2>
            <p className="text-xs text-slate-300">
              {t('settingsDesc')}
            </p>
          </div>
        </div>
      </LiquidGlassCard>

      {/* Language & Audio Section */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5 px-1">
          <Globe className="w-3.5 h-3.5 text-yellow-300" />
          <span>{t('languageAudioTitle')}</span>
        </h3>

        <LiquidGlassCard className="space-y-3">
          {/* Language selector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-cyan-500/40 gap-2">
            <div>
              <h4 className="text-xs font-bold text-white">{t('languageSetting')}</h4>
              <p className="text-[10px] text-slate-300">
                {t('languageDesc')}
              </p>
            </div>
            <div className="bg-[#000040] border border-cyan-400 px-2 py-1 text-xs text-yellow-300">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                className="bg-transparent text-yellow-300 font-bold focus:outline-none cursor-pointer"
              >
                {Object.entries(LANGUAGE_LABELS).map(([langKey, labelObj]) => (
                  <option key={langKey} value={langKey} className="bg-black text-yellow-300">
                    [{labelObj.code}] {labelObj.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* CRT Color Theme Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-cyan-500/40 gap-2">
            <div>
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5 text-cyan-300" />
                <span>{t('crtPaletteTitle')}</span>
              </h4>
              <p className="text-[10px] text-slate-300">
                {t('crtPaletteDesc')}
              </p>
            </div>
            <div className="flex items-center gap-1 bg-[#000040] border border-cyan-400 p-0.5 text-xs">
              {[
                { id: 'commander', label: 'Commander Blue' },
                { id: 'green', label: 'Phosphor Green' },
                { id: 'amber', label: 'Amber P31' },
                { id: 'cyber', label: 'Cyber Dark' }
              ].map((theme) => (
                <button
                  key={theme.id}
                  onClick={() => setCrtTheme(theme.id as 'commander' | 'green' | 'amber' | 'cyber')}
                  className={`px-2 py-1 min-h-[30px] font-bold cursor-pointer text-[10px] ${
                    crtTheme === theme.id ? 'bg-yellow-300 text-black' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {theme.label}
                </button>
              ))}
            </div>
          </div>

          {/* Retro Beep Setting */}
          <div className="flex items-center justify-between pb-2 border-b border-cyan-500/40">
            <div>
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-yellow-300" />
                <span>{t('retroBeepSetting')}</span>
              </h4>
              <p className="text-[10px] text-slate-300">
                {t('retroBeepDesc')}
              </p>
            </div>
            <input
              type="checkbox"
              checked={soundBeepEnabled}
              onChange={(e) => setSoundBeepEnabled(e.target.checked)}
              className="w-4 h-4 accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Theme Toggle */}
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5 text-cyan-300" />
                <span>Tema (Oscuro/Claro)</span>
              </h4>
              <p className="text-[10px] text-slate-300">
                Alternar entre tema oscuro y claro.
              </p>
            </div>
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="px-3 py-1.5 rounded bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 hover:bg-cyan-500/30 text-xs font-semibold cursor-pointer"
            >
              {theme === 'dark' ? 'Oscuro' : 'Claro'}
            </button>
          </div>

          {/* CRT Screen Filter Toggle */}
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5 text-cyan-300" />
                <span>{t('crtEffectSetting')}</span>
              </h4>
              <p className="text-[10px] text-slate-300">
                {t('crtEffectDesc')}
              </p>
            </div>
            <input
              type="checkbox"
              checked={crtEffect}
              onChange={(e) => {
                setCrtEffect(e.target.checked);
                const crtEl = document.querySelector('.crt-overlay') as HTMLElement;
                if (crtEl) {
                  crtEl.style.display = e.target.checked ? 'block' : 'none';
                }
              }}
              className="w-4 h-4 accent-cyan-400 cursor-pointer"
            />
          </div>
        </LiquidGlassCard>
      </div>

      {/* Telemetry Overload Alerts & Notifications (Feature 6) */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5 px-1">
          <Bell className="w-3.5 h-3.5 text-yellow-300" />
          <span>{t('alertsSettingsTitle')}</span>
        </h3>

        <LiquidGlassCard className="space-y-3">
          {/* Overload Acoustic Alarm Toggle */}
          <div className="flex items-center justify-between pb-2 border-b border-cyan-500/40">
            <div>
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
                <span>{t('alertsEnabledLabel')}</span>
              </h4>
              <p className="text-[10px] text-slate-300">
                {t('alertsEnabledDesc')}
              </p>
            </div>
            <input
              type="checkbox"
              checked={telemetryAlertsEnabled}
              onChange={(e) => setTelemetryAlertsEnabled(e.target.checked)}
              className="w-4 h-4 accent-cyan-400 cursor-pointer"
            />
          </div>

          {/* Overload Threshold Slider */}
          <div className="flex items-center justify-between pb-2 border-b border-cyan-500/40">
            <div>
              <h4 className="text-xs font-bold text-white">Umbral de Disparo de Alarma</h4>
              <p className="text-[10px] text-slate-300">
                Porcentaje de saturación en CPU o RAM para disparar la alerta.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-yellow-300 font-bold">{telemetryAlertThreshold}%</span>
              <input
                type="range"
                min={70}
                max={95}
                step={5}
                value={telemetryAlertThreshold}
                onChange={(e) => setTelemetryAlertThreshold(Number(e.target.value))}
                className="w-24 accent-cyan-400 cursor-pointer"
              />
            </div>
          </div>

          {/* Desktop Notifications Permission */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-yellow-300" />
                <span>{t('desktopNotifLabel')}</span>
              </h4>
              <p className="text-[10px] text-slate-300">
                {t('desktopNotifDesc')}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {desktopNotifPermission === 'granted' ? (
                <span className="text-xs font-bold text-emerald-300 flex items-center gap-1 bg-emerald-950/60 px-2 py-1 border border-emerald-500">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{t('notifPermissionGranted')}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleRequestNotif}
                  className="px-3 py-1 bg-cyan-400 text-black font-extrabold text-xs hover:bg-cyan-300 cursor-pointer active:scale-95"
                >
                  {t('requestNotifBtn')}
                </button>
              )}
            </div>
          </div>
        </LiquidGlassCard>
      </div>

      {/* Auto-Maintenance Rules */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5 px-1">
          <Clock className="w-3.5 h-3.5 text-yellow-300" />
          <span>{t('autoMaintenanceTitle')}</span>
        </h3>

        <LiquidGlassCard className="space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-cyan-500/40">
            <div>
              <h4 className="text-xs font-bold text-white">{t('silentCleanTitle')}</h4>
              <p className="text-[10px] text-slate-300">
                {t('silentCleanDesc')}
              </p>
            </div>
            <input
              type="checkbox"
              checked={autoCleanIdle}
              onChange={(e) => setAutoCleanIdle(e.target.checked)}
              className="w-4 h-4 accent-cyan-400 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between pb-2 border-b border-cyan-500/40">
            <div>
              <h4 className="text-xs font-bold text-white">{t('autoPurgeRamTitle')}</h4>
              <p className="text-[10px] text-slate-300">
                {t('autoPurgeRamDesc')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-yellow-300 font-bold">{ramThreshold}%</span>
              <input
                type="range"
                min={50}
                max={95}
                step={5}
                value={ramThreshold}
                onChange={(e) => setRamThreshold(Number(e.target.value))}
                className="w-20 accent-cyan-400 cursor-pointer"
              />
              <input
                type="checkbox"
                checked={autoPurgeRam}
                onChange={(e) => setAutoPurgeRam(e.target.checked)}
                className="w-4 h-4 accent-cyan-400 cursor-pointer"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-xs font-bold text-white">{t('schedFreqTitle')}</h4>
              <p className="text-[10px] text-slate-300">
                {t('schedFreqDesc')}
              </p>
            </div>
            <select
              value={scheduledMaintenance}
              onChange={(e) => setScheduledMaintenance(e.target.value as 'daily' | 'weekly' | 'manual')}
              className="bg-[#000040] border border-cyan-400 px-2 py-0.5 text-xs text-cyan-300 focus:outline-none"
            >
              <option value="daily">{t('freqDaily')}</option>
              <option value="weekly">{t('freqWeekly')}</option>
              <option value="manual">{t('freqManual')}</option>
            </select>
          </div>
        </LiquidGlassCard>
      </div>

      <div className="flex justify-end pt-2">
        <button
          onClick={handleSave}
          className="px-5 py-2 bg-yellow-300 text-black font-extrabold text-xs border border-white hover:bg-yellow-200 cursor-pointer"
        >
          {t('saveSettings')}
        </button>
      </div>
    </div>
  );
};

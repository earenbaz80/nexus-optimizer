import React from 'react';
import { X, Globe, Volume2, VolumeX, Monitor, BookOpen, Info, Palette } from 'lucide-react';
import { useSystem } from '../../context/SystemContext';
import { useModalA11y } from '../../hooks/useModalA11y';
import { LANGUAGE_LABELS, Language } from '../../i18n/translations';

interface SettingsMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenGuide: () => void;
}

const CRT_THEMES = [
  { id: 'commander', label: 'Commander Blue' },
  { id: 'green', label: 'Phosphor Green' },
  { id: 'amber', label: 'Amber P31' },
  { id: 'cyber', label: 'Cyber Dark' }
] as const;

/** Author and start date come from the project, not from a guess. */
const ABOUT = {
  author: 'Edel Arencibia Baez',
  created: '2026-10-31',
  // The build replaces the constant; a test host that does not define it shows
  // no version instead of breaking.
  version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : ''
};

/** One menu for the app itself: language, sound, look, guide and About. */
export const SettingsMenu: React.FC<SettingsMenuProps> = ({ isOpen, onClose, onOpenGuide }) => {
  const {
    language,
    setLanguage,
    soundBeepEnabled,
    setSoundBeepEnabled,
    theme,
    setTheme,
    crtTheme,
    setCrtTheme,
    t
  } = useSystem();

  const modalRef = useModalA11y(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5 font-mono select-none">
      <div
        ref={modalRef}
        className="w-full max-w-lg bg-[var(--panel-bar)] border-2 border-cyan-400 text-white shadow-[0_0_30px_rgba(0,255,255,0.4)] flex flex-col max-h-[90vh]"
        role="dialog"
        aria-modal="true"
        aria-label={t('configMenuTitle')}
      >
        {/* Header Ribbon */}
        <div className="bg-[var(--table-head)] text-black px-3 py-1.5 font-bold text-xs flex items-center justify-between border-b-2 border-cyan-300 shrink-0">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-black" />
            <span className="uppercase">{t('configMenuTitle')}</span>
          </div>
          <button
            onClick={onClose}
            className="bg-[var(--chrome)] text-cyan-300 hover:text-yellow-300 p-0.5 border border-cyan-300 cursor-pointer"
            title={t('helpCloseTitle')}
            aria-label={t('helpCloseTitle')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-3 space-y-3">
          <p className="text-[11px] text-slate-300">{t('configMenuHint')}</p>

          {/* Language */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[var(--panel-btn)] border border-cyan-500/40 p-2">
            <div className="flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-white">{t('languageSetting')}</h4>
                <p className="text-[10px] text-slate-300">{t('languageDesc')}</p>
              </div>
            </div>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="bg-[var(--chrome)] border border-cyan-400 text-yellow-300 text-xs font-bold px-2 py-1 cursor-pointer focus:outline-none focus:border-yellow-300 shrink-0"
            >
              {Object.entries(LANGUAGE_LABELS).map(([langKey, labelObj]) => (
                <option key={langKey} value={langKey} className="bg-[var(--chrome)] text-yellow-300">
                  [{labelObj.code}] {labelObj.name}
                </option>
              ))}
            </select>
          </div>

          {/* Sound */}
          <div className="flex items-center justify-between gap-2 bg-[var(--panel-btn)] border border-cyan-500/40 p-2">
            <div className="flex items-center gap-2">
              {soundBeepEnabled
                ? <Volume2 className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
                : <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
              <div>
                <h4 className="text-xs font-bold text-white">{t('retroBeepSetting')}</h4>
                <p className="text-[10px] text-slate-300">{t('retroBeepDesc')}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSoundBeepEnabled(!soundBeepEnabled)}
              aria-pressed={soundBeepEnabled}
              className={`px-3 py-1 min-h-[28px] text-[10px] font-extrabold border cursor-pointer shrink-0 ${
                soundBeepEnabled
                  ? 'bg-yellow-300 text-black border-yellow-200'
                  : 'bg-black/40 text-slate-300 border-cyan-500/40'
              }`}
            >
              {soundBeepEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* CRT palette */}
          <div className="bg-[var(--panel-btn)] border border-cyan-500/40 p-2 space-y-2">
            <div className="flex items-center gap-2">
              <Palette className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-white">{t('crtPaletteTitle')}</h4>
                <p className="text-[10px] text-slate-300">{t('crtPaletteDesc')}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {CRT_THEMES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCrtTheme(item.id)}
                  className={`px-2 py-1 min-h-[30px] text-[10px] font-bold border cursor-pointer ${
                    crtTheme === item.id
                      ? 'bg-yellow-300 text-black border-yellow-200'
                      : 'bg-[var(--panel-bar)] text-slate-200 border-cyan-500/40 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Dark / light theme and the guide */}
          <div className="flex items-center justify-between gap-2 bg-[var(--panel-btn)] border border-cyan-500/40 p-2">
            <div>
              <h4 className="text-xs font-bold text-white">{t('settThemeToggle')}</h4>
              <p className="text-[10px] text-slate-300">{t('settThemeToggleDesc')}</p>
            </div>
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="px-3 py-1 min-h-[28px] text-[10px] font-extrabold bg-[var(--chrome)] text-cyan-300 border border-cyan-300 hover:text-yellow-300 cursor-pointer shrink-0"
            >
              {theme === 'dark' ? t('settThemeDark') : t('settThemeLight')}
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenGuide}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 min-h-[38px] bg-cyan-400 text-black font-extrabold text-xs hover:bg-cyan-300 cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            {t('configGuide')}
          </button>

          {/* About */}
          <div className="bg-[var(--panel-btn)] border border-cyan-500/40 p-2">
            <div className="flex items-center gap-2 border-b border-cyan-500/40 pb-1.5 mb-1.5">
              <Info className="w-3.5 h-3.5 text-yellow-300 shrink-0" />
              <h4 className="text-xs font-bold text-white">{t('configAboutTitle')}</h4>
            </div>
            <p className="text-xs font-bold text-cyan-300 mb-1.5">{t('configAppName')}</p>
            <dl className="text-[11px] space-y-1">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-300">{t('configAuthor')}</dt>
                <dd className="text-white font-bold">{ABOUT.author}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-300">{t('configCreated')}</dt>
                <dd className="text-white font-bold">{ABOUT.created}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-300">{t('configVersion')}</dt>
                <dd className="text-white font-bold">{ABOUT.version ? `v${ABOUT.version}` : ''}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
};

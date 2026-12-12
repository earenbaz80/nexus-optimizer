import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { SpaceScanPanel } from './SpaceScanPanel';
import { BootTimePanel } from './BootTimePanel';
import { LeftoversPanel } from './LeftoversPanel';
import { DriverBackupPanel } from './DriverBackupPanel';
import { SoftwareUpdatesPanel } from './SoftwareUpdatesPanel';
import { ProcessDetailPanel } from './ProcessDetailPanel';
import { AutoShutdownPanel } from './AutoShutdownPanel';
import { SecurityCheckPanel } from './SecurityCheckPanel';

type AdvancedTab = 'space' | 'boot' | 'leftovers' | 'drivers' | 'software' | 'process' | 'security' | 'power';

/** The eight tools share one screen: the tab holds the tool that is open. */
export const AdvancedToolsPanel: React.FC = () => {
  const { t } = useSystem();
  const [tab, setTab] = useState<AdvancedTab>('space');

  const tabs: Array<{ id: AdvancedTab; labelKey: string }> = [
    { id: 'space', labelKey: 'advToolsTabSpace' },
    { id: 'boot', labelKey: 'advToolsTabBoot' },
    { id: 'leftovers', labelKey: 'advToolsTabLeftovers' },
    { id: 'drivers', labelKey: 'advToolsTabDrivers' },
    { id: 'software', labelKey: 'advToolsTabSoftware' },
    { id: 'process', labelKey: 'advToolsTabProcess' },
    { id: 'security', labelKey: 'advToolsTabSecurity' },
    { id: 'power', labelKey: 'advToolsTabPower' }
  ];

  return (
    <div className="space-y-2">
      <div className="border-2 border-cyan-400 bg-[var(--panel-bar)] p-2">
        <h2 className="text-sm font-extrabold text-yellow-300 tracking-wider">{t('advToolsTitle')}</h2>
        <p className="text-[11px] text-slate-300 leading-relaxed">{t('advToolsSubtitle')}</p>
      </div>

      <div className="flex flex-wrap gap-1">
        {tabs.map((entry) => (
          <button
            key={entry.id}
            onClick={() => setTab(entry.id)}
            aria-pressed={tab === entry.id}
            className={`px-2 py-1 text-[11px] font-bold border cursor-pointer ${
              tab === entry.id
                ? 'bg-cyan-400 text-black border-white'
                : 'bg-[var(--panel-btn)] text-slate-200 border-cyan-600/60 hover:bg-cyan-950 hover:text-cyan-200'
            }`}
          >
            {t(entry.labelKey)}
          </button>
        ))}
      </div>

      {tab === 'space' && <SpaceScanPanel />}
      {tab === 'boot' && <BootTimePanel />}
      {tab === 'leftovers' && <LeftoversPanel />}
      {tab === 'drivers' && <DriverBackupPanel />}
      {tab === 'software' && <SoftwareUpdatesPanel />}
      {tab === 'process' && <ProcessDetailPanel />}
      {tab === 'security' && <SecurityCheckPanel />}
      {tab === 'power' && <AutoShutdownPanel />}
    </div>
  );
};

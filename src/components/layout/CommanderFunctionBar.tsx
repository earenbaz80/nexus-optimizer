import React from 'react';
import { useSystem } from '../../context/SystemContext';
import { NavigationTab } from '../../types/system';

export const CommanderFunctionBar: React.FC = () => {
  const { 
    activeTab, 
    setActiveTab, 
    startSystemScan, 
    scanState,
    boostProfile, 
    setBoostProfile,
    t 
  } = useSystem();

  const fnKeys: { num: string; keyName: string; action: () => void; tabMatch?: NavigationTab }[] = [
    { num: '1', keyName: 'fn1', action: () => setActiveTab('dashboard'), tabMatch: 'dashboard' },
    { num: '2', keyName: 'fn2', action: () => setActiveTab('drivers'), tabMatch: 'drivers' },
    { num: '3', keyName: 'fn3', action: () => setActiveTab('registry'), tabMatch: 'registry' },
    { num: '4', keyName: 'fn4', action: () => setActiveTab('monitor'), tabMatch: 'monitor' },
    { num: '5', keyName: 'fn5', action: () => setActiveTab('startup'), tabMatch: 'startup' },
    { num: '6', keyName: 'fn6', action: () => setActiveTab('uninstaller'), tabMatch: 'uninstaller' },
    { num: '7', keyName: 'fn7', action: () => setActiveTab('toolkit'), tabMatch: 'toolkit' },
    { num: '8', keyName: 'fn8', action: () => setActiveTab('settings'), tabMatch: 'settings' },
    { 
      num: '9', 
      keyName: 'fn9', 
      action: () => {
        setActiveTab('dashboard');
        if (scanState === 'idle') startSystemScan();
      } 
    },
    { 
      num: '10', 
      keyName: 'fn10', 
      action: () => setBoostProfile(boostProfile === 'gaming' ? 'balanced' : 'gaming') 
    }
  ];

  return (
    <nav
      aria-label="Commander Function Toolbar"
      className="fixed bottom-0 left-0 right-0 z-[100] bg-[#000030] border-t-2 border-cyan-400 p-0.5 font-mono select-none"
      style={{
        transform: 'translateZ(0)',
        WebkitFontSmoothing: 'antialiased',
        MozOsxFontSmoothing: 'grayscale',
        textRendering: 'geometricPrecision',
      }}
    >
      <div className="max-w-[1600px] mx-auto grid grid-cols-5 sm:grid-cols-10 gap-0.5 py-0.5 px-0.5">
        {fnKeys.map((fn) => {
          const isActive = fn.tabMatch && activeTab === fn.tabMatch;
          const translatedText = t(fn.keyName);
          return (
            <button
              key={fn.num}
              onClick={fn.action}
              type="button"
              className={`flex items-center justify-center border cursor-pointer font-bold w-full min-h-[34px] sm:min-h-[36px] ${
                isActive
                  ? 'bg-yellow-300 border-yellow-100 text-black'
                  : 'bg-[#000077] border-cyan-500/50 hover:bg-[#0000aa] text-white'
              }`}
              style={{
                transform: 'none',
                WebkitFontSmoothing: 'antialiased',
                MozOsxFontSmoothing: 'grayscale',
              }}
            >
              <span className="bg-black text-cyan-300 px-1 py-0.5 text-[10px] sm:text-[11px] shrink-0 font-extrabold border-r border-cyan-500/40 tabular-nums">
                {fn.num}
              </span>
              <span className="px-1 py-0.5 text-[10px] sm:text-[11px] uppercase font-bold tracking-tight whitespace-nowrap text-center select-none overflow-hidden text-ellipsis">
                {translatedText}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

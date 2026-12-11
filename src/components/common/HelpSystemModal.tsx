import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { useModalA11y } from '../../hooks/useModalA11y';
import { 
  HelpCircle, 
  X, 
  Search, 
  Terminal, 
  Cpu, 
  Database, 
  Rocket, 
  Trash2, 
  Wrench, 
  Settings, 
  Zap, 
  Activity, 
  ShieldCheck,
  BookOpen
} from 'lucide-react';

interface HelpSystemModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface HelpTopic {
  id: string;
  category: string;
  title: string;
  icon: React.ReactNode;
  content: string[];
  tips?: string[];
}

export const HelpSystemModal: React.FC<HelpSystemModalProps> = ({ isOpen, onClose }) => {
  const { t } = useSystem();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('shortcuts');

  const modalRef = useModalA11y(isOpen, onClose);

  if (!isOpen) return null;

  const topics: HelpTopic[] = [
    {
      id: 'shortcuts',
      category: t('helpTopicShortcutsCategory'),
      title: t('helpTopicShortcutsTitle'),
      icon: <Terminal className="w-4 h-4 text-yellow-300" />,
      content: [
        t('helpTopicShortcutsContent0'),
        t('helpTopicShortcutsContent1'),
        t('helpTopicShortcutsContent2'),
        t('helpTopicShortcutsContent3'),
        t('helpTopicShortcutsContent4'),
        t('helpTopicShortcutsContent5'),
        t('helpTopicShortcutsContent6'),
        t('helpTopicShortcutsContent7'),
        t('helpTopicShortcutsContent8'),
        t('helpTopicShortcutsContent9')
      ],
      tips: [t('helpTopicShortcutsTip0')]
    },
    {
      id: 'smartcare',
      category: t('helpTopicSmartcareCategory'),
      title: t('helpTopicSmartcareTitle'),
      icon: <Activity className="w-4 h-4 text-cyan-300" />,
      content: [
        t('helpTopicSmartcareContent0'),
        t('helpTopicSmartcareContent1'),
        t('helpTopicSmartcareContent2'),
        t('helpTopicSmartcareContent3')
      ],
      tips: [t('helpTopicSmartcareTip0')]
    },
    {
      id: 'drivers',
      category: t('drivers_subtab_drivers'),
      title: t('helpTopicDriversTitle'),
      icon: <Cpu className="w-4 h-4 text-yellow-300" />,
      content: [
        t('helpTopicDriversContent0'),
        t('helpTopicDriversContent1'),
        t('helpTopicDriversContent2')
      ]
    },
    {
      id: 'registry',
      category: t('helpTopicRegistryCategory'),
      title: t('helpTopicRegistryTitle'),
      icon: <Database className="w-4 h-4 text-cyan-300" />,
      content: [
        t('helpTopicRegistryContent0'),
        t('helpTopicRegistryContent1'),
        t('helpTopicRegistryContent2')
      ]
    },
    {
      id: 'telemetry',
      category: t('helpTopicTelemetryCategory'),
      title: t('helpTopicTelemetryTitle'),
      icon: <Zap className="w-4 h-4 text-emerald-300" />,
      content: [
        t('helpTopicTelemetryContent0'),
        t('helpTopicTelemetryContent1'),
        t('helpTopicTelemetryContent2')
      ]
    },
    {
      id: 'startup',
      category: t('helpTopicStartupCategory'),
      title: t('helpTopicStartupTitle'),
      icon: <Rocket className="w-4 h-4 text-rose-300" />,
      content: [
        t('helpTopicStartupContent0'),
        t('helpTopicStartupContent1'),
        t('helpTopicStartupContent2')
      ]
    },
    {
      id: 'uninstaller',
      category: t('helpTopicUninstallerCategory'),
      title: t('helpTopicUninstallerTitle'),
      icon: <Trash2 className="w-4 h-4 text-yellow-300" />,
      content: [
        t('helpTopicUninstallerContent0'),
        t('helpTopicUninstallerContent1')
      ]
    },
    {
      id: 'toolkit',
      category: t('helpTopicToolkitCategory'),
      title: t('helpTopicToolkitTitle'),
      icon: <Wrench className="w-4 h-4 text-cyan-300" />,
      content: [
        t('helpTopicToolkitContent0'),
        t('helpTopicToolkitContent1'),
        t('helpTopicToolkitContent2')
      ]
    }
  ];

  const filteredTopics = topics.filter((top) =>
    top.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    top.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
    top.content.some((c) => c.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const activeTopic = topics.find((t) => t.id === selectedTopicId) || topics[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5 font-mono select-none">
      <div ref={modalRef} className="w-full max-w-4xl bg-[var(--panel-bar)] border-2 border-cyan-400 text-white shadow-[0_0_30px_rgba(0,255,255,0.4)] flex flex-col max-h-[90vh]">
        
        {/* Header Ribbon */}
        <div className="bg-[var(--table-head)] text-black px-3 py-1.5 font-bold text-xs flex items-center justify-between border-b-2 border-cyan-300">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-black" />
            <span className="uppercase">{t('helpHeaderTitle')}</span>
          </div>
          <button
            onClick={onClose}
            className="bg-[var(--chrome)] text-cyan-300 hover:text-yellow-300 p-0.5 border border-cyan-300 cursor-pointer"
            title={t('helpCloseTitle')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Bar */}
        <div className="p-2.5 bg-[var(--panel-btn)] border-b border-cyan-500/40 flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-cyan-300 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder={t('helpSearchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[var(--panel-bar)] border border-cyan-400 pl-8 pr-2 py-1 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
            />
          </div>
          <span className="text-[11px] text-yellow-300 font-bold shrink-0">
            {t('helpHelpF1')}
          </span>
        </div>

        {/* Content Body */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 overflow-hidden min-h-[360px]">
          {/* Left Navigation Topics */}
          <div className="md:col-span-4 bg-[var(--panel-btn)] border-r border-cyan-500/40 p-2 overflow-y-auto max-h-[160px] md:max-h-none space-y-1">
            <span className="text-[10px] text-cyan-300 font-bold px-1 block uppercase">{t('helpTopicsDoc')}</span>
            {filteredTopics.map((top) => {
              const isSelected = top.id === activeTopic.id;
              return (
                <button
                  key={top.id}
                  onClick={() => setSelectedTopicId(top.id)}
                  className={`w-full text-left px-3 py-2 min-h-[44px] text-xs font-bold transition-all cursor-pointer flex items-center gap-2 border active:scale-[0.98] ${
                    isSelected
                      ? 'bg-cyan-400 text-black border-white shadow-[0_0_10px_rgba(0,255,255,0.4)]'
                      : 'bg-[var(--panel-bar)] text-slate-100 hover:bg-cyan-950 border-cyan-600/30'
                  }`}
                >
                  {top.icon}
                  <span className="break-words leading-snug">{top.title}</span>
                </button>
              );
            })}
          </div>

          {/* Right Topic Details */}
          <div className="md:col-span-8 p-3 sm:p-4 overflow-y-auto space-y-3 bg-[var(--panel-bar)]">
            <div className="flex items-center gap-2 border-b border-cyan-500/40 pb-2">
              {activeTopic.icon}
              <h3 className="text-sm font-bold text-yellow-300 uppercase">
                {activeTopic.title}
              </h3>
            </div>

            <div className="space-y-2 text-xs text-slate-100 leading-relaxed">
              {activeTopic.content.map((paragraph, idx) => (
                <div key={idx} className="bg-[var(--panel-btn)] p-2 sm:p-2.5 border border-cyan-500/30 flex items-start gap-2">
                  <span className="text-cyan-300 font-bold shrink-0">&gt;</span>
                  <span>{paragraph}</span>
                </div>
              ))}
            </div>

            {activeTopic.tips && activeTopic.tips.length > 0 && (
              <div className="mt-3 p-2.5 bg-[var(--warn-surface)] border border-yellow-400 text-yellow-200 text-xs space-y-1">
                <span className="font-bold text-yellow-300 block">{t('helpTechRecommendation')}</span>
                {activeTopic.tips.map((tip, i) => (
                  <p key={i} className="text-[11px] text-slate-200">
                    · {tip}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="bg-[var(--panel-deep)] p-2.5 border-t border-cyan-400 flex justify-between items-center text-xs flex-wrap gap-2">
          <span className="text-slate-300 text-[10px]">
            {t('helpFooterManual')}
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 min-h-[40px] bg-yellow-300 text-black font-extrabold hover:bg-yellow-200 active:scale-95 cursor-pointer text-xs"
            aria-label={t('helpCloseGuide')}
          >
            {t('helpCloseGuide')}
          </button>
        </div>
      </div>
    </div>
  );
};
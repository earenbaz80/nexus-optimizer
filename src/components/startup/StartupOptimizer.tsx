import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { MarqueeText } from '../common/MarqueeText';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { 
  Rocket, 
  Sparkles, 
  Timer, 
  Search
} from 'lucide-react';

export const StartupOptimizer: React.FC = () => {
  const {
    startupItems,
    toggleStartupItem,
    setStartupDelay,
    autoOptimizeStartup,
    estimatedBootTimeSec,
    t
  } = useSystem();

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const highImpactCount = startupItems.filter(
    (item) => item.impact === 'High' && item.enabled && !item.isDelayed
  ).length;

  const filteredItems = startupItems.filter((item) => {
    const matchesCategory = categoryFilter === 'all' || item.category === categoryFilter;
    const matchesSearch =
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.publisher.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.location.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="space-y-2 font-mono">
      <LiquidGlassCard variant="elevated" title={t('startup_module_title')}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center">
          <div className="lg:col-span-8 space-y-1">
            <h2 className="text-base font-bold text-white">
              {t('estimated_boot_time').toUpperCase()}: <span className="text-yellow-300">{estimatedBootTimeSec}s</span>
            </h2>
            <p className="text-xs text-slate-300">
              {t('startup_module_desc')}
            </p>

            {/* Timeline bar */}
            <div className="pt-0.5 space-y-0.5">
              <div className="flex justify-between text-[10px]">
                <span className="text-cyan-300">{t('kernel_core')} (3.8s)</span>
                <span className="text-yellow-300">{t('startup_apps')} (+{(estimatedBootTimeSec - 3.8).toFixed(1)}s)</span>
              </div>
              <div className="w-full h-2.5 bg-[#000040] border border-cyan-400 p-0.5 flex">
                <div
                  className="bg-cyan-400 h-full"
                  style={{ width: `${Math.min(100, (3.8 / estimatedBootTimeSec) * 100)}%` }}
                />
                <div
                  className="bg-yellow-300 h-full"
                  style={{ width: `${Math.max(5, ((estimatedBootTimeSec - 3.8) / estimatedBootTimeSec) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col items-center lg:items-end justify-center">
            <button
              onClick={autoOptimizeStartup}
              className="w-full sm:w-auto px-3 py-1.5 min-h-[34px] bg-yellow-300 text-black font-extrabold text-xs flex items-center justify-center gap-1.5 border border-white hover:bg-yellow-200 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('auto_optimize_startup_btn')}</span>
            </button>
            <span className="text-[10px] text-yellow-300 mt-0.5">
              {highImpactCount} {t('heavy_apps')}
            </span>
          </div>
        </div>
      </LiquidGlassCard>

      <CollapsibleSection
        id="startup-items"
        title="Entradas de arranque"
        badge={filteredItems.length}
        contentClassName="space-y-2"
      >
      {/* Filter toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1.5">
        <div className="flex items-center bg-[#000080] border border-cyan-400 p-0.5 text-xs">
          {['all', 'Startup App', 'Background Service'].map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 font-bold cursor-pointer ${
                categoryFilter === cat ? 'bg-cyan-400 text-black' : 'text-slate-300 hover:text-white'
              }`}
            >
              {cat === 'all' ? t('filter_all') : cat === 'Startup App' ? t('startup_apps') : t('startup_services')}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-cyan-300 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder={t('search_startup_placeholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[#000066] border border-cyan-400 pl-8 pr-2 py-1 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
          />
        </div>
      </div>

      {/* Items List */}
      <div className="space-y-1.5">
        {filteredItems.map((item) => {
          return (
            <LiquidGlassCard
              key={item.id}
              variant={!item.enabled ? 'default' : item.impact === 'High' ? 'amber' : 'default'}
              className="p-2.5"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <div className="flex-1 min-w-0">
                      <MarqueeText
                        text={item.name}
                        className={`text-xs sm:text-[13px] font-bold ${item.enabled ? 'text-white' : 'text-slate-400 line-through'}`}
                      />
                    </div>
                    <div className="max-w-[200px] min-w-0">
                      <MarqueeText text={`(${item.publisher})`} className="text-xs text-slate-300" />
                    </div>

                    <span className={`text-xs px-1.5 py-0.5 font-bold shrink-0 font-orbitron ${
                      item.impact === 'High' ? 'bg-rose-950 text-rose-300 border border-rose-500' : 'bg-[#000040] text-yellow-300 border border-yellow-500'
                    }`}>
                      {t('impact_label')}: {item.impact} (+{item.bootDelayMs}ms)
                    </span>
                  </div>

                  <div className="w-full min-w-0">
                    <MarqueeText text={item.location} className="text-xs text-cyan-300 font-mono" />
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end md:self-center flex-wrap">
                  <div className="flex items-center gap-1 text-xs bg-[#000040] px-2.5 py-1.5 min-h-[40px] border border-cyan-500">
                    <Timer className="w-3.5 h-3.5 text-cyan-300" />
                    <select
                      value={item.isDelayed ? item.delaySeconds : 0}
                      onChange={(e) => setStartupDelay(item.id, Number(e.target.value))}
                      disabled={!item.enabled}
                      className="bg-transparent text-xs text-yellow-300 focus:outline-none cursor-pointer py-0.5 font-bold"
                    >
                      <option value={0} className="bg-black">{t('immediate')}</option>
                      <option value={30} className="bg-black">{t('delay_30s')}</option>
                      <option value={60} className="bg-black">{t('delay_60s')}</option>
                    </select>
                  </div>

                  <button
                    onClick={() => toggleStartupItem(item.id)}
                    className={`px-3.5 py-2 min-h-[40px] font-bold text-xs cursor-pointer active:scale-95 flex items-center justify-center ${
                      item.enabled
                        ? 'bg-rose-500 text-white hover:bg-rose-400'
                        : 'bg-emerald-400 text-black hover:bg-emerald-300'
                    }`}
                  >
                    {item.enabled ? t('disable_btn') : t('enable_btn')}
                  </button>
                </div>
              </div>
            </LiquidGlassCard>
          );
        })}
      </div>
      </CollapsibleSection>
    </div>
  );
};

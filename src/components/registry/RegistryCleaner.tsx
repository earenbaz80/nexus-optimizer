import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { MarqueeText } from '../common/MarqueeText';
import { 
  Database, 
  CheckCircle2, 
  Sparkles, 
  RefreshCw, 
  Search
} from 'lucide-react';

export const RegistryCleaner: React.FC = () => {
  const {
    registryItems,
    toggleRegistryItem,
    toggleAllRegistryItems,
    fixSelectedRegistryItems,
    defragRegistry,
    isDefraggingRegistry,
    t
  } = useSystem();

  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const unfixedItems = registryItems.filter((i) => !i.isFixed);
  const selectedUnfixedCount = registryItems.filter((i) => i.selected && !i.isFixed).length;

  const filteredItems = registryItems.filter((item) => {
    const matchesCategory = selectedCategoryFilter === 'all' || item.category === selectedCategoryFilter;
    const matchesSearch = 
      item.keyPath.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.valueName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.issueDescription.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const categories = [
    'all',
    'Missing DLL',
    'ActiveX / COM',
    'Invalid File Extension',
    'Startup Reference',
    'Application Path',
    'MUI Cache'
  ];

  return (
    <div className="space-y-2 font-mono">
      <LiquidGlassCard variant="elevated" title={t('registry_module_title')}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white">
              {unfixedItems.length > 0
                ? `${unfixedItems.length} ${t('registry_issues_found')}`
                : t('registry_clean')}
            </h2>
            <p className="text-xs text-slate-300">
              {t('registry_module_desc')}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={defragRegistry}
              disabled={isDefraggingRegistry}
              className="px-2.5 py-1 min-h-[34px] bg-[#000080] border border-cyan-400 text-cyan-300 hover:bg-cyan-900 font-bold text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isDefraggingRegistry ? 'animate-spin' : ''}`} />
              <span>{t('defrag_registry_btn')}</span>
            </button>

            <button
              onClick={fixSelectedRegistryItems}
              disabled={selectedUnfixedCount === 0}
              className="px-3 py-1 min-h-[34px] bg-yellow-300 text-black font-extrabold text-xs flex items-center gap-1 border border-white hover:bg-yellow-200 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('fix_selected_registry_btn')} ({selectedUnfixedCount})</span>
            </button>
          </div>
        </div>
      </LiquidGlassCard>

      {/* Filter toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-1.5">
        <div className="flex items-center bg-[#000080] border border-cyan-400 p-0.5 text-xs overflow-x-auto touch-pan-x no-scrollbar">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategoryFilter(cat)}
              className={`px-2.5 py-1 min-h-[34px] font-bold whitespace-nowrap cursor-pointer ${
                selectedCategoryFilter === cat ? 'bg-cyan-400 text-black' : 'text-slate-300 hover:text-white'
              }`}
            >
              {cat === 'all' ? t('filter_all') : cat}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-cyan-300 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder={t('search_registry_placeholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[#000066] border border-cyan-400 pl-8 pr-2 py-1 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
          />
        </div>
      </div>

      {/* Select buttons */}
      <div className="flex items-center justify-between px-1 text-xs bg-[#000066] border border-cyan-500/40 p-1">
        <div className="flex items-center gap-2">
          <button
            onClick={() => toggleAllRegistryItems(true)}
            className="text-yellow-300 hover:text-white font-bold cursor-pointer"
          >
            {t('selectAll')}
          </button>
          <button
            onClick={() => toggleAllRegistryItems(false)}
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            {t('deselectAll')}
          </button>
        </div>

        <span className="text-cyan-300 text-[10px]">
          {filteredItems.length} {t('treemap_files_count')}
        </span>
      </div>

      {/* Registry Items Tree List */}
      <div className="space-y-1.5">
        {filteredItems.map((item) => {
          return (
            <LiquidGlassCard
              key={item.id}
              variant={item.isFixed ? 'default' : 'amber'}
              className="p-2.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={item.selected}
                    disabled={item.isFixed}
                    onChange={() => toggleRegistryItem(item.id)}
                    className="mt-1 accent-cyan-400 cursor-pointer"
                  />

                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <div className="flex-1 min-w-0">
                        <MarqueeText
                          text={item.keyPath}
                          className="text-xs font-bold text-yellow-300"
                        />
                      </div>
                      <span className="text-[10px] bg-black text-cyan-300 px-1 border border-cyan-400 shrink-0">
                        {item.category}
                      </span>
                    </div>

                    <div className="w-full min-w-0">
                      <MarqueeText
                        text={`${item.valueName}: ${item.issueDescription}`}
                        className="text-xs text-slate-200"
                      />
                    </div>
                  </div>
                </div>

                <div className="shrink-0 self-end sm:self-center">
                  {item.isFixed ? (
                    <span className="text-xs text-emerald-300 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {t('up_to_date_badge')}
                    </span>
                  ) : (
                    <span className="text-xs text-rose-300 font-bold">
                      {t('driver_status_outdated')}
                    </span>
                  )}
                </div>
              </div>
            </LiquidGlassCard>
          );
        })}
      </div>
    </div>
  );
};

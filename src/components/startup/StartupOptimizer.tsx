import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { MarqueeText } from '../common/MarqueeText';
import { CollapsibleSection } from '../common/CollapsibleSection';
import { Search } from 'lucide-react';

export const StartupOptimizer: React.FC = () => {
  const {
    startupItems,
    toggleStartupItem,
    t
  } = useSystem();

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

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
      {/* Sin tiempo de arranque ni impacto: se listan las entradas que el host
          informa y nada más. La duración del boot no la reporta Windows, y el
          "impacto" era un literal por hive, no una medición. */}
      <LiquidGlassCard variant="elevated" title="ARRANQUE DEL SISTEMA: LO QUE EL HOST REPORTA">
        <div className="space-y-1">
          <p className="text-xs text-slate-300">
            Entradas de inicio de <span className="text-cyan-300">HKCU\Software\Microsoft\Windows\CurrentVersion\Run</span>,
            {' '}<span className="text-cyan-300">HKLM\Software\Microsoft\Windows\CurrentVersion\Run</span>
            {' '}y servicios habilitados. Se puede habilitar o deshabilitar cada una.
          </p>
          <p className="text-xs text-amber-300">
            El host no informa cuánto tarda el arranque ni el costo de cada entrada: no se estiman tiempos ni impactos.
          </p>
          <span className="text-[10px] text-cyan-300">
            {startupItems.length} entradas leídas · {startupItems.filter((item) => item.enabled).length} habilitadas
          </span>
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
        <div className="flex items-center bg-[var(--panel-bar)] border border-cyan-400 p-0.5 text-xs">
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
            className="w-full bg-[var(--panel-btn)] border border-cyan-400 pl-8 pr-2 py-1 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
          />
        </div>
      </div>

      {/* Items List */}
      <div className="space-y-1.5">
        {filteredItems.map((item) => {
          return (
            <LiquidGlassCard key={item.id} className="p-2.5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <div className="flex-1 min-w-0">
                      <MarqueeText
                        text={item.name}
                        className={`text-xs sm:text-[13px] font-bold ${item.enabled ? 'text-white' : 'text-slate-400 line-through'}`}
                      />
                    </div>
                    {item.publisher?.trim() && (
                      <div className="max-w-[200px] min-w-0">
                        <MarqueeText text={item.publisher.trim()} className="text-xs text-slate-300" />
                      </div>
                    )}

                    <span className={`text-xs px-1.5 py-0.5 font-bold shrink-0 font-orbitron ${
                      item.enabled ? 'bg-[var(--panel-deep)] text-emerald-300 border border-emerald-500' : 'bg-[var(--panel-deep)] text-slate-400 border border-slate-500'
                    }`}>
                      {item.enabled ? 'HABILITADA' : 'DESHABILITADA'}
                    </span>
                  </div>

                  <div className="w-full min-w-0">
                    <MarqueeText text={item.location} className="text-xs text-cyan-300 font-mono" />
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end md:self-center flex-wrap">
                  <button
                    onClick={() => toggleStartupItem(item.id)}
                    className={`px-3.5 py-2 min-h-[40px] font-bold text-xs cursor-pointer active:scale-95 flex items-center justify-center ${
                      item.enabled
                        ? 'bg-[var(--danger-fill)] text-white hover:bg-[var(--danger-fill-hover)]'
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

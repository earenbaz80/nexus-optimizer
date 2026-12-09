import React, { useEffect, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { translateStored } from '../../i18n/translations';

interface CollapsibleSectionProps {
  /** Stable id used to remember the open/closed state across sessions. */
  id: string;
  title: React.ReactNode;
  icon?: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  /** Controls rendered on the right of the header (they do not toggle the section). */
  actions?: React.ReactNode;
  /** Controlled open state; when omitted the section keeps its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  variant?: 'card' | 'plain';
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

const STORAGE_PREFIX = 'nexus_ui_section_';

function readStoredOpen(id: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + id);
    if (raw === null) return fallback;
    return raw === '1';
  } catch {
    return fallback;
  }
}

/** Open state a section was left in, for callers that control it. */
export function readStoredSectionOpen(id: string, fallback: boolean): boolean {
  return readStoredOpen(id, fallback);
}

/**
 * Accessible section that remembers whether the user left it open or closed.
 * The content stays mounted (hidden) so filters, charts and inputs keep their state.
 */
export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  id,
  title,
  icon,
  subtitle,
  badge,
  actions,
  open: controlledOpen,
  onOpenChange,
  defaultOpen = true,
  variant = 'card',
  className = '',
  contentClassName = '',
  children
}) => {
  const [ownOpen, setOwnOpen] = useState(() => readStoredOpen(id, defaultOpen));
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : ownOpen;
  const setOpen = (next: boolean) => {
    if (!isControlled) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const panelId = useId();

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PREFIX + id, open ? '1' : '0');
    } catch {
      // Storage unavailable: the section still works for this session.
    }
  }, [id, open]);

  const shell = variant === 'card'
    ? 'border border-cyan-500/60 bg-[var(--panel-soft)]/60'
    : '';

  return (
    <section className={`${shell} ${className}`}>
      <div className={`flex items-center justify-between gap-2 ${variant === 'card' ? 'bg-[var(--panel-bar)] border-b border-cyan-500/40' : 'bg-[var(--panel-bar)] border border-cyan-600/60'} px-2 py-1`}>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={panelId}
          title={open ? translateStored('secCollapse') : translateStored('secExpand')}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer hover:text-white group"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 text-cyan-300 shrink-0 transition-transform duration-150 ${open ? '' : '-rotate-90'}`}
          />
          {icon && <span className="shrink-0 text-cyan-300">{icon}</span>}
          <span className="text-xs font-bold text-cyan-100 uppercase tracking-wide truncate group-hover:text-white">
            {title}
          </span>
          {badge !== undefined && (
            <span className="text-[10px] font-bold bg-[var(--chrome)] text-yellow-300 border border-cyan-700 px-1 shrink-0">
              {badge}
            </span>
          )}
          {subtitle && (
            <span className="text-[10px] text-slate-400 truncate hidden sm:inline">{subtitle}</span>
          )}
        </button>
        {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
      </div>

      <div id={panelId} hidden={!open} className={contentClassName}>
        {children}
      </div>
    </section>
  );
};

import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { apiFetch } from '../../utils/realSystemEngine';
import { hostText, responseText } from '../../shared/hostMessages';
import { formatBytes } from './format';

interface LeftoverItem {
  path: string;
  kind: 'directory' | 'file';
  sizeBytes: number;
}

export const LeftoversPanel: React.FC = () => {
  const { t, showToast } = useSystem();
  const [name, setName] = useState('');
  const [publisher, setPublisher] = useState('');
  const [items, setItems] = useState<LeftoverItem[]>([]);
  const [roots, setRoots] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState('');
  // "No matches" is a result: it only shows after a search ran.
  const [searched, setSearched] = useState(false);

  const search = async () => {
    setScanning(true);
    setNote('');
    setSearched(false);
    try {
      const query = new URLSearchParams({ name, publisher }).toString();
      const res = await apiFetch(`/api/system/apps/leftovers?${query}`);
      const data = await res.json();
      if (!data.success) {
        setItems([]);
        setRoots([]);
        setSelected([]);
        // `advLeftoversError` carries {detail}: give it the host's reason.
        const detail = responseText(data, t, t('advSpaceNoReason'));
        setNote(hostText({ key: 'advLeftoversError', params: { detail } }, t));
        return;
      }
      setItems(Array.isArray(data.items) ? data.items : []);
      setRoots(Array.isArray(data.roots) ? data.roots : []);
      setSelected([]);
      setSearched(true);
    } catch {
      setNote(hostText({ key: 'advLeftoversError', params: { detail: t('advSpaceRequestFailed') } }, t));
    } finally {
      setScanning(false);
    }
  };

  const toggle = (path: string) => {
    setSelected((prev) => (prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]));
  };

  const toggleAll = () => {
    setSelected((prev) => (prev.length === items.length ? [] : items.map((item) => item.path)));
  };

  const remove = async () => {
    if (selected.length === 0) return;
    const question = hostText({ key: 'advLeftoversConfirm', params: { count: selected.length } }, t);
    if (typeof window !== 'undefined' && !window.confirm(question)) return;

    setDeleting(true);
    try {
      const res = await apiFetch('/api/system/apps/leftovers/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: selected })
      });
      const data = await res.json();
      const deleted: string[] = Array.isArray(data.deleted) ? data.deleted : [];
      const failed: Array<{ path: string; error?: string; errorKey?: string }> = Array.isArray(data.failed)
        ? data.failed
        : [];

      if (deleted.length > 0) {
        showToast(hostText({ key: 'advLeftoversDone', params: { count: deleted.length } }, t), true);
      }
      if (failed.length > 0) {
        const first = failed[0];
        const detail = first.errorKey ? t(first.errorKey) : first.error || t('advSpaceNoReason');
        showToast(hostText({ key: 'advLeftoversFailed', params: { detail } }, t), false);
      }
      if (deleted.length === 0 && failed.length === 0) {
        // Nothing was deleted and nothing failed: show the host's own reason.
        showToast(responseText(data, t, t('advLeftoversNone')), false);
      }
      const removed = new Set(deleted);
      setItems((prev) => prev.filter((item) => !removed.has(item.path)));
      setSelected((prev) => prev.filter((path) => !removed.has(path)));
      if (deleted.length > 0 && data.backupDir) {
        setNote(hostText({ key: 'advLeftoversBackup', params: { path: data.backupDir } }, t));
      }
    } catch {
      showToast(hostText({ key: 'advLeftoversFailed', params: { detail: t('advSpaceRequestFailed') } }, t));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-2 font-mono">
      <div className="border-2 border-cyan-400 bg-[var(--panel-bar)] p-2 space-y-2">
        <div className="text-xs font-bold text-yellow-300 border-b border-cyan-500/40 pb-1">
          {t('advLeftoversTitle')}
        </div>
        <p className="text-[11px] text-cyan-200 leading-relaxed">{t('advLeftoversSubtitle')}</p>

        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-0.5 text-[11px] text-slate-300">
            <span>{t('advLeftoversName')}</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="bg-black/60 border border-cyan-600 text-cyan-100 text-xs px-2 py-1 w-56 outline-none focus:border-cyan-300"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] text-slate-300">
            <span>{t('advLeftoversPublisher')}</span>
            <input
              value={publisher}
              onChange={(event) => setPublisher(event.target.value)}
              className="bg-black/60 border border-cyan-600 text-cyan-100 text-xs px-2 py-1 w-48 outline-none focus:border-cyan-300"
            />
          </label>
          <button
            onClick={() => void search()}
            disabled={scanning}
            className="px-3 py-1 bg-cyan-400 text-black text-xs font-bold hover:bg-cyan-300 disabled:opacity-50 cursor-pointer"
          >
            {scanning ? t('advLeftoversSearching') : t('advLeftoversSearch')}
          </button>
        </div>
      </div>

      <div className="border-2 border-cyan-400/60 bg-[var(--panel-deep)] p-2 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-cyan-300">
          <span>{hostText({ key: 'advLeftoversSelected', params: { count: selected.length } }, t)}</span>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleAll}
              disabled={items.length === 0}
              className="px-2 py-0.5 border border-cyan-500 text-cyan-200 hover:bg-cyan-950 disabled:opacity-40 cursor-pointer"
            >
              {t('advLeftoversSelectAll')}
            </button>
            <button
              onClick={() => void remove()}
              disabled={selected.length === 0 || deleting}
              className="px-2 py-0.5 border border-rose-400 text-rose-200 hover:bg-rose-950 disabled:opacity-40 cursor-pointer"
            >
              {t('advLeftoversDelete')}
            </button>
          </div>
        </div>

        {note && <p className="text-[11px] text-yellow-200 break-all">{note}</p>}

        {items.length === 0 && searched ? (
          <p className="text-[11px] text-slate-400">{t('advLeftoversEmpty')}</p>
        ) : (
          <div className="space-y-1 max-h-72 overflow-y-auto">
            {items.map((item) => (
              <label
                key={item.path}
                className="flex items-center gap-2 border border-cyan-700/50 bg-black/30 px-2 py-1 text-[11px] text-slate-200"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(item.path)}
                  onChange={() => toggle(item.path)}
                  className="accent-cyan-400"
                />
                <span className="text-cyan-300 shrink-0 w-20 text-right">{formatBytes(item.sizeBytes)}</span>
                <span className="truncate" title={item.path}>{item.path}</span>
              </label>
            ))}
          </div>
        )}

        {roots.length > 0 && (
          <p className="text-[10px] text-cyan-500 break-all">{roots.join(' · ')}</p>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { apiFetch } from '../../utils/realSystemEngine';
import { replyText, responseText } from '../../shared/hostMessages';
import { formatBytes } from './format';

type Tab = 'large' | 'duplicates' | 'empty' | 'shred';

interface LargeFile {
  path: string;
  sizeBytes: number;
}

interface DuplicateGroup {
  sizeBytes: number;
  hash: string;
  files: string[];
}

interface ScanReply {
  success?: boolean;
  errorKey?: string;
  error?: string;
  files?: LargeFile[];
  groups?: DuplicateGroup[];
  folders?: string[];
  truncated?: boolean;
}

export const SpaceScanPanel: React.FC = () => {
  const { t, showToast } = useSystem();
  const [tab, setTab] = useState<Tab>('large');
  const [root, setRoot] = useState('');
  const [minMb, setMinMb] = useState(50);
  const [minKb, setMinKb] = useState(512);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [files, setFiles] = useState<LargeFile[]>([]);
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [folders, setFolders] = useState<string[]>([]);

  const [shredPath, setShredPath] = useState('');
  const [passes, setPasses] = useState(3);
  const [shredding, setShredding] = useState(false);
  // The list can shred a row without going to the shredder tab: the route still
  // accepts only the paths the last scan offered.
  const [shreddingPath, setShreddingPath] = useState('');
  // The empty message only belongs after a scan ran for this tab: before it,
  // "nothing to show" would read as a result nobody measured.
  const [scannedTab, setScannedTab] = useState<Tab | null>(null);

  const tabs: Array<{ id: Tab; labelKey: string }> = [
    { id: 'large', labelKey: 'advSpaceTabLarge' },
    { id: 'duplicates', labelKey: 'advSpaceTabDuplicates' },
    { id: 'empty', labelKey: 'advSpaceTabEmpty' },
    { id: 'shred', labelKey: 'advSpaceTabShred' }
  ];

  const clearResults = () => {
    setFiles([]);
    setGroups([]);
    setFolders([]);
    setTruncated(false);
    setError('');
  };

  const runScan = async () => {
    clearResults();
    if (!root.trim()) {
      setError(t('advInvalidRoot'));
      return;
    }
    setLoading(true);
    try {
      const query =
        tab === 'large'
          ? `/api/system/space/large?root=${encodeURIComponent(root.trim())}&minMb=${minMb}`
          : tab === 'duplicates'
            ? `/api/system/space/duplicates?root=${encodeURIComponent(root.trim())}&minKb=${minKb}`
            : `/api/system/space/empty-folders?root=${encodeURIComponent(root.trim())}`;
      const res = await apiFetch(query);
      const data = (await res.json()) as ScanReply;
      if (!data.success) {
        setError(responseText(data, t, t('advSpaceNoReason')));
        return;
      }
      setTruncated(Boolean(data.truncated));
      if (tab === 'large') setFiles(data.files || []);
      if (tab === 'duplicates') setGroups(data.groups || []);
      if (tab === 'empty') setFolders(data.folders || []);
      setScannedTab(tab);
    } catch {
      setError(t('advSpaceRequestFailed'));
    } finally {
      setLoading(false);
    }
  };

  const runShred = async () => {
    if (!shredPath.trim()) {
      setError(t('advShredMissingPath'));
      return;
    }
    if (!window.confirm(t('advSpaceShredConfirm'))) return;
    setError('');
    setShredding(true);
    try {
      const res = await apiFetch('/api/system/space/shred', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: shredPath.trim(), passes })
      });
      const data = await res.json();
      showToast(replyText(data, t, 'advSpaceShredDone', 'advSpaceNoReason'), Boolean(data.success));
      if (data.success) setShredPath('');
    } catch {
      showToast(t('advSpaceRequestFailed'));
    } finally {
      setShredding(false);
    }
  };

  const shredFromList = async (filePath: string) => {
    if (!window.confirm(t('advSpaceShredConfirm'))) return;
    setShreddingPath(filePath);
    try {
      const res = await apiFetch('/api/system/space/shred', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: filePath, passes })
      });
      const data = await res.json();
      showToast(replyText(data, t, 'advSpaceShredDone', 'advSpaceNoReason'), Boolean(data.success));
      if (data.success) setFiles((previous) => previous.filter((file) => file.path !== filePath));
    } catch {
      showToast(t('advSpaceRequestFailed'));
    } finally {
      setShreddingPath('');
    }
  };

  const emptyResult =
    !loading &&
    !error &&
    scannedTab === tab &&
    ((tab === 'large' && files.length === 0) ||
      (tab === 'duplicates' && groups.length === 0) ||
      (tab === 'empty' && folders.length === 0));

  return (
    <div className="space-y-2 font-mono">
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((item) => (
          <button
            key={item.id}
            onClick={() => {
              setTab(item.id);
              clearResults();
            }}
            className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
              tab === item.id
                ? 'bg-cyan-400 text-black border-white'
                : 'bg-[var(--panel-sunken)] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
          >
            {t(item.labelKey)}
          </button>
        ))}
      </div>

      {tab !== 'shred' && (
        <div className="space-y-2">
          <label htmlFor="adv-space-root" className="block text-xs text-cyan-300 font-bold">
            {t('advSpaceRootLabel')}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="adv-space-root"
              type="text"
              value={root}
              onChange={(event) => setRoot(event.target.value)}
              placeholder={t('advSpaceRootPlaceholder')}
              className="flex-1 min-w-[220px] bg-[var(--panel-sunken)] border border-cyan-800 px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
            {tab === 'large' && (
              <>
                <label htmlFor="adv-space-min-mb" className="text-xs text-slate-300 self-center">
                  {t('advSpaceMinMb')}
                </label>
                <input
                  id="adv-space-min-mb"
                  type="number"
                  min={1}
                  max={10000}
                  value={minMb}
                  onChange={(event) => setMinMb(Math.min(10000, Math.max(1, Number(event.target.value) || 1)))}
                  className="w-20 bg-[var(--panel-sunken)] border border-cyan-800 px-2 py-1 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </>
            )}
            {tab === 'duplicates' && (
              <>
                <label htmlFor="adv-space-min-kb" className="text-xs text-slate-300 self-center">
                  {t('advSpaceMinKb')}
                </label>
                <input
                  id="adv-space-min-kb"
                  type="number"
                  min={1}
                  max={1000000}
                  value={minKb}
                  onChange={(event) => setMinKb(Math.min(1000000, Math.max(1, Number(event.target.value) || 1)))}
                  className="w-24 bg-[var(--panel-sunken)] border border-cyan-800 px-2 py-1 text-xs text-white focus:outline-none focus:border-cyan-400"
                />
              </>
            )}
            <button
              onClick={runScan}
              disabled={loading}
              className="px-3 py-1.5 text-xs font-bold bg-cyan-400 text-black border border-white hover:bg-cyan-300 cursor-pointer disabled:opacity-50"
            >
              {loading ? t('advSpaceScanning') : t('advSpaceScan')}
            </button>
          </div>

          <p className="text-[11px] text-slate-400">
            {tab === 'large' && t('advSpaceLargeNote')}
            {tab === 'duplicates' && t('advSpaceDuplicatesNote')}
            {tab === 'empty' && t('advSpaceEmptyNote')}
          </p>

          {error && (
            <p className="text-[11px] text-rose-300 bg-[var(--danger-surface)] border border-rose-700 p-2 break-words">
              {error}
            </p>
          )}
          {truncated && <p className="text-[11px] text-yellow-300">{t('advSpaceTruncated')}</p>}
          {emptyResult && <p className="text-xs text-slate-400">{t('advSpaceEmptyResult')}</p>}

          {tab === 'large' && files.length > 0 && (
            <div className="space-y-1 max-h-72 overflow-y-auto">
              {/* The row button uses the same passes as the shredder tab: the
                  number is shown and changed here, where the button is. */}
              <div className="flex items-center gap-2 text-[11px] text-slate-300">
                <label htmlFor="adv-space-list-passes">{t('advSpaceShredPasses')}</label>
                <input
                  id="adv-space-list-passes"
                  type="number"
                  min={1}
                  max={3}
                  value={passes}
                  onChange={(event) => setPasses(Math.min(3, Math.max(1, Number(event.target.value) || 1)))}
                  className="w-14 bg-[var(--panel-sunken)] border border-cyan-800 px-1 py-0.5 text-[11px] text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div className="flex justify-between text-[11px] text-yellow-300 border-b border-cyan-800 pb-1">
                <span>{t('advSpacePathHeader')}</span>
                <span>{t('advSpaceSizeHeader')}</span>
              </div>
              {files.map((file) => (
                <div
                  key={file.path}
                  className="flex items-start justify-between gap-2 p-1.5 bg-[var(--panel-sunken)] border border-cyan-800 text-[11px]"
                >
                  <span className="text-slate-200 break-all">{file.path}</span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="text-cyan-300 font-bold">{formatBytes(file.sizeBytes)}</span>
                    <button
                      onClick={() => void shredFromList(file.path)}
                      disabled={Boolean(shreddingPath)}
                      title={`${t('advSpaceShredPasses')}: ${passes}`}
                      className="px-2 py-0.5 text-[11px] font-bold bg-rose-500/20 text-rose-200 border border-rose-400/40 hover:bg-rose-500/30 cursor-pointer disabled:opacity-50"
                    >
                      {shreddingPath === file.path ? t('advSpaceShredding') : `${t('advSpaceShredBtn')} ${passes}×`}
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}

          {tab === 'duplicates' && groups.length > 0 && (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {groups.map((group) => (
                <div key={group.hash} className="p-2 bg-[var(--panel-sunken)] border border-cyan-800 space-y-1">
                  <div className="flex justify-between text-[11px] text-cyan-300 font-bold">
                    <span>{formatBytes(group.sizeBytes)}</span>
                    <span>{group.files.length}</span>
                  </div>
                  {group.files.map((file) => (
                    <div key={file} className="text-[11px] text-slate-300 break-all">
                      {file}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {tab === 'empty' && folders.length > 0 && (
            <div className="space-y-1 max-h-72 overflow-y-auto">
              {folders.map((folder) => (
                <div
                  key={folder}
                  className="p-1.5 bg-[var(--panel-sunken)] border border-cyan-800 text-[11px] text-slate-200 break-all"
                >
                  {folder}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'shred' && (
        <div className="space-y-2">
          <label htmlFor="adv-space-shred-path" className="block text-xs text-cyan-300 font-bold">
            {t('advSpaceShredPath')}
          </label>
          <input
            id="adv-space-shred-path"
            type="text"
            value={shredPath}
            onChange={(event) => setShredPath(event.target.value)}
            placeholder={t('advSpaceRootPlaceholder')}
            className="w-full bg-[var(--panel-sunken)] border border-cyan-800 px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <div className="flex items-center gap-2">
            <label htmlFor="adv-space-shred-passes" className="text-xs text-slate-300">
              {t('advSpaceShredPasses')}
            </label>
            <input
              id="adv-space-shred-passes"
              type="number"
              min={1}
              max={3}
              value={passes}
              // The host stops at 3 passes: asking for 7 would do 3 silently.
              onChange={(event) => setPasses(Math.min(3, Math.max(1, Number(event.target.value) || 1)))}
              className="w-16 bg-[var(--panel-sunken)] border border-cyan-800 px-2 py-1 text-xs text-white focus:outline-none focus:border-cyan-400"
            />
            <button
              onClick={runShred}
              disabled={shredding}
              className="px-3 py-1.5 text-xs font-bold bg-rose-500/20 text-rose-200 border border-rose-400/40 hover:bg-rose-500/30 cursor-pointer disabled:opacity-50"
            >
              {shredding ? t('advSpaceShredding') : t('advSpaceShredBtn')}
            </button>
          </div>
          <p className="text-[11px] text-yellow-300">{t('advSpaceShredWarn')}</p>
          {error && (
            <p className="text-[11px] text-rose-300 bg-[var(--danger-surface)] border border-rose-700 p-2 break-words">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

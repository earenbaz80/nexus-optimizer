import React, { useCallback, useEffect, useState } from 'react';
import { Archive, HardDriveDownload, RefreshCw, RotateCcw } from 'lucide-react';
import { useSystem } from '../../context/SystemContext';
import { apiFetch } from '../../utils/realSystemEngine';
import { hostText, responseText } from '../../shared/hostMessages';
import { formatBytes } from './format';

interface SavedLeftoverItem {
  name: string;
  original: string;
  sizeBytes: number;
}

interface SavedLeftoverBackup {
  path: string;
  name: string;
  createdAt: string | null;
  sizeBytes: number;
  items: SavedLeftoverItem[];
}

interface DriverBackup {
  path: string;
  name: string;
  fileCount: number;
  sizeBytes: number;
  createdAt: string | null;
}

function formatDate(value: string | null, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(locale);
}

const PICK_STORAGE_KEY = 'nexus_driver_pick';

// The marks per backup folder, kept so that closing the window or changing
// backup does not make a person mark ten .inf files again.
function readPickedMarks(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(PICK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const marks: Record<string, string[]> = {};
    for (const [folder, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue;
      const names = value.filter((item): item is string => typeof item === 'string');
      if (names.length > 0) marks[folder] = names;
    }
    return marks;
  } catch {
    return {};
  }
}

function savePickedMarks(marks: Record<string, string[]>): void {
  try {
    localStorage.setItem(PICK_STORAGE_KEY, JSON.stringify(marks));
  } catch {
    // A full or blocked storage must not break the picker.
  }
}

export const DriverBackupPanel: React.FC = () => {
  const { showToast, t, language } = useSystem();
  const [backups, setBackups] = useState<DriverBackup[]>([]);
  const [dir, setDir] = useState('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [confirmPath, setConfirmPath] = useState<string | null>(null);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [lastRestore, setLastRestore] = useState<{
    added: number;
    failed: number;
    canceled: boolean;
    stopped: boolean;
    failures: Array<{ name: string; reason: string }>;
  } | null>(null);
  const [progress, setProgress] = useState<{ total: number; done: number } | null>(null);
  const [stopping, setStopping] = useState(false);
  const [lastExport, setLastExport] = useState<string | null>(null);
  const [leftovers, setLeftovers] = useState<SavedLeftoverBackup[]>([]);
  const [loadingLeftovers, setLoadingLeftovers] = useState(false);
  const [confirmLeftovers, setConfirmLeftovers] = useState<string | null>(null);
  const [restoringLeftovers, setRestoringLeftovers] = useState<string | null>(null);
  const [confirmDeleteLeftovers, setConfirmDeleteLeftovers] = useState<string | null>(null);
  const [deletingLeftovers, setDeletingLeftovers] = useState<string | null>(null);
  const [pickerFolder, setPickerFolder] = useState<string | null>(null);
  const [pickerFiles, setPickerFiles] = useState<Array<{ name: string; relative: string }>>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickedMarks, setPickedMarks] = useState<Record<string, string[]>>(readPickedMarks);
  const picked = pickerFolder ? pickedMarks[pickerFolder] ?? [] : [];
  const [confirmPicked, setConfirmPicked] = useState(false);
  const [pickFilter, setPickFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/system/drivers/backups');
      const data = await res.json();
      if (data.errorKey || data.error) {
        showToast(responseText(data, t, t('advDrvBackupErrList')));
      }
      setBackups(Array.isArray(data.backups) ? data.backups : []);
      setDir(typeof data.dir === 'string' ? data.dir : '');
    } catch {
      showToast(t('advDrvBackupErrList'));
    } finally {
      setLoading(false);
    }
  }, [showToast, t]);

  const loadLeftovers = useCallback(async () => {
    setLoadingLeftovers(true);
    try {
      const res = await apiFetch('/api/system/apps/leftovers/backups');
      const data = await res.json();
      if (data.errorKey || data.error) {
        showToast(responseText(data, t, t('advDrvLbErrList')));
      }
      setLeftovers(Array.isArray(data.backups) ? data.backups : []);
    } catch {
      showToast(t('advDrvLbErrList'));
    } finally {
      setLoadingLeftovers(false);
    }
  }, [showToast, t]);

  useEffect(() => {
    void load();
    void loadLeftovers();
  }, [load, loadLeftovers]);

  // While the batch runs, ask how many packages are done. 144 take minutes,
  // and a silent screen looks like a stuck app. The read also runs on mount:
  // after a reload the batch is still installing, and the panel must show it.
  // The timer exists only while a batch runs: an idle panel asks nothing.
  const readProgress = useCallback(async () => {
    try {
      const res = await apiFetch('/api/system/drivers/backup/restore/progress');
      const data = await res.json();
      if (data?.running) {
        setProgress({ total: Number(data.total) || 0, done: Number(data.done) || 0 });
      } else if (!restoring) {
        setProgress(null);
      }
    } catch {
      // A missed poll does not stop the restore.
    }
  }, [restoring]);

  useEffect(() => {
    void readProgress();
  }, [readProgress]);

  useEffect(() => {
    if (!restoring) return;
    const timer = window.setInterval(() => void readProgress(), 1000);
    return () => window.clearInterval(timer);
  }, [restoring, readProgress]);

  const removeLeftoverBackup = async (folder: string) => {
    setDeletingLeftovers(folder);
    setConfirmDeleteLeftovers(null);
    try {
      const res = await apiFetch('/api/system/apps/leftovers/backup/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder })
      });
      const data = await res.json();
      if (data.success) {
        showToast(t('advDrvLbDeleted'), true);
      } else {
        showToast(responseText(data, t, t('advDrvLbErrDelete')));
      }
      await loadLeftovers();
    } catch {
      showToast(t('advDrvLbErrDelete'));
    } finally {
      setDeletingLeftovers(null);
    }
  };

  const restoreLeftovers = async (backup: SavedLeftoverBackup) => {
    setRestoringLeftovers(backup.path);
    setConfirmLeftovers(null);
    try {
      const res = await apiFetch('/api/system/apps/leftovers/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder: backup.path })
      });
      const data = await res.json();
      const restored = Array.isArray(data.restored) ? data.restored.length : 0;
      const failed: Array<{ path: string; error?: string; errorKey?: string }> = Array.isArray(data.failed)
        ? data.failed
        : [];
      const total = restored + failed.length;
      if (restored > 0) {
        showToast(hostText({ key: 'advDrvLbDone', params: { restored, total } }, t), true);
      }
      if (failed.length > 0) {
        const first = failed[0];
        const detail = first.errorKey ? t(first.errorKey) : first.error || t('advSpaceNoReason');
        showToast(hostText({ key: 'advDrvLbFailed', params: { detail } }, t), false);
      }
      if (total === 0) {
        showToast(responseText(data, t, t('advDrvLbErrRestore')), false);
      }
      await loadLeftovers();
    } catch {
      showToast(t('advDrvLbErrRestore'));
    } finally {
      setRestoringLeftovers(null);
    }
  };

  const createBackup = async () => {
    setExporting(true);
    setLastExport(null);
    try {
      const res = await apiFetch('/api/system/drivers/backup/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json();
      if (data.success && typeof data.path === 'string') {
        setLastExport(data.path);
        showToast(`${t('advDrvBackupCreated')} ${data.fileCount} .inf`, true);
      } else {
        showToast(responseText(data, t, t('advDrvBackupErrExport')));
      }
      await load();
    } catch {
      showToast(t('advDrvBackupErrExport'));
    } finally {
      setExporting(false);
    }
  };

  // The batch asks before each package: the stop lands within one package.
  const stopCurrentRestore = async () => {
    setStopping(true);
    try {
      await apiFetch('/api/system/drivers/backup/restore/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
    } catch {
      showToast(t('advDrvBackupErrRestore'));
    } finally {
      setStopping(false);
    }
  };

  const removeBackup = async (folder: string) => {
    setDeleting(folder);
    setConfirmDeletePath(null);
    try {
      const res = await apiFetch('/api/system/drivers/backup/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder })
      });
      const data = await res.json();
      if (data.success) {
        showToast(t('advDrvBackupDeleted'), true);
        // The folder is gone: its marks would point at nothing.
        setPickedFor(folder, () => []);
      } else {
        showToast(responseText(data, t, t('advDrvBackupErrDelete')));
      }
      await load();
    } catch {
      showToast(t('advDrvBackupErrDelete'));
    } finally {
      setDeleting(null);
    }
  };

  // The panel lists the first 50 failures; the file keeps every one of them.
  const exportFailures = () => {
    if (!lastRestore || lastRestore.failures.length === 0) return;
    const lines = [
      t('advDrvFailuresTitle'),
      hostText({ key: 'advDrvRestoreCounts', params: { added: lastRestore.added, failed: lastRestore.failed } }, t),
      `${t('advDrvFailuresDate')} ${new Date().toLocaleString(language)}`,
      ''
    ];
    lastRestore.failures.forEach((item, index) => {
      lines.push(`${index + 1}. ${item.name || '—'}`);
      if (item.reason) {
        lines.push(...item.reason.split(/\r?\n/).filter(Boolean).map((line) => `    ${line}`));
      }
      lines.push('');
    });
    const blob = new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    // Local time, like the date inside the file.
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
    a.download = `Nexus_Drivers_Fallidos_${stamp}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(t('advDrvFailuresExported'), true);
  };

  // One backup can hold 144 packages: the picker lets a person reinstall a
  // few of them instead of the whole batch.
  const setPickedFor = (folder: string, updater: (current: string[]) => string[]) => {
    setConfirmPicked(false);
    setPickedMarks((current) => {
      const names = updater(current[folder] ?? []);
      const next = { ...current };
      if (names.length > 0) next[folder] = names;
      else delete next[folder];
      return next;
    });
  };

  useEffect(() => {
    savePickedMarks(pickedMarks);
  }, [pickedMarks]);

  const openPicker = async (folder: string) => {
    setConfirmPicked(false);
    setPickFilter('');
    if (pickerFolder === folder) {
      setPickerFolder(null);
      return;
    }
    setPickerFolder(folder);
    setPickerFiles([]);
    setPickerLoading(true);
    try {
      const res = await apiFetch(`/api/system/drivers/backup/files?folder=${encodeURIComponent(folder)}`);
      const data = await res.json();
      if (!data.success) {
        showToast(responseText(data, t, t('advDrvBackupErrList')));
        setPickerFolder(null);
        return;
      }
      const files: Array<{ name: string; relative: string }> = Array.isArray(data.files) ? data.files : [];
      setPickerFiles(files);
      // A package that left the backup cannot be restored: drop its mark.
      const names = new Set(files.map((file) => file.relative));
      setPickedFor(folder, (current) => current.filter((item) => names.has(item)));
    } catch {
      showToast(t('advDrvBackupErrList'));
      setPickerFolder(null);
    } finally {
      setPickerLoading(false);
    }
  };

  // 144 names do not fit on a screen: the filter keeps only the ones typed.
  const pickTerm = pickFilter.trim().toLowerCase();
  const visibleFiles = pickerFiles.filter((file) => file.relative.toLowerCase().includes(pickTerm));

  const togglePicked = (relative: string) => {
    if (!pickerFolder) return;
    setPickedFor(pickerFolder, (current) =>
      current.includes(relative) ? current.filter((item) => item !== relative) : [...current, relative]
    );
  };

  const restore = async (folder: string, files?: string[]) => {
    setRestoring(folder);
    setConfirmPath(null);
    setLastRestore(null);
    setProgress(null);
    try {
      const res = await apiFetch('/api/system/drivers/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(files && files.length > 0 ? { folder, files } : { folder })
      });
      const data = await res.json();
      const added = Number(data.added ?? 0);
      const failed = Number(data.failed ?? 0);
      const canceled = data.canceled === true;
      const stopped = data.stopped === true;
      const total = added + failed;
      const failures = Array.isArray(data.failures)
        ? data.failures
            .filter((item: { name?: unknown; reason?: unknown }) => item && typeof item.name === 'string')
            .map((item: { name: string; reason?: unknown }) => ({
              name: item.name,
              reason: typeof item.reason === 'string' ? item.reason : ''
            }))
        : [];
      // The counts stay on screen, not only in the toast: a stopped restore is
      // the case where knowing what happened matters most.
      setLastRestore({ added, failed, canceled, stopped, failures });
      if (stopped) {
        showToast(`${t('advDrvRestoreStopped')} ${hostText({ key: 'advDrvRestoreCounts', params: { added, failed } }, t)}`, false);
      } else if (canceled) {
        showToast(`${t('advDrvRestoreCanceled')} ${hostText({ key: 'advDrvRestoreCounts', params: { added, failed } }, t)}`, false);
      } else if (data.success) {
        showToast(`${t('advDrvBackupResult')} ${added} / ${total}`, true);
      } else if (total > 0) {
        showToast(
          `${t('advDrvBackupResult')} ${added} / ${total} — ${responseText(data, t, t('advDrvBackupErrRestore'))}`
        );
      } else {
        showToast(responseText(data, t, t('advDrvBackupErrRestore')));
      }
    } catch {
      showToast(t('advDrvBackupErrRestore'));
    } finally {
      setRestoring(null);
      setConfirmPicked(false);
      setPickerFolder(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="border-2 border-cyan-400 bg-[var(--panel-bar)] p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-yellow-300 flex items-center gap-2">
              <Archive className="w-4 h-4" />
              <span>{t('advDrvBackupTitle')}</span>
            </h3>
            <p className="text-[11px] text-slate-300 mt-1">{t('advDrvBackupSubtitle')}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="px-2 py-1 text-[11px] font-bold bg-cyan-400 text-black hover:bg-cyan-300 disabled:opacity-60 cursor-pointer flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('advDrvBackupRefresh')}</span>
            </button>
            <button
              type="button"
              onClick={() => void createBackup()}
              disabled={exporting}
              className="px-2 py-1 text-[11px] font-bold bg-emerald-400 text-black hover:bg-emerald-300 disabled:opacity-60 cursor-pointer flex items-center gap-1"
            >
              <HardDriveDownload className={`w-3.5 h-3.5 ${exporting ? 'animate-pulse' : ''}`} />
              <span>{exporting ? t('advDrvBackupCreating') : t('advDrvBackupCreate')}</span>
            </button>
          </div>
        </div>

        <p className="text-[10px] text-amber-300">{t('advDrvBackupAdminHint')}</p>
        <p className="text-[10px] text-slate-400 break-all">
          {t('advDrvBackupPath')}: {dir || t('advDrvBackupUnavailable')}
        </p>
        {lastExport && (
          <p className="text-[10px] text-emerald-300 break-all">
            {t('advDrvBackupPath')}: {lastExport}
          </p>
        )}
        <p className="text-[10px] text-slate-400 border-t border-cyan-700/50 pt-1">{t('advDrvBackupRestoreNote')}</p>
      </div>

      <div className="border-2 border-cyan-400 bg-[var(--panel-bar)] p-2">
        {backups.length === 0 ? (
          <p className="text-[11px] text-slate-300 p-2">{loading ? t('advDrvBackupLoading') : t('advDrvBackupEmpty')}</p>
        ) : (
          <table className="w-full text-[11px] font-mono">
            <thead>
              <tr className="bg-[var(--table-head)] text-black">
                <th className="text-left px-2 py-1">{t('advDrvBackupName')}</th>
                <th className="text-left px-2 py-1">{t('advDrvBackupDate')}</th>
                <th className="text-right px-2 py-1">{t('advDrvBackupCount')}</th>
                <th className="text-right px-2 py-1">{t('advDrvBackupSize')}</th>
                <th className="text-right px-2 py-1">{t('advDrvBackupAction')}</th>
              </tr>
            </thead>
            <tbody>
              {backups.map((backup) => (
                <tr key={backup.path} className="border-b border-cyan-900/60">
                  <td className="px-2 py-1 text-slate-200 break-all">{backup.name}</td>
                  <td className="px-2 py-1 text-slate-400">{formatDate(backup.createdAt, language)}</td>
                  <td className="px-2 py-1 text-right text-cyan-300">{backup.fileCount}</td>
                  <td className="px-2 py-1 text-right text-slate-300">{formatBytes(backup.sizeBytes)}</td>
                  <td className="px-2 py-1 text-right">
                    {confirmDeletePath === backup.path ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void removeBackup(backup.path)}
                          className="px-1.5 py-0.5 bg-rose-600 text-white font-bold cursor-pointer"
                        >
                          {t('advDrvBackupRestoreConfirm')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePath(null)}
                          className="px-1.5 py-0.5 bg-slate-600 text-white cursor-pointer"
                        >
                          {t('advDrvBackupRestoreCancel')}
                        </button>
                      </span>
                    ) : confirmPath === backup.path ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void restore(backup.path)}
                          className="px-1.5 py-0.5 bg-rose-500 text-white font-bold cursor-pointer"
                        >
                          {t('advDrvBackupRestoreConfirm')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPath(null)}
                          className="px-1.5 py-0.5 bg-slate-600 text-white cursor-pointer"
                        >
                          {t('advDrvBackupRestoreCancel')}
                        </button>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openPicker(backup.path)}
                          disabled={restoring !== null || deleting !== null || progress !== null}
                          className="px-1.5 py-0.5 bg-amber-300 text-black font-bold disabled:opacity-60 cursor-pointer"
                        >
                          {t('advDrvPick')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeletePath(null);
                            setConfirmPath(backup.path);
                          }}
                          disabled={restoring !== null || deleting !== null || progress !== null}
                          className="px-1.5 py-0.5 bg-cyan-400 text-black font-bold disabled:opacity-60 cursor-pointer inline-flex items-center gap-1"
                        >
                          <RotateCcw className={`w-3 h-3 ${restoring === backup.path ? 'animate-spin' : ''}`} />
                          <span>{restoring === backup.path ? t('advDrvBackupRestoring') : t('advDrvBackupRestore')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmPath(null);
                            setConfirmDeletePath(backup.path);
                          }}
                          disabled={restoring !== null || deleting !== null || progress !== null}
                          className="px-1.5 py-0.5 bg-rose-500 text-white font-bold disabled:opacity-60 cursor-pointer"
                        >
                          {deleting === backup.path ? t('advDrvBackupDeleting') : t('advDrvBackupDelete')}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {pickerFolder && (
          <div className="border-t border-cyan-700/60 mt-2 pt-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-amber-200 font-bold">{t('advDrvPickTitle')}</span>
              <span className="text-slate-400 break-all">{pickerFolder.split(/[\\/]/).pop()}</span>
              <span className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!pickerFolder) return;
                    setPickedFor(pickerFolder, (current) => [
                      ...current,
                      ...visibleFiles.map((file) => file.relative).filter((item) => !current.includes(item))
                    ]);
                  }}
                  disabled={pickerLoading || pickerFiles.length === 0}
                  className="px-1.5 py-0.5 bg-slate-600 text-white disabled:opacity-60 cursor-pointer"
                >
                  {t('advDrvPickAll')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (pickerFolder) setPickedFor(pickerFolder, () => []);
                  }}
                  disabled={pickerLoading || picked.length === 0}
                  className="px-1.5 py-0.5 bg-slate-600 text-white disabled:opacity-60 cursor-pointer"
                >
                  {t('advDrvPickNone')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPickerFolder(null);
                    setConfirmPicked(false);
                    setPickFilter('');
                  }}
                  className="px-1.5 py-0.5 bg-slate-700 text-white cursor-pointer"
                >
                  {t('advDrvPickClose')}
                </button>
              </span>
            </div>

            {pickerLoading ? (
              <p className="text-[11px] text-slate-300">{t('advDrvPickLoading')}</p>
            ) : pickerFiles.length === 0 ? (
              <p className="text-[11px] text-slate-300">{t('advDrvPickEmpty')}</p>
            ) : (
              <>
                <input
                  type="search"
                  value={pickFilter}
                  onChange={(event) => setPickFilter(event.target.value)}
                  placeholder={t('advDrvPickFilter')}
                  aria-label={t('advDrvPickFilter')}
                  className="w-full px-2 py-1 text-[11px] font-mono bg-black/40 border border-cyan-700/60 text-slate-100 placeholder:text-slate-500"
                />
                {visibleFiles.length === 0 && (
                  <p className="text-[11px] text-slate-300">{t('advDrvPickNoMatch')}</p>
                )}
                <ul className="max-h-52 overflow-y-auto space-y-0.5 text-[11px] font-mono">
                  {visibleFiles.map((file) => (
                    <li key={file.relative}>
                      <label className="flex items-center gap-2 cursor-pointer text-slate-200 break-all">
                        <input
                          type="checkbox"
                          checked={picked.includes(file.relative)}
                          onChange={() => togglePicked(file.relative)}
                        />
                        <span>{file.relative}</span>
                      </label>
                    </li>
                  ))}
                </ul>
                {confirmPicked ? (
                  <span className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void restore(pickerFolder, picked)}
                      disabled={restoring !== null || picked.length === 0}
                      className="px-2 py-0.5 text-[10px] font-bold bg-rose-500 text-white disabled:opacity-60 cursor-pointer"
                    >
                      {t('advDrvBackupRestoreConfirm')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPicked(false)}
                      className="px-2 py-0.5 text-[10px] bg-slate-600 text-white cursor-pointer"
                    >
                      {t('advDrvBackupRestoreCancel')}
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmPicked(true)}
                    disabled={restoring !== null || picked.length === 0 || progress !== null}
                    className="px-2 py-0.5 text-[10px] font-bold bg-cyan-400 text-black disabled:opacity-60 cursor-pointer"
                  >
                    {hostText({ key: 'advDrvPickRestore', params: { count: picked.length } }, t)}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {(restoring || progress) && (
        <div className="border border-cyan-500/60 bg-[var(--panel-softest)] p-2 text-[11px] text-cyan-200 flex items-center justify-between gap-2 flex-wrap">
          <span>
          {hostText(
            {
              key: 'advDrvRestoreProgress',
              params: {
                done: progress?.done ?? 0,
                total: progress?.total ?? 0,
                left: Math.max((progress?.total ?? 0) - (progress?.done ?? 0), 0)
              }
            },
            t
          )}
          </span>
          <button
            type="button"
            onClick={() => void stopCurrentRestore()}
            disabled={stopping}
            className="px-2 py-1 text-[10px] font-extrabold bg-rose-500 text-white hover:bg-rose-400 disabled:opacity-60 cursor-pointer shrink-0"
          >
            {t('advDrvRestoreStop')}
          </button>
        </div>
      )}

      {lastRestore && (
        <div className="border border-cyan-500/60 bg-[var(--panel-softest)] p-2 space-y-1 text-[11px]">
          <p className="text-cyan-200">
            {hostText({ key: 'advDrvRestoreCounts', params: { added: lastRestore.added, failed: lastRestore.failed } }, t)}
          </p>
          {lastRestore.stopped && <p className="text-amber-200">{t('advDrvRestoreStopped')}</p>}
          {lastRestore.canceled && <p className="text-amber-200">{t('advDrvRestoreCanceled')}</p>}
          {lastRestore.failures.length > 0 && (
            <div className="pt-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-amber-300 font-bold">{t('advDrvRestoreFailures')}</p>
                <button
                  type="button"
                  onClick={exportFailures}
                  className="px-2 py-0.5 text-[10px] font-extrabold bg-amber-400 text-black hover:bg-amber-300 cursor-pointer shrink-0"
                >
                  {t('advDrvFailuresExport')}
                </button>
              </div>
              {lastRestore.failures.length > 50 && (
                <p className="text-slate-400">
                  {hostText({ key: 'advDrvFailuresShown', params: { shown: 50, failed: lastRestore.failures.length } }, t)}
                </p>
              )}
              <ul className="max-h-48 overflow-y-auto space-y-1">
                {lastRestore.failures.slice(0, 50).map((item, index) => (
                  <li key={`${item.name}-${index}`} className="border border-amber-500/40 bg-black/20 p-1.5">
                    <span className="text-amber-200 font-bold break-all">{item.name || '—'}</span>
                    {item.reason && <span className="block text-slate-300 break-words">{item.reason}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="border-2 border-cyan-400 bg-[var(--panel-bar)] p-2 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-yellow-300">{t('advDrvLbTitle')}</h3>
            <p className="text-[10px] text-slate-400 mt-1">{t('advDrvLbSubtitle')}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadLeftovers()}
            disabled={loadingLeftovers}
            className="px-2 py-1 text-[11px] font-bold bg-cyan-400 text-black hover:bg-cyan-300 disabled:opacity-60 cursor-pointer shrink-0"
          >
            {t('advDrvBackupRefresh')}
          </button>
        </div>

        {leftovers.length === 0 ? (
          <p className="text-[11px] text-slate-300 p-1">
            {loadingLeftovers ? t('advDrvLbLoading') : t('advDrvLbEmpty')}
          </p>
        ) : (
          <div className="space-y-2">
            {leftovers.map((backup) => {
              const known = backup.items.some((item) => item.original);
              return (
                <div key={backup.path} className="border border-cyan-700/60 bg-black/30 p-2 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-slate-200 break-all">{backup.name}</span>
                    <span className="text-slate-400">{formatDate(backup.createdAt, language)}</span>
                    <span className="text-cyan-300">
                      {t('advDrvLbItems')}: {backup.items.length}
                    </span>
                    <span className="text-slate-300">{formatBytes(backup.sizeBytes)}</span>
                    {confirmDeleteLeftovers === backup.path ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void removeLeftoverBackup(backup.path)}
                          className="px-1.5 py-0.5 bg-rose-600 text-white font-bold cursor-pointer"
                        >
                          {t('advDrvBackupRestoreConfirm')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteLeftovers(null)}
                          className="px-1.5 py-0.5 bg-slate-600 text-white cursor-pointer"
                        >
                          {t('advDrvBackupRestoreCancel')}
                        </button>
                      </span>
                    ) : confirmLeftovers === backup.path ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void restoreLeftovers(backup)}
                          className="px-1.5 py-0.5 bg-rose-500 text-white font-bold cursor-pointer"
                        >
                          {t('advDrvBackupRestoreConfirm')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmLeftovers(null)}
                          className="px-1.5 py-0.5 bg-slate-600 text-white cursor-pointer"
                        >
                          {t('advDrvBackupRestoreCancel')}
                        </button>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteLeftovers(null);
                            setConfirmLeftovers(backup.path);
                          }}
                          disabled={!known || restoringLeftovers !== null || deletingLeftovers !== null}
                          title={known ? undefined : t('advDrvLbUnknownOrigin')}
                          className="px-1.5 py-0.5 bg-cyan-400 text-black font-bold disabled:opacity-60 cursor-pointer"
                        >
                          {restoringLeftovers === backup.path ? t('advDrvLbLoading') : t('advDrvLbRestore')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmLeftovers(null);
                            setConfirmDeleteLeftovers(backup.path);
                          }}
                          disabled={restoringLeftovers !== null || deletingLeftovers !== null}
                          className="px-1.5 py-0.5 bg-rose-500 text-white font-bold disabled:opacity-60 cursor-pointer"
                        >
                          {deletingLeftovers === backup.path ? t('advDrvLbDeleting') : t('advDrvLbDelete')}
                        </button>
                      </span>
                    )}
                  </div>
                  <ul className="text-[10px] text-slate-400 space-y-0.5">
                    {backup.items.map((item) => (
                      <li key={item.name} className="truncate" title={item.original || item.name}>
                        {item.original || `${item.name} — ${t('advDrvLbUnknownOrigin')}`}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

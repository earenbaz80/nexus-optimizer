import React, { useCallback, useEffect, useState } from 'react';
import { Archive, HardDriveDownload, RefreshCw, RotateCcw } from 'lucide-react';
import { useSystem } from '../../context/SystemContext';
import { apiFetch } from '../../utils/realSystemEngine';
import { responseText } from '../../shared/hostMessages';

interface DriverBackup {
  path: string;
  name: string;
  fileCount: number;
  sizeBytes: number;
  createdAt: string | null;
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
}

export const DriverBackupPanel: React.FC = () => {
  const { showToast, t } = useSystem();
  const [backups, setBackups] = useState<DriverBackup[]>([]);
  const [dir, setDir] = useState('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [confirmPath, setConfirmPath] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<string | null>(null);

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

  useEffect(() => {
    void load();
  }, [load]);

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

  const restore = async (folder: string) => {
    setRestoring(folder);
    setConfirmPath(null);
    try {
      const res = await apiFetch('/api/system/drivers/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder })
      });
      const data = await res.json();
      if (data.success) {
        showToast(`${t('advDrvBackupResult')} ${data.added} / ${data.added + data.failed}`, true);
      } else {
        const detail =
          typeof data.error === 'string' && data.error
            ? data.error
            : t('advDrvBackupErrRestore');
        showToast(`${t('advDrvBackupResult')} ${data.added ?? 0} / ${(data.added ?? 0) + (data.failed ?? 0)} — ${detail}`);
      }
    } catch {
      showToast(t('advDrvBackupErrRestore'));
    } finally {
      setRestoring(null);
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
                  <td className="px-2 py-1 text-slate-400">{formatDate(backup.createdAt)}</td>
                  <td className="px-2 py-1 text-right text-cyan-300">{backup.fileCount}</td>
                  <td className="px-2 py-1 text-right text-slate-300">{formatSize(backup.sizeBytes)}</td>
                  <td className="px-2 py-1 text-right">
                    {confirmPath === backup.path ? (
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
                      <button
                        type="button"
                        onClick={() => setConfirmPath(backup.path)}
                        disabled={restoring !== null}
                        className="px-1.5 py-0.5 bg-cyan-400 text-black font-bold disabled:opacity-60 cursor-pointer inline-flex items-center gap-1"
                      >
                        <RotateCcw className={`w-3 h-3 ${restoring === backup.path ? 'animate-spin' : ''}`} />
                        <span>{restoring === backup.path ? t('advDrvBackupRestoring') : t('advDrvBackupRestore')}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

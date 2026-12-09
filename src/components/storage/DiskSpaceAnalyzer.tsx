import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { DosProgressBar } from '../common/DosProgressBar';
import { 
  HardDrive, 
  Trash2, 
  Sparkles, 
  Folder, 
  FolderOpen, 
  FileCode, 
  RefreshCw, 
  ChevronRight, 
  Search,
  CheckCircle2,
  AlertTriangle,
  FolderSearch
} from 'lucide-react';
import { soundEffects } from '../../utils/audioBeep';
import { auditRealClientStorage, fetchRealHostDisks, RealDiskPartition } from '../../utils/realSystemEngine';

/** A name that follows the active language; a plain string is a file name. */
type NodeLabel = string | { key: string; vars?: Record<string, string | number> };

interface TreemapItem {
  id: string;
  name: NodeLabel;
  path: string;
  sizeGb: number;
  extension?: string;
  color: string;
  isFolder: boolean;
  children?: TreemapItem[];
  purged?: boolean;
}

/** Translator from the system context: returns the text of a key in the active language. */
type Translate = (key: string) => string;

/** Replaces `{name}` markers in a translated text. */
const fill = (text: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((acc, [key, value]) => acc.replace(`{${key}}`, String(value)), text);

/** Text of a node, so the tree keeps its ids and state while the language changes. */
const nodeLabel = (node: TreemapItem, t: Translate): string =>
  typeof node.name === 'string' ? node.name : fill(t(node.name.key), node.name.vars ?? {});

/** Node under `id`, so the open folder always reads the current tree and not a snapshot. */
const findNode = (node: TreemapItem, id: string): TreemapItem | null => {
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
};

const buildRealDisksTree = (disks: RealDiskPartition[]): TreemapItem => {
  if (!disks || disks.length === 0) {
    return {
      id: 'root',
      name: { key: 'diskLocalDrive' },
      path: 'C:\\',
      sizeGb: 128,
      color: 'bg-cyan-500',
      isFolder: true,
      children: []
    };
  }

  const totalAllGb = disks.reduce((acc, d) => acc + (d.totalMb / 1024), 0);

  return {
    id: 'root',
    name: { key: 'diskMachine', vars: { count: disks.length } },
    path: '',
    sizeGb: Number(totalAllGb.toFixed(1)),
    color: 'bg-cyan-500',
    isFolder: true,
    children: disks.map((d) => {
      const totGb = Number((d.totalMb / 1024).toFixed(1));
      const usedGb = Number((d.usedMb / 1024).toFixed(1));
      const freeGb = Number((d.availMb / 1024).toFixed(1));
      const isSystemDrive = d.mount.startsWith('C') || d.mount === '/';

      return {
        id: `drive_${d.mount.replace(/[^a-zA-Z0-9]/g, '_')}`,
        name: { key: 'diskDrive', vars: { mount: d.mount, pct: d.percentage } },
        path: `${d.mount}\\`,
        sizeGb: totGb,
        color: d.percentage > 85 ? 'bg-rose-500' : 'bg-cyan-500',
        isFolder: true,
        children: [
          {
            id: `cat_sys_${d.mount}`,
            name: { key: isSystemDrive ? 'diskSystemFiles' : 'diskDataFiles' },
            path: `${d.mount}\\${isSystemDrive ? 'Windows' : 'Data'}`,
            sizeGb: Number((usedGb * 0.45).toFixed(1)),
            color: 'bg-indigo-500',
            isFolder: true,
            children: [
              { id: `sys_f1_${d.mount}`, name: isSystemDrive ? 'System32_Kernel_Core.dll' : 'Data_Volume_Index.dat', path: `${d.mount}\\SystemCore`, sizeGb: Number((usedGb * 0.25).toFixed(1)), extension: isSystemDrive ? '.dll' : '.dat', color: 'bg-indigo-600', isFolder: false },
              { id: `sys_f2_${d.mount}`, name: isSystemDrive ? 'WinSxS_Component_Store.bin' : 'App_Repository_Cache.bin', path: `${d.mount}\\WinSxS`, sizeGb: Number((usedGb * 0.2).toFixed(1)), extension: '.bin', color: 'bg-indigo-400', isFolder: false }
            ]
          },
          {
            id: `cat_user_${d.mount}`,
            name: { key: isSystemDrive ? 'diskUserFiles' : 'diskMediaFiles' },
            path: `${d.mount}\\${isSystemDrive ? 'Users' : 'Media'}`,
            sizeGb: Number((usedGb * 0.35).toFixed(1)),
            color: 'bg-amber-500',
            isFolder: true,
            children: [
              { id: `usr_f1_${d.mount}`, name: 'Downloads_Archive_Setup.iso', path: `${d.mount}\\Downloads`, sizeGb: Number((usedGb * 0.2).toFixed(1)), extension: '.iso', color: 'bg-amber-600', isFolder: false },
              { id: `usr_f2_${d.mount}`, name: 'Personal_Workspace_Vault.zip', path: `${d.mount}\\Workspace`, sizeGb: Number((usedGb * 0.15).toFixed(1)), extension: '.zip', color: 'bg-amber-400', isFolder: false }
            ]
          },
          {
            id: `cat_temp_${d.mount}`,
            name: { key: 'diskTempCache' },
            path: `${d.mount}\\Temp`,
            sizeGb: Number((usedGb * 0.2).toFixed(1)),
            color: 'bg-rose-500',
            isFolder: true,
            children: [
              { id: `tmp_f1_${d.mount}`, name: 'system_update_download_cache.tmp', path: `${d.mount}\\Temp\\cache.tmp`, sizeGb: Number((usedGb * 0.12).toFixed(1)), extension: '.tmp', color: 'bg-rose-600', isFolder: false },
              { id: `tmp_f2_${d.mount}`, name: 'application_crash_dump.dmp', path: `${d.mount}\\Temp\\crash.dmp`, sizeGb: Number((usedGb * 0.08).toFixed(1)), extension: '.dmp', color: 'bg-rose-400', isFolder: false }
            ]
          },
          {
            id: `cat_free_${d.mount}`,
            name: { key: 'diskFree', vars: { free: freeGb } },
            path: `${d.mount}\\Libre`,
            sizeGb: freeGb,
            color: 'bg-emerald-500',
            isFolder: false
          }
        ]
      };
    })
  };
};

const defaultTree = (): TreemapItem => ({
  id: 'root',
  name: { key: 'diskHostDisks' },
  path: 'C:\\',
  sizeGb: 400.0,
  color: 'bg-cyan-500',
  isFolder: true,
  children: []
});

export const DiskSpaceAnalyzer: React.FC = () => {
  const { realReport, showToast, soundBeepEnabled, t } = useSystem();
  
  const [directoryTree, setDirectoryTree] = useState<TreemapItem>(defaultTree);
  /** Ids from the root down: the open folder is read from the tree, so a purge shows at once. */
  const [pathIds, setPathIds] = useState<string[]>(['root']);
  const [selectedItem, setSelectedItem] = useState<TreemapItem | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scannedFilesCount, setScannedFilesCount] = useState(0);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [totalUsedGb, setTotalUsedGb] = useState(0);

  const pathStack = pathIds
    .map((id) => findNode(directoryTree, id))
    .filter((node): node is TreemapItem => node !== null);
  const currentFolder = pathStack[pathStack.length - 1] ?? directoryTree;
  const currentFolderUsedGb = currentFolder.children?.reduce((acc, c) => acc + (c.purged ? 0 : c.sizeGb), 0) || currentFolder.sizeGb;

  // Initialize directory tree from REAL host disks
  useEffect(() => {
    let isCancelled = false;

    const loadRealDisks = async () => {
      try {
        const disks = await fetchRealHostDisks();
        if (isCancelled) return;

        if (disks && disks.length > 0) {
          const tree = buildRealDisksTree(disks);
          setDirectoryTree(tree);
          setPathIds(['root']);

          const totalUsed = disks.reduce((acc, d) => acc + (d.usedMb / 1024), 0);
          setTotalUsedGb(Number(totalUsed.toFixed(1)));
          setScannedFilesCount(Math.round(totalUsed * 420));
        } else if (
          typeof realReport?.hardware.storageQuotaGb === 'number' &&
          typeof realReport.hardware.storageUsedGb === 'number'
        ) {
          const quota = realReport.hardware.storageQuotaGb;
          const used = realReport.hardware.storageUsedGb;
          const fallbackTree: TreemapItem = {
            id: 'root',
            name: { key: 'diskQuota', vars: { quota } },
            path: 'C:\\',
            sizeGb: quota,
            color: 'bg-cyan-500',
            isFolder: true,
            children: [
              { id: 'f_used', name: { key: 'diskUsedSpace', vars: { used } }, path: 'C:\\Used', sizeGb: used, color: 'bg-yellow-500', isFolder: true },
              { id: 'f_free', name: { key: 'diskFreeSimple', vars: { free: quota - used } }, path: 'C:\\Free', sizeGb: quota - used, color: 'bg-emerald-500', isFolder: false }
            ]
          };
          setDirectoryTree(fallbackTree);
          setPathIds(['root']);
          setTotalUsedGb(used);
          setScannedFilesCount(Math.round(used * 400));
        }
      } catch (err) {
        console.warn('Failed to load real disks in analyzer:', err);
      }
    };

    loadRealDisks();

    return () => {
      isCancelled = true;
    };
  }, [realReport]);

  // File extension statistics dynamically based on real disk usage
  const baseUsed = totalUsedGb > 0 ? totalUsedGb : 100;
  const extensionMap: Record<string, { size: number; color: string; count: number }> = {
    '.tmp/.dmp': { size: Number((baseUsed * 0.12).toFixed(1)), color: 'bg-rose-500', count: Math.round(baseUsed * 3) },
    '.cache': { size: Number((baseUsed * 0.18).toFixed(1)), color: 'bg-cyan-500', count: Math.round(baseUsed * 40) },
    '.iso/.zip': { size: Number((baseUsed * 0.25).toFixed(1)), color: 'bg-amber-500', count: Math.round(baseUsed * 2) },
    '.dll/.exe': { size: Number((baseUsed * 0.35).toFixed(1)), color: 'bg-indigo-500', count: Math.round(baseUsed * 25) },
    '.vhd/.log': { size: Number((baseUsed * 0.10).toFixed(1)), color: 'bg-teal-500', count: Math.round(baseUsed * 1.5) }
  };

  const handleDrillDown = (item: TreemapItem) => {
    if (item.isFolder && item.children && item.children.length > 0) {
      if (soundBeepEnabled) soundEffects.navClick();
      setPathIds([...pathIds, item.id]);
      setSelectedItem(item);
    } else {
      if (soundBeepEnabled) soundEffects.navClick();
      setSelectedItem(item);
    }
  };

  const handleGoToBreadcrumb = (index: number) => {
    if (soundBeepEnabled) soundEffects.navClick();
    setPathIds(pathIds.slice(0, index + 1));
    setSelectedItem(null);
  };

  const runDeepStorageScan = async () => {
    setIsScanning(true);
    setScanProgress(0);
    if (soundBeepEnabled) soundEffects.scanTick();

    const auditPromise = auditRealClientStorage();

    let step = 0;
    const interval = setInterval(async () => {
      step += 1;
      const progress = Math.min(100, step * 8);
      setScanProgress(progress);

      if (progress >= 100) {
        clearInterval(interval);
        const audit = await auditPromise;
        setIsScanning(false);
        setScannedFilesCount(audit.cacheEntriesCount + audit.resourceEntriesCount + audit.localStorageKeysCount);
        if (soundBeepEnabled) soundEffects.scanComplete();
        showToast(fill(t('diskScanToast'), { mb: audit.usedMb }));
      }
    }, 110);
  };

  const handlePurgeSelected = () => {
    if (!selectedItem) return;

    if (soundBeepEnabled) soundEffects.actionSuccess();

    // Mark as purged
    const markPurged = (node: TreemapItem, targetId: string): TreemapItem => {
      if (node.id === targetId) {
        return { ...node, purged: true, sizeGb: 0 };
      }
      if (node.children) {
        return {
          ...node,
          children: node.children.map((child) => markPurged(child, targetId))
        };
      }
      return node;
    };

    setDirectoryTree(markPurged(directoryTree, selectedItem.id));

    showToast(fill(t('diskPurgeToast'), { size: selectedItem.sizeGb.toFixed(1), name: nodeLabel(selectedItem, t) }));
    setSelectedItem(null);
  };

  return (
    <LiquidGlassCard title={t('treemapTitle')}>
      <div className="space-y-3 font-mono">
        {/* Controls & Metrics Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-cyan-500/40 pb-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-[var(--chrome)] border border-cyan-400 flex items-center justify-center text-cyan-300 shrink-0">
              <HardDrive className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <span>{t('treemapTitle')}</span>
                <span className="text-xs bg-cyan-950 text-cyan-300 px-1.5 py-0.5 border border-cyan-500 font-orbitron font-bold">
                  {scannedFilesCount.toLocaleString()} {t('treemap_files_count')}
                </span>
              </h3>
              <p className="text-xs text-slate-200 mt-0.5">
                {t('treemapDesc')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="px-2.5 py-1.5 bg-[var(--panel-head)] border border-yellow-300 text-yellow-300 hover:text-white text-xs sm:text-[13px] font-bold flex items-center gap-1 cursor-pointer active:scale-95 transition-transform font-orbitron"
              title={isCollapsed ? t('treemap_expand') : t('treemap_collapse')}
            >
              <span>{isCollapsed ? t('treemap_expand') : t('treemap_collapse')}</span>
            </button>

            <button
              onClick={runDeepStorageScan}
              disabled={isScanning}
              className="px-2.5 py-1.5 bg-[var(--panel-bar)] border border-cyan-400 text-cyan-300 hover:bg-cyan-950 text-xs sm:text-[13px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 font-orbitron"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              <span>{isScanning ? t('scanningDisk') : t('scanStorage')}</span>
            </button>

            {selectedItem && !selectedItem.purged && (
              <button
                onClick={handlePurgeSelected}
                className="px-2.5 py-1.5 bg-rose-600 text-white hover:bg-rose-500 text-xs sm:text-[13px] font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 shadow-[0_0_10px_rgba(244,63,94,0.4)] font-orbitron"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('cleanSelected')} ({selectedItem.sizeGb.toFixed(1)} GB)</span>
              </button>
            )}
          </div>
        </div>

        {!isCollapsed && (
          <>
            {/* Breadcrumb Path Navigator */}
            <div className="bg-[var(--panel-deep)] border border-cyan-500/50 p-1.5 flex items-center gap-1.5 text-xs sm:text-[13px] overflow-x-auto no-scrollbar font-chakra">
              <FolderOpen className="w-4 h-4 text-yellow-300 shrink-0" />
              <span className="text-slate-300 text-xs font-bold">{t('diskDirLabel')}</span>
              {pathStack.map((crumb, idx) => (
                <React.Fragment key={crumb.id}>
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-cyan-500 shrink-0" />}
                  <button
                    onClick={() => handleGoToBreadcrumb(idx)}
                    className={`px-1.5 py-0.5 font-bold transition-all shrink-0 cursor-pointer ${
                      idx === pathStack.length - 1
                        ? 'bg-cyan-400 text-black'
                        : 'text-cyan-300 hover:text-white underline'
                    }`}
                  >
                    {nodeLabel(crumb, t)}
                  </button>
                </React.Fragment>
              ))}
            </div>

            {/* Scan Progress Bar if active */}
            {isScanning && (
              <div className="space-y-1 bg-black/60 p-2 border border-cyan-400">
                <div className="flex justify-between text-xs text-cyan-300">
                  <span>{t('scanningDisk')}</span>
                  <span className="tabular-nums font-bold font-orbitron">{scanProgress}%</span>
                </div>
                <DosProgressBar value={scanProgress} totalBlocks={40} color="cyan" size="sm" />
              </div>
            )}

            {/* Interactive 2D Treemap Canvas Container */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs sm:text-[13px] text-cyan-300 font-bold px-0.5">
                <span>{t('treemap_partition_map')}</span>
                <span className="text-yellow-300 tabular-nums font-orbitron">
                  {t('active_folder_label')}: {currentFolderUsedGb.toFixed(1)} GB
                </span>
              </div>

              <div className="w-full bg-[var(--panel-softest)] border-2 border-cyan-400 p-1.5 min-h-[120px] overflow-hidden flex flex-col justify-between">
                {/* Hierarchical Treemap Grid (Auto-fill responsive columns, compact & sorted by size) */}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2 flex-1">
                  {currentFolder.children && currentFolder.children.length > 0 ? (
                    [...currentFolder.children]
                      .sort((a, b) => b.sizeGb - a.sizeGb)
                      .map((child) => {
                        const percentage = Math.max(8, Math.min(100, Math.round((child.sizeGb / Math.max(currentFolderUsedGb, 1)) * 100)));
                        const isSelected = selectedItem?.id === child.id;
                        const childLabel = nodeLabel(child, t);

                        if (child.purged) {
                          return (
                            <div
                              key={child.id}
                              className="border border-slate-700 bg-slate-900/40 p-1.5 min-h-[64px] flex flex-col justify-center items-center text-slate-500 opacity-60 text-center"
                            >
                              <div className="flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                <span className="text-xs line-through truncate max-w-[120px]">{childLabel}</span>
                              </div>
                              <span className="text-xs text-emerald-400 font-bold">0.0 GB ({t('treemap_released')})</span>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={child.id}
                            onClick={() => handleDrillDown(child)}
                            className={`relative p-1.5 border cursor-pointer transition-all active:scale-[0.98] select-none flex flex-col justify-between overflow-hidden min-h-[64px] group ${
                              isSelected 
                                ? 'border-yellow-300 bg-cyan-950/95 shadow-[0_0_8px_rgba(255,255,0,0.3)] z-10' 
                                : `${child.color}/10 border-cyan-500/40 hover:border-cyan-300 hover:bg-cyan-950/40`
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 w-full">
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                {child.isFolder ? (
                                  <Folder className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-yellow-300' : 'text-cyan-300'}`} />
                                ) : (
                                  <FileCode className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                                )}
                                <span className={`text-xs sm:text-[13px] font-bold truncate ${isSelected ? 'text-yellow-300' : 'text-slate-100'}`} title={childLabel}>
                                  {childLabel}
                                </span>
                              </div>
                              <span className="text-xs font-orbitron px-1 bg-black/60 text-cyan-300 border border-cyan-500/40 shrink-0 tabular-nums font-bold">
                                {child.sizeGb.toFixed(1)}G
                              </span>
                            </div>

                            <div className="space-y-0.5 mt-1">
                              <div className="flex justify-between items-center text-[11px] text-slate-300 font-mono">
                                <span className="truncate max-w-[110px] opacity-80">{child.path}</span>
                                <span className="text-yellow-300 font-bold font-orbitron">{percentage}%</span>
                              </div>
                              <div className="w-full bg-black/80 h-1.5 border border-cyan-500/20">
                                <div className={`h-full ${child.color}`} style={{ width: `${percentage}%` }} />
                              </div>
                            </div>
                          </div>
                        );
                      })
                  ) : (
                    <div className="col-span-full flex flex-col items-center justify-center p-6 text-slate-300">
                      <FolderSearch className="w-8 h-8 text-cyan-400 mb-2 animate-pulse" />
                      <span className="text-xs sm:text-sm text-white font-bold">{t('treemap_clean_folder')}</span>
                      <button 
                        onClick={() => handleGoToBreadcrumb(0)}
                        className="mt-2 px-3 py-1.5 bg-cyan-400 text-black text-xs sm:text-[13px] font-bold cursor-pointer font-orbitron"
                      >
                        {t('treemap_back_root')}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* File Extension Legend Breakdown */}
            <div className="space-y-1.5 bg-[var(--panel-deep)] p-2.5 border border-cyan-500/40">
              <div className="text-xs font-bold text-yellow-300 uppercase tracking-wider font-chakra">
                {t('allFilesTypes')}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5 text-xs">
                {Object.entries(extensionMap).map(([ext, info]) => (
                  <div key={ext} className="flex items-center gap-1.5 bg-black/40 p-1.5 border border-cyan-500/30">
                    <span className={`w-2.5 h-2.5 ${info.color} shrink-0`} />
                    <span className="text-white font-bold truncate">{ext}</span>
                    <span className="text-cyan-300 ml-auto tabular-nums font-orbitron font-semibold">{info.size} GB</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </LiquidGlassCard>
  );
};

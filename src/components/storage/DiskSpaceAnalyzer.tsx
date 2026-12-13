import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import {
  HardDrive,
  Folder,
  FolderOpen,
  FileCode,
  RefreshCw,
  ChevronRight,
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
  color: string;
  isFolder: boolean;
  children?: TreemapItem[];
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

const gb = (mb: number) => Number((mb / 1024).toFixed(1));

/**
 * Only what the host measured: each partition with its used and free space.
 * There is no folder listing, so the tree stops at the partition instead of
 * inventing files and sizes inside it.
 */
const buildRealDisksTree = (disks: RealDiskPartition[] | null): TreemapItem => {
  if (!disks || disks.length === 0) {
    return {
      id: 'root',
      name: { key: 'diskHostDisks' },
      path: '',
      sizeGb: 0,
      color: 'bg-cyan-500',
      isFolder: true,
      children: []
    };
  }

  const totalAllGb = Number(disks.reduce((acc, d) => acc + d.totalMb / 1024, 0).toFixed(1));

  return {
    id: 'root',
    name: { key: 'diskMachine', vars: { count: disks.length } },
    path: '',
    sizeGb: totalAllGb,
    color: 'bg-cyan-500',
    isFolder: true,
    children: disks.map((d): TreemapItem => {
      const usedGb = gb(d.usedMb);
      const freeGb = gb(d.availMb);
      const driveId = `drive_${d.mount.replace(/[^a-zA-Z0-9]/g, '_')}`;
      const parts: TreemapItem[] = [
        {
          id: `${driveId}_used`,
          name: { key: 'diskUsedSpace', vars: { used: usedGb } },
          path: d.mount,
          sizeGb: usedGb,
          color: 'bg-yellow-500',
          isFolder: false
        },
        {
          id: `${driveId}_free`,
          name: { key: 'diskFreeSimple', vars: { free: freeGb } },
          path: d.mount,
          sizeGb: freeGb,
          color: 'bg-emerald-500',
          isFolder: false
        }
      ];

      return {
        id: driveId,
        name: { key: 'diskDrive', vars: { mount: d.mount, pct: d.percentage } },
        path: d.mount,
        sizeGb: gb(d.totalMb),
        color: d.percentage > 85 ? 'bg-rose-500' : 'bg-cyan-500',
        isFolder: true,
        children: parts
      };
    })
  };
};

export const DiskSpaceAnalyzer: React.FC = () => {
  const { realReport, showToast, soundBeepEnabled, t } = useSystem();

  const [directoryTree, setDirectoryTree] = useState<TreemapItem>(() => buildRealDisksTree(null));
  /** Ids from the root down: the open folder is read from the tree, so a reload shows at once. */
  const [pathIds, setPathIds] = useState<string[]>(['root']);
  const [selectedItem, setSelectedItem] = useState<TreemapItem | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  // Until the host answers, an empty tree means "not read yet", not "no files".
  const [disksRead, setDisksRead] = useState(false);

  const pathStack = pathIds
    .map((id) => findNode(directoryTree, id))
    .filter((node): node is TreemapItem => node !== null);
  const currentFolder = pathStack[pathStack.length - 1] ?? directoryTree;
  const currentFolderUsedGb = currentFolder.children?.reduce((acc, c) => acc + c.sizeGb, 0) || currentFolder.sizeGb;

  // Initialize directory tree from REAL host disks
  useEffect(() => {
    let isCancelled = false;

    const loadRealDisks = async () => {
      try {
        const disks = await fetchRealHostDisks();
        if (isCancelled) return;

        if (disks && disks.length > 0) {
          setDirectoryTree(buildRealDisksTree(disks));
          setPathIds(['root']);
        } else if (
          typeof realReport?.hardware.storageQuotaGb === 'number' &&
          typeof realReport.hardware.storageUsedGb === 'number'
        ) {
          // The browser quota is a real reading; it is used only when the host
          // cannot list partitions.
          const quota = realReport.hardware.storageQuotaGb;
          const used = realReport.hardware.storageUsedGb;
          setDirectoryTree({
            id: 'root',
            name: { key: 'diskQuota', vars: { quota } },
            path: '',
            sizeGb: quota,
            color: 'bg-cyan-500',
            isFolder: true,
            children: [
              {
                id: 'f_used',
                name: { key: 'diskUsedSpace', vars: { used } },
                path: '',
                sizeGb: used,
                color: 'bg-yellow-500',
                isFolder: false
              },
              {
                id: 'f_free',
                name: { key: 'diskFreeSimple', vars: { free: quota - used } },
                path: '',
                sizeGb: quota - used,
                color: 'bg-emerald-500',
                isFolder: false
              }
            ]
          });
          setPathIds(['root']);
        }
      } catch (err) {
        console.warn('Failed to load real disks in analyzer:', err);
      } finally {
        if (!isCancelled) setDisksRead(true);
      }
    };

    loadRealDisks();

    return () => {
      isCancelled = true;
    };
  }, [realReport]);

  const handleDrillDown = (item: TreemapItem) => {
    if (soundBeepEnabled) soundEffects.navClick();
    if (item.isFolder && item.children && item.children.length > 0) {
      setPathIds([...pathIds, item.id]);
    }
    setSelectedItem(item);
  };

  const handleGoToBreadcrumb = (index: number) => {
    if (soundBeepEnabled) soundEffects.navClick();
    setPathIds(pathIds.slice(0, index + 1));
    setSelectedItem(null);
  };

  /** Reads the browser cache and storage; the toast shows the measured amount. */
  const runStorageScan = async () => {
    setIsScanning(true);
    if (soundBeepEnabled) soundEffects.scanTick();

    try {
      const audit = await auditRealClientStorage();
      if (soundBeepEnabled) soundEffects.scanComplete();
      showToast(fill(t('diskScanToast'), { mb: audit.usedMb }));
      // The host disk numbers may have changed while the audit ran.
      const disks = await fetchRealHostDisks();
      if (disks.length > 0) setDirectoryTree(buildRealDisksTree(disks));
    } catch (err) {
      console.warn('Storage audit failed:', err);
    } finally {
      setIsScanning(false);
    }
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
              onClick={runStorageScan}
              disabled={isScanning}
              className="px-2.5 py-1.5 bg-[var(--panel-bar)] border border-cyan-400 text-cyan-300 hover:bg-cyan-950 text-xs sm:text-[13px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 font-orbitron"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              <span>{isScanning ? t('scanningDisk') : t('scanStorage')}</span>
            </button>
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

            {/* Interactive 2D Treemap Canvas Container */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs sm:text-[13px] text-cyan-300 font-bold px-0.5">
                <span>{t('treemap_partition_map')}</span>
                <span className="text-yellow-300 tabular-nums font-orbitron">
                  {/* 0.0 GB before the disks are read is not a size. */}
                  {disksRead
                    ? `${t('active_folder_label')}: ${currentFolderUsedGb.toFixed(1)} GB`
                    : `${t('active_folder_label')}: —`}
                </span>
              </div>

              <div className="w-full bg-[var(--panel-softest)] border-2 border-cyan-400 p-1.5 min-h-[120px] overflow-hidden flex flex-col justify-between">
                {/* Hierarchical Treemap Grid (Auto-fill responsive columns, compact & sorted by size) */}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2 flex-1">
                  {currentFolder.children && currentFolder.children.length > 0 ? (
                    [...currentFolder.children]
                      .sort((a, b) => b.sizeGb - a.sizeGb)
                      .map((child) => {
                        const percentage = Math.max(0, Math.min(100, Math.round((child.sizeGb / Math.max(currentFolderUsedGb, 1)) * 100)));
                        const isSelected = selectedItem?.id === child.id;
                        const childLabel = nodeLabel(child, t);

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
                      <span className="text-xs sm:text-sm text-white font-bold">
                        {disksRead ? t('treemap_clean_folder') : t('treemap_disks_reading')}
                      </span>
                      {disksRead && (
                        <button
                          onClick={() => handleGoToBreadcrumb(0)}
                          className="mt-2 px-3 py-1.5 bg-cyan-400 text-black text-xs sm:text-[13px] font-bold cursor-pointer font-orbitron"
                        >
                          {t('treemap_back_root')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </LiquidGlassCard>
  );
};

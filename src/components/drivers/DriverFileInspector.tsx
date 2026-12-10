import React, { useState } from 'react';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { 
  FileCode, 
  Upload, 
  CheckCircle2, 
  AlertTriangle, 
  Hash, 
  ShieldCheck, 
  FileText, 
  Cpu,
  Search,
  X
} from 'lucide-react';
import { useSystem } from '../../context/SystemContext';

interface DriverAnalysisResult {
  fileName: string;
  fileSizeBytes: number;
  lastModified: string;
  sha256: string;
  fileType: string;
  /** null when the file header did not give a known machine type. */
  architecture: string | null;
  /** The .inf lists a catalog name. It says nothing about whether it is signed. */
  catalogDeclared: boolean;
  infDetails?: {
    driverVer?: string;
    provider?: string;
    deviceClass?: string;
    catalogFile?: string;
  };
}

export const DriverFileInspector: React.FC = () => {
  const { showToast, t } = useSystem();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<DriverAnalysisResult | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const calculateSha256 = async (buffer: ArrayBuffer): Promise<string> => {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  };

  const analyzeFile = async (file: File) => {
    setIsAnalyzing(true);
    showToast(`${t('driverInspectorToastAnalyzing')} ${file.name}...`);

    try {
      const buffer = await file.arrayBuffer();
      const sha256 = await calculateSha256(buffer);
      const ext = file.name.split('.').pop()?.toLowerCase() || '';

      let architecture: string | null = null;
      let catalogDeclared = false;
      let infDetails: DriverAnalysisResult['infDetails'] = undefined;

      // Check for Windows PE header (MZ)
      const uint8 = new Uint8Array(buffer);
      const isPe = uint8.length > 2 && uint8[0] === 0x4D && uint8[1] === 0x5A; // 'MZ'

      if (isPe) {
        // Simple PE architecture header check
        // e_lfanew offset is at 0x3C
        if (uint8.length > 0x3C + 4) {
          const peOffset = uint8[0x3C] | (uint8[0x3C + 1] << 8);
          if (peOffset + 6 < uint8.length && uint8[peOffset] === 0x50 && uint8[peOffset + 1] === 0x45) {
            const machine = uint8[peOffset + 4] | (uint8[peOffset + 5] << 8);
            if (machine === 0x8664) architecture = 'x64 (AMD64 / Intel 64-bit)';
            else if (machine === 0x014c) architecture = 'x86 (Intel 32-bit)';
            else if (machine === 0xaa64) architecture = 'ARM64 (Qualcomm / Windows on ARM)';
          }
        }
        // An MZ header only proves it is a PE file. Authenticode lives in the
        // certificate table of the signature, and a browser cannot check it.
      }

      // If text file like .inf, read contents and parse sections
      if (ext === 'inf') {
        const text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
        const driverVerMatch = text.match(/DriverVer\s*=\s*([^;\r\n]+)/i);
        const providerMatch = text.match(/Provider\s*=\s*([^;\r\n]+)/i);
        const classMatch = text.match(/Class\s*=\s*([^;\r\n]+)/i);
        const catalogMatch = text.match(/CatalogFile\s*=\s*([^;\r\n]+)/i);

        infDetails = {
          driverVer: driverVerMatch ? driverVerMatch[1].trim() : undefined,
          provider: providerMatch ? providerMatch[1].replace(/%|"/g, '').trim() : undefined,
          deviceClass: classMatch ? classMatch[1].trim() : undefined,
          catalogFile: catalogMatch ? catalogMatch[1].trim() : undefined
        };

        // A CatalogFile line names the .cat; it does not sign anything.
        catalogDeclared = !!catalogMatch;
        architecture = t('driverInspectorArchAgnostic');
      }

      setResult({
        fileName: file.name,
        fileSizeBytes: file.size,
        lastModified: new Date(file.lastModified).toLocaleString(),
        sha256,
        fileType: ext.toUpperCase(),
        architecture,
        catalogDeclared,
        infDetails
      });

      showToast(t('driverInspectorToastDone'));
    } catch (err) {
      console.error(err);
      showToast(t('driverInspectorToastError'));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      analyzeFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      analyzeFile(e.target.files[0]);
    }
  };

  return (
    <LiquidGlassCard variant="default" className="border-cyan-800 font-mono">
      <div className="flex items-center justify-between pb-2 border-b border-cyan-800">
        <div className="flex items-center gap-2">
          <div className="p-1 bg-cyan-900 border border-cyan-400 text-cyan-300">
            <FileCode className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white uppercase flex items-center gap-2">
              <span>{t('driverInspectorTitle')}</span>
              <span className="text-[10px] text-emerald-300 bg-emerald-950 px-1 border border-emerald-500">
                Web Crypto SHA-256
              </span>
            </h4>
            <p className="text-[11px] text-slate-300">
              {t('driverInspectorDesc')}
            </p>
          </div>
        </div>

        {result && (
          <button
            onClick={() => setResult(null)}
            className="text-[10px] text-slate-400 hover:text-white px-1.5 py-0.5 border border-slate-700 hover:border-slate-500 flex items-center gap-1 cursor-pointer"
            aria-label={t('driverInspectorClose')}
          >
            <X className="w-3 h-3" />
            <span>{t('driverInspectorClose')}</span>
          </button>
        )}
      </div>

      <div className="pt-2 text-xs space-y-2">
        {!result && (
          <div
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed p-4 text-center cursor-pointer transition-colors ${
              dragActive 
                ? 'border-yellow-300 bg-[var(--panel-btn)]' 
                : 'border-cyan-700 bg-[var(--panel-soft)] hover:border-cyan-400 hover:bg-[var(--panel-sunken)]'
            }`}
          >
            <input
              type="file"
              id="driver-file-input"
              className="hidden"
              onChange={handleFileInput}
              accept=".inf,.sys,.dll,.exe,.cat,.bin,.tar,.gz"
            />
            <label htmlFor="driver-file-input" className="cursor-pointer space-y-1 block">
              <Upload className="w-6 h-6 text-cyan-400 mx-auto" />
              <div className="text-xs font-bold text-white">
                {isAnalyzing ? t('driverInspectorAnalyzing') : t('driverInspectorDropHint')}
              </div>
              <div className="text-[10px] text-slate-400">
                {t('driverInspectorDropNote')}
              </div>
            </label>
          </div>
        )}

        {result && (
          <div className="p-2.5 bg-[var(--panel-soft)] border border-cyan-500 space-y-2 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-cyan-900 pb-1.5">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-cyan-300" />
                <span className="font-bold text-white text-sm">{result.fileName}</span>
                <span className="text-[10px] bg-cyan-900 px-1 text-cyan-200 border border-cyan-500">
                  {result.fileType}
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                {t('driverInspectorSize')}: <span className="text-yellow-300 font-bold">{(result.fileSizeBytes / 1024).toFixed(1)} KB</span> ({result.fileSizeBytes} bytes)
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
              <div className="space-y-1">
                <div className="text-slate-400 flex items-center gap-1">
                  <Hash className="w-3 h-3 text-cyan-400" />
                  <span>{t('driverInspectorHashLabel')}</span>
                </div>
                <div className="p-1 bg-[var(--panel-softest)] text-yellow-300 font-mono text-[10px] break-all border border-cyan-950 select-all">
                  {result.sha256}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-slate-400 flex items-center gap-1">
                  <Cpu className="w-3 h-3 text-cyan-400" />
                  <span>{t('driverInspectorArchLabel')}</span>
                </div>
                <div className="text-white font-bold bg-[var(--panel-softest)] p-1 border border-cyan-950">
                  {result.architecture ?? t('measurementUnavailable')}
                </div>
              </div>
            </div>

            {result.infDetails && (
              <div className="p-2 bg-[var(--panel-sunken)] border border-cyan-800 text-[11px] space-y-1">
                <div className="text-cyan-300 font-bold">{t('driverInspectorInfTitle')}</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <span className="text-slate-400 block text-[10px]">{t('driverInspectorInfVer')}</span>
                    <span className="text-white font-mono">{result.infDetails.driverVer || t('driverInspectorNa')}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">{t('driverInspectorInfProvider')}</span>
                    <span className="text-white font-mono">{result.infDetails.provider || t('driverInspectorNa')}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">{t('driverInspectorInfClass')}</span>
                    <span className="text-white font-mono">{result.infDetails.deviceClass || t('driverInspectorNa')}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">{t('driverInspectorInfCatalog')}</span>
                    <span className="text-white font-mono">{result.infDetails.catalogFile || t('driverInspectorNoCatalog')}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pt-1">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <span className="text-slate-300">{t('driverInspectorSignatureStatus')}</span>
                  <span className="text-amber-300 font-bold">
                    {t('driverInspectorSignatureUnverified')}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400">
                  {t('driverInspectorSignatureHint')}
                </p>
              </div>
              <button
                onClick={() => setResult(null)}
                className="px-2 py-0.5 bg-cyan-400 text-black font-bold text-xs hover:bg-cyan-300 cursor-pointer"
                aria-label={t('driverInspectorAnalyzeAnother')}
              >
                {t('driverInspectorAnalyzeAnother')}
              </button>
            </div>
          </div>
        )}
      </div>
    </LiquidGlassCard>
  );
};

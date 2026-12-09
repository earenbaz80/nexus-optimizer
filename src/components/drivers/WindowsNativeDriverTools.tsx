import React, { useState } from 'react';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { 
  Terminal, 
  Copy, 
  Check, 
  Download, 
  Monitor,
  Package,
  FileCode,
  Code
} from 'lucide-react';
import { useSystem } from '../../context/SystemContext';

export const WindowsNativeDriverTools: React.FC = () => {
  const { driverPlatform, showToast, t } = useSystem();
  const [activeToolTab, setActiveToolTab] = useState<'powershell' | 'cmd' | 'winget' | 'linux'>(
    driverPlatform === 'linux' ? 'linux' : 'powershell'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    showToast(t('cmdCopiedToClipboard'));
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const downloadScriptFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(t('fileDownloaded').replace('{name}', filename));
  };

  const powershellDriverScan = `# ========================================================
# Nexus Optimizer Windows Hardware & Driver Diagnostic Script
# Ejecutar en PowerShell como Administrador
# ========================================================
Write-Host ">>> Nexus Optimizer: Forzando escaneo de hardware PnP en Windows..." -ForegroundColor Cyan
pnputil /scan-devices

Write-Host ">>> Nexus Optimizer: Consultando controladores firmados (WHQL solo si el firmante es Microsoft)..." -ForegroundColor Yellow
Get-CimInstance Win32_PnPSignedDriver | 
  Where-Object { $_.DeviceClass -match "DISPLAY|NET|MEDIA|SCSIAdapter|SYSTEM" } | 
  Select-Object DeviceName, DriverVersion, DriverDate, Signer | 
  Format-Table -AutoSize

Write-Host ">>> Nexus Optimizer: Comprobando dispositivos con errores en Administrador de Dispositivos..." -ForegroundColor Red
Get-PnpDevice -Status Error, Degraded | Select-Object FriendlyName, InstanceId, Status
`;

  const powershellBackupScript = `# ========================================================
# Nexus Optimizer Windows Driver Backup (Copia de Respaldo)
# ========================================================
$BackupDir = "C:\\NexusOptimizer_DriverBackup"
if (!(Test-Path $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir }
Write-Host ">>> Exportando todos los paquetes de controladores OEM a $BackupDir..." -ForegroundColor Green
pnputil /export-driver * $BackupDir
Write-Host ">>> Respaldo completado con éxito en $BackupDir." -ForegroundColor Cyan
`;

  const cmdDriverQuery = `:: ========================================================
:: Nexus Optimizer Windows CMD Driver Query & Audit
:: Ejecutar en CMD como Administrador
:: ========================================================
@echo off
echo [*] Escaneando dispositivos PnP en Windows...
pnputil /scan-devices
echo.
echo [*] Enumerando paquetes de controladores OEM instalados...
pnputil /enum-drivers
echo.
echo [*] Generando lista detallada de controladores en memoria...
driverquery /v /fo table
pause
`;

  const wingetScript = `# ========================================================
# Nexus Optimizer Windows Software & Runtime Updater (winget)
# ========================================================
Write-Host ">>> Nexus Optimizer: Buscando actualizaciones de software en Windows Package Manager..." -ForegroundColor Cyan
winget upgrade

Write-Host ">>> Para actualizar todos los programas y runtimes automáticamente:" -ForegroundColor Yellow
Write-Host "winget upgrade --all --include-unknown --accept-package-agreements --accept-source-agreements" -ForegroundColor Green
`;

  const linuxTerminalCommands = `# ========================================================
# Nexus Optimizer GNU/Linux Desktop Hardware & Kernel Driver Inspection
# Ejecutar en Terminal Bash como usuario o con sudo
# ========================================================
# 1. Comprobar adaptadores PCI, GPU y módulos de kernel vinculados:
lspci -k | head -n 35

# 2. Información detallada de núcleos de procesador y frecuencia:
lscpu | grep -E "Model name|CPU MHz|Core|Socket|Architecture"

# 3. Interfaces de red físicas y estado de enlace:
ip -brief link

# 4. Discos, particiones y sistemas de archivos montados:
lsblk -o NAME,FSTYPE,SIZE,MOUNTPOINT

# 5. Módulos de controladores actualmente cargados en memoria:
lsmod | head -n 25
`;

  return (
    <LiquidGlassCard variant="default" className="border-cyan-800 font-mono">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-cyan-800">
        <div className="flex items-center gap-2">
          <div className="p-1 bg-yellow-400 text-black font-bold">
            <Terminal className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white uppercase flex items-center gap-2">
              <span>{t('nativeHardwareScanCommands')}</span>
              <span className="text-[10px] text-yellow-300 bg-[var(--panel-btn)] px-1 border border-yellow-400">
                100% Real OS Execution
              </span>
            </h4>
            <p className="text-[11px] text-slate-300">
              Ejecución nativa en el sistema anfitrión de escritorio mediante herramientas oficiales (PowerShell, pnputil, winget, lspci, lscpu).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 text-xs">
          <button
            onClick={() => setActiveToolTab('powershell')}
            className={`px-2 py-0.5 border cursor-pointer ${
              activeToolTab === 'powershell' ? 'bg-cyan-400 text-black font-bold border-white' : 'bg-[var(--panel-sunken)] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
          >
            🪟 PowerShell (Admin)
          </button>
          <button
            onClick={() => setActiveToolTab('winget')}
            className={`px-2 py-0.5 border cursor-pointer flex items-center gap-1 ${
              activeToolTab === 'winget' ? 'bg-cyan-400 text-black font-bold border-white' : 'bg-[var(--panel-sunken)] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
            aria-label="Actualizador de software winget"
          >
            <Package className="w-3.5 h-3.5" />
            <span>winget</span>
          </button>
          <button
            onClick={() => setActiveToolTab('cmd')}
            className={`px-2 py-0.5 border cursor-pointer flex items-center gap-1 ${
              activeToolTab === 'cmd' ? 'bg-cyan-400 text-black font-bold border-white' : 'bg-[var(--panel-sunken)] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
            aria-label="Símbolo del sistema CMD (.bat)"
          >
            <FileCode className="w-3.5 h-3.5" />
            <span>CMD (.bat)</span>
          </button>
          <button
            onClick={() => setActiveToolTab('linux')}
            className={`px-2 py-0.5 border cursor-pointer flex items-center gap-1 ${
              activeToolTab === 'linux' ? 'bg-cyan-400 text-black font-bold border-white' : 'bg-[var(--panel-sunken)] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
            aria-label="Terminal Bash Linux"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Linux Bash</span>
          </button>
        </div>
      </div>

      <div className="pt-2 text-xs">
        {activeToolTab === 'powershell' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-cyan-300 text-[11px] font-bold">
                Script PowerShell para forzar redetección de hardware y listar controladores firmados:
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => copyToClipboard(powershellDriverScan, 'ps-scan')}
                  className="px-2 py-0.5 bg-cyan-900 hover:bg-cyan-800 text-cyan-200 border border-cyan-500 flex items-center gap-1 cursor-pointer"
                  aria-label="Copiar script PowerShell de escaneo"
                >
                  {copiedKey === 'ps-scan' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'ps-scan' ? t('copiedLabel') : t('copyLabel')}</span>
                </button>
                <button
                  onClick={() => downloadScriptFile(powershellDriverScan, 'NexusOptimizer-Scan.ps1')}
                  className="px-2 py-0.5 bg-yellow-400 hover:bg-yellow-300 text-black font-bold flex items-center gap-1 cursor-pointer"
                  aria-label="Descargar script PowerShell de escaneo"
                >
                  <Download className="w-3 h-3" />
                  <span>{t('downloadPs1')}</span>
                </button>
              </div>
            </div>
            <pre className="p-2 bg-[var(--panel-softest)] text-cyan-300 border border-cyan-900 text-[10px] leading-relaxed overflow-x-auto select-all max-h-36">
              {powershellDriverScan}
            </pre>
          </div>
        )}

        {activeToolTab === 'winget' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-cyan-300 text-[11px] font-bold">
                Actualizador oficial de software de Windows (Windows Package Manager):
              </span>
              <button
                onClick={() => copyToClipboard('winget upgrade --all --include-unknown', 'winget-all')}
                className="px-2 py-0.5 bg-cyan-900 hover:bg-cyan-800 text-cyan-200 border border-cyan-500 flex items-center gap-1 cursor-pointer"
                aria-label="Copiar comando winget upgrade --all --include-unknown"
              >
                {copiedKey === 'winget-all' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'winget-all' ? t('copiedLabel') : t('copyCommandLabel')}</span>
              </button>
            </div>
            <pre className="p-2 bg-[var(--panel-softest)] text-yellow-300 border border-cyan-900 text-[10px] leading-relaxed overflow-x-auto select-all max-h-36">
              {wingetScript}
            </pre>
          </div>
        )}

        {activeToolTab === 'cmd' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-cyan-300 text-[11px] font-bold">
                Archivo por lotes CMD (.bat) para auditoría de controladores en Windows:
              </span>
              <button
                onClick={() => downloadScriptFile(cmdDriverQuery, 'NexusOptimizer-Audit.bat')}
                className="px-2 py-0.5 bg-yellow-400 hover:bg-yellow-300 text-black font-bold flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>{t('downloadBat')}</span>
              </button>
            </div>
            <pre className="p-2 bg-[var(--panel-softest)] text-cyan-300 border border-cyan-900 text-[10px] leading-relaxed overflow-x-auto select-all max-h-36">
              {cmdDriverQuery}
            </pre>
          </div>
        )}

        {activeToolTab === 'linux' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-cyan-300 text-[11px] font-bold">
                Comandos de inspección de hardware y controladores en GNU/Linux Desktop:
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => copyToClipboard(linuxTerminalCommands, 'linux-cmd')}
                  className="px-2 py-0.5 bg-cyan-900 hover:bg-cyan-800 text-cyan-200 border border-cyan-500 flex items-center gap-1 cursor-pointer"
                  aria-label="Copiar comandos terminal Linux"
                >
                  {copiedKey === 'linux-cmd' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'linux-cmd' ? t('copiedLabel') : t('copyLabel')}</span>
                </button>
                <button
                  onClick={() => downloadScriptFile(linuxTerminalCommands, 'nexusoptimizer-linux.sh')}
                  className="px-2 py-0.5 bg-yellow-400 hover:bg-yellow-300 text-black font-bold flex items-center gap-1 cursor-pointer"
                  aria-label="Descargar script Linux .sh"
                >
                  <Download className="w-3 h-3" />
                  <span>{t('downloadSh')}</span>
                </button>
              </div>
            </div>
            <pre className="p-2 bg-[var(--panel-softest)] text-emerald-300 border border-cyan-900 text-[10px] leading-relaxed overflow-x-auto select-all max-h-36">
              {linuxTerminalCommands}
            </pre>
          </div>
        )}
      </div>
    </LiquidGlassCard>
  );
};

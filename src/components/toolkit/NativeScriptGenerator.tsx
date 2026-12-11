import React, { useState, useMemo } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { 
  FileCode, 
  Copy, 
  Download, 
  Terminal, 
  ShieldAlert, 
  Check, 
  Sparkles,
  Sliders,
  CheckSquare,
  Square
} from 'lucide-react';
import { soundEffects } from '../../utils/audioBeep';

type ScriptType = 'custom' | 'powershell' | 'batch' | 'bash';

const CATEGORY_KEYS = {
  performance: 'nscriptCatPerformance',
  cleanup: 'nscriptCatCleanup',
  network: 'nscriptCatNetwork',
  privacy: 'nscriptCatPrivacy'
} as const;

interface TweakOption {
  id: string;
  labelKey: string;
  category: 'performance' | 'cleanup' | 'network' | 'privacy';
  defaultEnabled: boolean;
  powershellSnippet: string;
  batchSnippet: string;
  bashSnippet: string;
}

export const NativeScriptGenerator: React.FC = () => {
  const { showToast, soundBeepEnabled, t } = useSystem();
  const [activeScript, setActiveScript] = useState<ScriptType>('custom');
  const [customFormat, setCustomFormat] = useState<'powershell' | 'batch' | 'bash'>('powershell');
  const [copied, setCopied] = useState(false);

  // 8 Custom Native OS Tweaks
  const tweakOptions: TweakOption[] = [
    {
      id: 'powerPlan',
      labelKey: 'tweakPowerPlan',
      category: 'performance',
      defaultEnabled: true,
      powershellSnippet: `# Desbloquear y activar plan de energía "Rendimiento Máximo" (Ultimate Performance)
Write-Host "[*] Desbloqueando plan de energía Rendimiento Máximo..." -ForegroundColor Cyan
powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61
powercfg -setactive e9a42b02-d5df-448d-aa00-03f14749eb61`,
      batchSnippet: `:: Desbloquear plan Rendimiento Máximo
echo [*] Desbloqueando plan de energía Rendimiento Máximo...
powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61
powercfg -setactive e9a42b02-d5df-448d-aa00-03f14749eb61`,
      bashSnippet: `# Optimizar regulador de frecuencia CPU (Performance governor)
echo "[*] Configurando gobernador CPU a rendimiento..."
if [ -d "/sys/devices/system/cpu/cpu0/cpufreq" ]; then
  for gov in /sys/devices/system/cpu/cpu*/cpufreq/scaling_governor; do
    echo "performance" | sudo tee $gov > /dev/null
  done
fi`
    },
    {
      id: 'unparkCpu',
      labelKey: 'tweakUnparkCpu',
      category: 'performance',
      defaultEnabled: true,
      powershellSnippet: `# Desaparcar núcleos CPU para evitar latencia de reactivación
Write-Host "[*] Desaparcando núcleos de CPU (CPU Core Unparking)..." -ForegroundColor Cyan
powercfg -setacvalueindex scheme_current sub_processor CPMINCORES 100
powercfg -setactive scheme_current`,
      batchSnippet: `:: Desaparcar núcleos CPU
echo [*] Desaparcando núcleos de CPU...
powercfg -setacvalueindex scheme_current sub_processor CPMINCORES 100
powercfg -setactive scheme_current`,
      // No safe Linux equivalent: the module stays out of the .sh script instead
      // of running a setting that does not unpark cores.
      bashSnippet: `# Desaparcar núcleos no tiene un comando seguro en Linux: este módulo solo se aplica en .ps1 y .bat.`
    },
    {
      id: 'updateCache',
      labelKey: 'tweakUpdateCache',
      category: 'cleanup',
      defaultEnabled: true,
      powershellSnippet: `# Purgar caché residual de Windows Update
Write-Host "[*] Vaciando SoftwareDistribution\\Download..." -ForegroundColor Yellow
Stop-Service -Name "wuauserv" -Force -ErrorAction SilentlyContinue
Stop-Service -Name "bits" -Force -ErrorAction SilentlyContinue
Remove-Item -Path "$env:SystemRoot\\SoftwareDistribution\\Download\\*" -Recurse -Force -ErrorAction SilentlyContinue
Start-Service -Name "wuauserv" -ErrorAction SilentlyContinue
Start-Service -Name "bits" -ErrorAction SilentlyContinue`,
      batchSnippet: `:: Purgar caché de Windows Update
echo [*] Vaciando SoftwareDistribution\\Download...
net stop wuauserv >nul 2>&1
net stop bits >nul 2>&1
del /s /f /q "%SystemRoot%\\SoftwareDistribution\\Download\\*.*" >nul 2>&1
net start wuauserv >nul 2>&1
net start bits >nul 2>&1`,
      bashSnippet: `# Limpiar caché de gestor de paquetes apt/dnf/pacman
echo "[*] Limpiando caché de paquetes del sistema..."
if command -v apt-get &> /dev/null; then
  sudo apt-get clean
elif command -v dnf &> /dev/null; then
  sudo dnf clean all
elif command -v pacman &> /dev/null; then
  sudo pacman -Sc --noconfirm
fi`
    },
    {
      id: 'tempFiles',
      labelKey: 'tweakTempFiles',
      category: 'cleanup',
      defaultEnabled: true,
      powershellSnippet: `# Limpiar archivos temporales y Prefetch
Write-Host "[*] Purgando archivos temporales (%TEMP% y Prefetch)..." -ForegroundColor Yellow
$TempDirs = @("$env:TEMP", "C:\\Windows\\Temp", "C:\\Windows\\Prefetch")
foreach ($dir in $TempDirs) {
    if (Test-Path $dir) {
        Get-ChildItem -Path $dir -Recurse -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    }
}`,
      batchSnippet: `:: Limpiar carpetas temporales
echo [*] Purgando temporales de usuario y Windows...
del /s /f /q "%temp%\\*.*" 2>nul
del /s /f /q "C:\\Windows\\Temp\\*.*" 2>nul
del /s /f /q "C:\\Windows\\Prefetch\\*.*" 2>nul`,
      bashSnippet: `# Purgar temporales de sistema /tmp y cachés locales
echo "[*] Limpiando /tmp y cachés de usuario..."
sudo rm -rf /tmp/* /var/tmp/* ~/.cache/* 2>/dev/null`
    },
    {
      id: 'telemetry',
      labelKey: 'tweakTelemetry',
      category: 'privacy',
      defaultEnabled: true,
      powershellSnippet: `# Detener telemetría de diagnóstico y recolección
Write-Host "[*] Desactivando servicios de telemetría DiagTrack..." -ForegroundColor Magenta
Stop-Service -Name "DiagTrack" -Force -ErrorAction SilentlyContinue
Set-Service -Name "DiagTrack" -StartupType Disabled -ErrorAction SilentlyContinue
Stop-Service -Name "dmwappushservice" -Force -ErrorAction SilentlyContinue
Set-Service -Name "dmwappushservice" -StartupType Disabled -ErrorAction SilentlyContinue
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v "AllowTelemetry" /t REG_DWORD /d 0 /f > $null`,
      batchSnippet: `:: Detener telemetría de Windows
echo [*] Desactivando servicios DiagTrack y recolección...
sc stop "DiagTrack" >nul 2>&1
sc config "DiagTrack" start=disabled >nul 2>&1
sc stop "dmwappushservice" >nul 2>&1
sc config "dmwappushservice" start=disabled >nul 2>&1
reg add "HKLM\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection" /v "AllowTelemetry" /t REG_DWORD /d 0 /f >nul 2>&1`,
      bashSnippet: `# Neutralizar reportes de error y telemetría
echo "[*] Desactivando telemetría y enviadores de reportes..."
if command -v systemctl &> /dev/null; then
  sudo systemctl stop apport 2>/dev/null || true
  sudo systemctl disable apport 2>/dev/null || true
fi`
    },
    {
      id: 'winsock',
      labelKey: 'tweakWinsock',
      category: 'network',
      defaultEnabled: true,
      powershellSnippet: `# Restablecer pila Winsock y purgar caché DNS
Write-Host "[*] Purgando tabla DNS y restableciendo Winsock..." -ForegroundColor Green
Clear-DnsClientCache
ipconfig /flushdns
netsh winsock reset catalog | Out-Null
netsh int ip reset | Out-Null`,
      batchSnippet: `:: Restablecer red y DNS
echo [*] Restableciendo Winsock y vaciando DNS...
ipconfig /flushdns >nul
netsh winsock reset >nul
netsh int ip reset >nul`,
      bashSnippet: `# Vaciar cachés DNS locales en Linux
echo "[*] Vaciando caché de resolución DNS..."
if command -v resolvectl &> /dev/null; then
  sudo resolvectl flush-caches
elif command -v systemd-resolve &> /dev/null; then
  sudo systemd-resolve --flush-caches
fi`
    },
    {
      id: 'hangTimeout',
      labelKey: 'tweakHangTimeout',
      category: 'performance',
      defaultEnabled: false,
      powershellSnippet: `# Reducir tiempo de espera de cierre de servicios congelados a 2000ms
Write-Host "[*] Optimizando tiempo de espera de apagado de servicios..." -ForegroundColor Cyan
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control" /v "WaitToKillServiceTimeout" /t REG_SZ /d "2000" /f | Out-Null
reg add "HKCU\\Control Panel\\Desktop" /v "HungAppTimeout" /t REG_SZ /d "2000" /f | Out-Null`,
      batchSnippet: `:: Acelerar apagado de servicios bloqueados
echo [*] Reduciendo timeout de servicios colgados...
reg add "HKLM\\SYSTEM\\CurrentControlSet\\Control" /v "WaitToKillServiceTimeout" /t REG_SZ /d "2000" /f >nul
reg add "HKCU\\Control Panel\\Desktop" /v "HungAppTimeout" /t REG_SZ /d "2000" /f >nul`,
      bashSnippet: `# Reducir tiempo de espera de apagado de servicios systemd
echo "[*] Ajustando DefaultTimeoutStopSec en systemd..."
sudo sed -i 's/#DefaultTimeoutStopSec=90s/DefaultTimeoutStopSec=10s/g' /etc/systemd/system.conf 2>/dev/null || true`
    },
    {
      id: 'winget',
      labelKey: 'tweakWinget',
      category: 'cleanup',
      defaultEnabled: false,
      powershellSnippet: `# Actualizar todos los paquetes de software instalados via WinGet
Write-Host "[*] Actualizando paquetes del sistema via WinGet..." -ForegroundColor Yellow
if (Get-Command winget -ErrorAction SilentlyContinue) {
    winget upgrade --all --include-unknown --silent --accept-package-agreements --accept-source-agreements
}`,
      batchSnippet: `:: Actualizar programas con WinGet
echo [*] Actualizando programas instalados via WinGet...
where winget >nul 2>&1 && winget upgrade --all --include-unknown --silent --accept-package-agreements --accept-source-agreements`,
      bashSnippet: `# Actualizar todos los paquetes del sistema
echo "[*] Actualizando repositorios y software del sistema..."
if command -v apt-get &> /dev/null; then
  sudo apt-get update && sudo apt-get upgrade -y
elif command -v dnf &> /dev/null; then
  sudo dnf upgrade -y
elif command -v pacman &> /dev/null; then
  sudo pacman -Syu --noconfirm
fi`
    }
  ];

  const [selectedTweaks, setSelectedTweaks] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    tweakOptions.forEach(opt => {
      initial[opt.id] = opt.defaultEnabled;
    });
    return initial;
  });

  const toggleTweak = (id: string) => {
    setSelectedTweaks(prev => ({ ...prev, [id]: !prev[id] }));
    if (soundBeepEnabled) soundEffects.navClick();
  };

  const selectAllTweaks = (enable: boolean) => {
    const next: Record<string, boolean> = {};
    tweakOptions.forEach(opt => { next[opt.id] = enable; });
    setSelectedTweaks(next);
    if (soundBeepEnabled) soundEffects.navClick();
  };

  const selectedCount = Object.values(selectedTweaks).filter(Boolean).length;

  // Build custom script content based on chosen tweaks
  const generatedCustomScript = useMemo(() => {
    const activeTweaks = tweakOptions.filter(opt => selectedTweaks[opt.id]);
    
    if (customFormat === 'powershell') {
      const header = `# ==============================================================================
# Nexus Optimizer - Script Personalizado a la Medida (.ps1)
# Generado con ${activeTweaks.length} optimizaciones activas
# Ejecutar en PowerShell como Administrador (Run as Administrator)
# ==============================================================================

Write-Host ">>> Iniciando Optimización Personalizada Nexus Optimizer..." -ForegroundColor Green
`;
      const snippets = activeTweaks.map(t => t.powershellSnippet).join('\n\n');
      // No fixed success line: each step reports its own result above.
      const footer = `\n\nWrite-Host ">>> Fin del script. Revisá cada paso arriba: PowerShell muestra en rojo lo que falló." -ForegroundColor Cyan
Pause
`;
      return header + (snippets || '# No se seleccionaron módulos de optimización.') + footer;
    } 
    
    if (customFormat === 'batch') {
      const header = `@echo off
:: ==============================================================================
:: Nexus Optimizer - Script Batch Personalizado (.bat)
:: Generado con ${activeTweaks.length} optimizaciones activas
:: Clic derecho -> 'Ejecutar como Administrador'
:: ==============================================================================
title Nexus Optimizer Custom Optimizer
color 0b
echo ========================================================
echo       NEXUS OPTIMIZER - OPTIMIZACIÓN PERSONALIZADA
echo ========================================================
echo.
`;
      const snippets = activeTweaks.map(t => t.batchSnippet).join('\n\n');
      const footer = `\n\necho.
echo [*] Fin del script. Los pasos con ERROR no se aplicaron.
pause
`;
      return header + (snippets || ':: No se seleccionaron módulos de optimización.') + footer;
    }

    // Bash
    const header = `#!/usr/bin/env bash
# ==============================================================================
# Nexus Optimizer - Script Bash Personalizado Linux / macOS
# Generado con ${activeTweaks.length} optimizaciones activas
# Ejecutar: chmod +x script.sh && sudo ./script.sh
# ==============================================================================

echo ">>> Iniciando Optimización Personalizada Nexus Optimizer..."
`;
    const snippets = activeTweaks.map(t => t.bashSnippet).join('\n\n');
    const footer = `\n\necho ">>> Fin del script. Revisá la salida anterior de cada paso."
`;
    return header + (snippets || '# No se seleccionaron módulos de optimización.') + footer;
  }, [selectedTweaks, customFormat, tweakOptions]);

  // Standard static full scripts
  const standardScripts: Record<'powershell' | 'batch' | 'bash', { title: string; filename: string; ext: string; content: string; description: string }> = {
    powershell: {
      title: 'PowerShell (.ps1)',
      filename: 'Nexus_System_Optimization.ps1',
      ext: '.ps1',
      description: 'Script completo estándar: purga profunda, limpieza de componentes con DISM y desactivación de telemetría.',
      content: `# ==============================================================================
# Nexus Optimizer - Script Completo de Optimización Nativa
# Ejecutar en PowerShell como Administrador
# ==============================================================================

$failed = @()

Write-Host ">>> Iniciando Suite de Mantenimiento Nexus Optimizer..." -ForegroundColor Cyan

# 1. Purgar DNS
try { Clear-DnsClientCache -ErrorAction Stop } catch { $failed += "DNS (Clear-DnsClientCache): $($_.Exception.Message)" }
ipconfig /flushdns | Out-Null
if ($LASTEXITCODE -ne 0) { $failed += "DNS (ipconfig $LASTEXITCODE)" }

# 2. Archivos temporales: se informan las carpetas que dejaron archivos en uso
$TempDirs = @("$env:TEMP", "C:\\Windows\\Temp", "C:\\Windows\\Prefetch")
$busy = @()
foreach ($dir in $TempDirs) {
    if (Test-Path $dir) {
        # SilentlyContinue: one locked file must not stop the rest of the folder.
        Get-ChildItem -Path $dir -Recurse -Force -ErrorAction SilentlyContinue |
            Remove-Item -Recurse -Force -ErrorAction SilentlyContinue -ErrorVariable +busy
    }
}
if ($busy.Count -gt 0) { $failed += "Temporales: $($busy.Count) archivo(s) con error" }

# 3. Vaciar Papelera
try {
    Clear-RecycleBin -Force -ErrorAction Stop
} catch {
    $failed += "Papelera: $($_.Exception.Message)"
}

# 4. Desactivar Telemetría DiagTrack
try {
    Stop-Service -Name "DiagTrack" -Force -ErrorAction Stop
    Set-Service -Name "DiagTrack" -StartupType Disabled -ErrorAction Stop
} catch {
    $failed += "DiagTrack: $($_.Exception.Message)"
}

# 5. Limpieza de componentes con DISM (no es una reparación)
dism.exe /Online /Cleanup-Image /StartComponentCleanup /ResetBase
if ($LASTEXITCODE -ne 0) { $failed += "DISM (código $LASTEXITCODE)" }

if ($failed.Count -eq 0) {
    Write-Host ">>> Mantenimiento terminado: los 5 pasos corrieron sin error." -ForegroundColor Green
} else {
    Write-Host ">>> Mantenimiento terminado con $($failed.Count) paso(s) con error:" -ForegroundColor Red
    $failed | ForEach-Object { Write-Host "    - $_" -ForegroundColor Red }
    exit 1
}
`
    },
    batch: {
      title: 'CMD Batch (.bat)',
      filename: 'Nexus_Quick_Clean.bat',
      ext: '.bat',
      description: 'Script Batch tradicional 1-clic para Command Prompt de Windows.',
      content: `@echo off
title Nexus Optimizer Optimizer
color 0b
set FAILED=0
set BUSY=0
echo ========================================================
echo       NEXUS OPTIMIZER - LIMPIEZA RAPIDA
echo ========================================================
echo [*] Vaciando caché de resolución DNS...
ipconfig /flushdns >nul 2>&1
if errorlevel 1 set FAILED=1
echo [*] Purgando temporales...
del /s /f /q "%temp%\\*.*" >nul 2>&1
if errorlevel 1 set BUSY=1
del /s /f /q "C:\\Windows\\Temp\\*.*" >nul 2>&1
if errorlevel 1 set BUSY=1
echo [*] Vaciando papelera...
rd /s /q %systemdrive%\\$Recycle.bin >nul 2>&1
if errorlevel 1 set BUSY=1
echo [*] Desactivando telemetría...
sc stop "DiagTrack" >nul 2>&1
sc config "DiagTrack" start=disabled >nul 2>&1
if errorlevel 1 set FAILED=1
echo.
if "%FAILED%%BUSY%"=="00" (
  echo [*] Limpieza terminada sin errores en los pasos anteriores.
) else (
  echo [!] Terminó con pasos que no se pudieron completar: revisá los mensajes de arriba.
)
pause
`
    },
    bash: {
      title: 'Linux/macOS (.sh)',
      filename: 'nexus_posix_tune.sh',
      ext: '.sh',
      description: 'Script POSIX para distribuciones Linux y macOS (Debian, Ubuntu, Arch, Fedora).',
      content: `#!/usr/bin/env bash
echo ">>> Nexus Optimizer - Optimizador de Sistema POSIX"
if [ "$EUID" -ne 0 ]; then
  echo "Por favor ejecute con privilegios de root (sudo)."
  exit 1
fi

echo "[1/3] Vaciando cachés DNS..."
systemd-resolve --flush-caches 2>/dev/null || resolvectl flush-caches 2>/dev/null

echo "[2/3] Purgando archivos temporales y cachés..."
# Con sudo, ~ es la carpeta de root: se limpia la caché del usuario que llamó.
if [ -n "$SUDO_USER" ] && command -v getent >/dev/null 2>&1; then
  USER_HOME="$(getent passwd "$SUDO_USER" | cut -d: -f6)"
else
  USER_HOME="$HOME"
fi
# An empty USER_HOME would turn the line below into /.cache/*
[ -n "$USER_HOME" ] || USER_HOME="$HOME"
rm -rf /tmp/* /var/tmp/* "$USER_HOME/.cache/"* 2>/dev/null

echo "[3/3] Limpiando paquetes huerfanos..."
if command -v apt-get &> /dev/null; then
  apt-get clean && apt-get autoremove -y
elif command -v dnf &> /dev/null; then
  dnf clean all
elif command -v pacman &> /dev/null; then
  pacman -Sc --noconfirm
fi

echo ">>> Fin del script. Revisá la salida anterior de cada paso."
`
    }
  };

  const currentDisplayContent = activeScript === 'custom' 
    ? generatedCustomScript 
    : standardScripts[activeScript].content;

  const currentFilename = activeScript === 'custom'
    ? (customFormat === 'powershell' ? 'Nexus_Custom_Tuning.ps1' : customFormat === 'batch' ? 'Nexus_Custom_Tuning.bat' : 'nexus_custom_tune.sh')
    : standardScripts[activeScript].filename;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentDisplayContent);
      setCopied(true);
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast(t('customScriptCopied'));
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast(t('nscriptCopyFailed'));
    }
  };

  const handleDownload = () => {
    try {
      const blob = new Blob([currentDisplayContent], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = currentFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast(t('nscriptDownloaded').replace('{name}', currentFilename));
    } catch {
      showToast(t('nscriptDownloadFailed'));
    }
  };

  return (
    <div className="space-y-2 font-mono">
      <LiquidGlassCard variant="elevated" title={t('scriptsTitle')}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-cyan-300" />
              <span>{t('scriptsTitle')}</span>
            </h2>
            <p className="text-[11px] text-slate-300">
              {t('customScriptDesc')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleCopy}
              className="px-3 py-1.5 bg-[var(--panel-bar)] border border-cyan-400 text-cyan-300 hover:bg-cyan-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t('nscriptCopied') : t('copyScript')}</span>
            </button>

            <button
              onClick={handleDownload}
              className="px-3 py-1.5 bg-yellow-300 text-black font-extrabold text-xs flex items-center gap-1.5 border border-white hover:bg-yellow-200 cursor-pointer active:scale-95 transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('downloadScript')}</span>
            </button>
          </div>
        </div>
      </LiquidGlassCard>

      {/* Script Format Tabs */}
      <div className="flex items-center gap-1 bg-[var(--panel-bar)] border border-cyan-400 p-0.5 text-xs overflow-x-auto touch-pan-x no-scrollbar md:flex-wrap md:overflow-visible">
        <button
          onClick={() => { setActiveScript('custom'); if (soundBeepEnabled) soundEffects.navClick(); }}
          className={`px-3 py-1.5 font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
            activeScript === 'custom' ? 'bg-yellow-300 text-black' : 'text-slate-200 hover:text-white'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>{t('customScriptBuilderTab').toUpperCase()} ({selectedCount})</span>
        </button>

        <button
          onClick={() => { setActiveScript('powershell'); if (soundBeepEnabled) soundEffects.navClick(); }}
          className={`px-3 py-1.5 font-bold cursor-pointer whitespace-nowrap ${
            activeScript === 'powershell' ? 'bg-cyan-400 text-black' : 'text-slate-200 hover:text-white'
          }`}
        >
          PowerShell (.ps1)
        </button>

        <button
          onClick={() => { setActiveScript('batch'); if (soundBeepEnabled) soundEffects.navClick(); }}
          className={`px-3 py-1.5 font-bold cursor-pointer whitespace-nowrap ${
            activeScript === 'batch' ? 'bg-cyan-400 text-black' : 'text-slate-200 hover:text-white'
          }`}
        >
          CMD Batch (.bat)
        </button>

        <button
          onClick={() => { setActiveScript('bash'); if (soundBeepEnabled) soundEffects.navClick(); }}
          className={`px-3 py-1.5 font-bold cursor-pointer whitespace-nowrap ${
            activeScript === 'bash' ? 'bg-cyan-400 text-black' : 'text-slate-200 hover:text-white'
          }`}
        >
          Linux Bash (.sh)
        </button>
      </div>

      {/* Custom Script Builder Checkboxes (Feature 1) */}
      {activeScript === 'custom' && (
        <LiquidGlassCard className="space-y-3 p-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 border-b border-cyan-500/40 pb-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-yellow-300">
                {t('nscriptSelectModules')}
              </span>
              <span className="text-[11px] text-cyan-300 bg-[var(--chrome)] px-1.5 py-0.2 border border-cyan-500">
                {selectedCount} {t('selectedTweaksCount')}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              <button
                onClick={() => selectAllTweaks(true)}
                className="text-[11px] text-yellow-300 hover:underline cursor-pointer font-bold"
              >
                {t('selectAll')}
              </button>
              <span className="text-slate-500">|</span>
              <button
                onClick={() => selectAllTweaks(false)}
                className="text-[11px] text-slate-300 hover:underline cursor-pointer"
              >
                {t('deselectAll')}
              </button>

              <div className="hidden lg:block w-[1px] h-4 bg-cyan-500/40 mx-1" />

              {/* Format Switcher: own row below lg so the select links keep their line */}
              <div className="flex basis-full lg:basis-auto items-center gap-1 bg-[var(--panel-deep)] border border-cyan-400 px-1 py-0.5 text-[10px]">
                <span className="text-slate-400">{t('scriptFormatLabel')}:</span>
                {(['powershell', 'batch', 'bash'] as const).map(fmt => (
                  <button
                    key={fmt}
                    onClick={() => { setCustomFormat(fmt); if (soundBeepEnabled) soundEffects.navClick(); }}
                    className={`px-1.5 py-0.2 font-bold cursor-pointer ${
                      customFormat === fmt ? 'bg-cyan-400 text-black' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    .{fmt === 'powershell' ? 'ps1' : fmt === 'batch' ? 'bat' : 'sh'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Checkbox Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {tweakOptions.map((tweak) => {
              const isChecked = !!selectedTweaks[tweak.id];
              return (
                <div
                  key={tweak.id}
                  onClick={() => toggleTweak(tweak.id)}
                  className={`p-2 border cursor-pointer select-none transition-all flex items-start gap-2 ${
                    isChecked
                      ? 'bg-[var(--panel-bar)] border-cyan-400 text-white'
                      : 'bg-black/30 border-cyan-500/20 text-slate-400 hover:border-cyan-500/50'
                  }`}
                >
                  <div className="pt-0.5 shrink-0">
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 text-yellow-300" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <span className={`text-[11px] font-bold block ${isChecked ? 'text-white' : 'text-slate-400'}`}>
                      {t(tweak.labelKey)}
                    </span>
                    <span className="text-[10px] text-cyan-300/80 uppercase block">
                      {t('nscriptCategoryLabel').replace('{category}', t(CATEGORY_KEYS[tweak.category]))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </LiquidGlassCard>
      )}

      {/* Code Viewer Preview */}
      <LiquidGlassCard className="p-0 overflow-hidden">
        <div className="bg-[var(--panel-softest)] px-3 py-1.5 flex items-center justify-between border-b border-cyan-500/40 text-xs font-bold text-yellow-300">
          <div className="flex items-center gap-2 truncate">
            <FileCode className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span className="truncate">{currentFilename}</span>
          </div>
          <span className="text-[10px] text-slate-300 shrink-0 font-normal">
            {t('nscriptLines').replace('{count}', String(currentDisplayContent.split('\n').length))}
          </span>
        </div>

        <pre className="p-3 bg-[var(--panel-softest)] text-cyan-200 text-[11px] font-mono overflow-x-auto max-h-72 leading-relaxed selection:bg-cyan-500 selection:text-black">
          <code>{currentDisplayContent}</code>
        </pre>
      </LiquidGlassCard>

      {/* Admin Notice */}
      <div className="bg-yellow-950/40 border border-yellow-500/50 p-2 flex items-center gap-2 text-xs text-yellow-200 font-mono">
        <ShieldAlert className="w-4 h-4 text-yellow-400 shrink-0" />
        <span className="text-[11px]">{t('runAsAdminNotice')}</span>
      </div>
    </div>
  );
};

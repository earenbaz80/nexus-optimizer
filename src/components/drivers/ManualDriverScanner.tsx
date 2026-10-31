import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { DosProgressBar } from '../common/DosProgressBar';
import { 
  Scan, 
  RotateCcw, 
  StopCircle, 
  CheckCircle2, 
  AlertTriangle, 
  Sliders, 
  Search, 
  Cpu, 
  Wifi, 
  Volume2, 
  HardDrive, 
  Layers, 
  Usb, 
  Package, 
  Sparkles,
  Terminal,
  ShieldCheck,
  Zap
} from 'lucide-react';

export const ManualDriverScanner: React.FC = () => {
  const {
    driverPlatform,
    isScanningDrivers,
    driverScanProgress,
    driverScanCurrentDevice,
    driverScanResults,
    startManualDriverScan,
    cancelDriverScan,
    drivers,
    software,
    realReport,
    t
  } = useSystem();

  const [scanMode, setScanMode] = useState<'quick' | 'deep' | 'custom' | 'hwid'>('quick');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    'GPU', 'Network', 'Audio', 'Storage', 'Chipset', 'Peripheral', 'Software'
  ]);
  const [hwIdSearch, setHwIdSearch] = useState('');
  const [scanLogs, setScanLogs] = useState<string[]>([]);

  const handleToggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleStartScan = async () => {
    const timestamp = new Date().toLocaleTimeString('es-ES');
    setScanLogs([
      `[${timestamp}] Inicializando motor de escaneo manual (${scanMode.toUpperCase()}) en plataforma ${driverPlatform.toUpperCase()}...`,
      `[${timestamp}] Consultando subsistemas de telemetría y tabla ACPI/PCI...`
    ]);

    if (scanMode === 'custom') {
      await startManualDriverScan('custom', selectedCategories);
    } else if (scanMode === 'deep') {
      await startManualDriverScan('deep');
    } else {
      await startManualDriverScan('quick');
    }
  };

  const categoriesList = [
    { id: 'GPU', label: 'Gráficos & GPU', icon: Cpu },
    { id: 'Network', label: 'Red & Wi-Fi', icon: Wifi },
    { id: 'Audio', label: 'Audio & Sonido HD', icon: Volume2 },
    { id: 'Storage', label: 'Almacenamiento NVMe/SATA', icon: HardDrive },
    { id: 'Chipset', label: 'Placa Base & Chipset', icon: Layers },
    { id: 'Peripheral', label: 'Periféricos & USB', icon: Usb },
    { id: 'Software', label: 'Runtimes de Software', icon: Package }
  ];

  return (
    <LiquidGlassCard variant="elevated" className="border-cyan-400">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-cyan-800">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-cyan-950 border border-cyan-400 text-cyan-300">
            <Scan className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <span>SISTEMA DE ESCANEO MANUAL DE CONTROLADORES Y SOFTWARE</span>
              <span className="text-[10px] px-1.5 py-0.2 bg-cyan-900/80 text-cyan-200 border border-cyan-500 font-normal">
                {driverPlatform === 'windows' ? 'Windows Win32/WHQL' : 'Android Mobile HAL'}
              </span>
            </h3>
            <p className="text-[11px] text-slate-300">
              Auditoría directa y bajo demanda de hardware, buses de datos, firmas WHQL y bibliotecas del sistema.
            </p>
          </div>
        </div>

        {/* Scan Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {isScanningDrivers ? (
            <button
              onClick={cancelDriverScan}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 border border-rose-300 shadow-[0_0_10px_rgba(244,63,94,0.4)] cursor-pointer"
            >
              <StopCircle className="w-3.5 h-3.5" />
              <span>DETENER ESCANEO</span>
            </button>
          ) : (
            <button
              onClick={handleStartScan}
              className="px-4 py-1.5 bg-gradient-to-r from-yellow-300 via-amber-300 to-yellow-400 hover:from-yellow-200 hover:to-yellow-300 text-black text-xs font-extrabold flex items-center gap-1.5 border border-yellow-100 shadow-[0_0_12px_rgba(250,204,21,0.5)] cursor-pointer active:scale-95 transition-all"
            >
              <Scan className="w-3.5 h-3.5 text-black" />
              <span>INICIAR ESCANEO MANUAL</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Selector Tabs */}
      <div className="pt-2">
        <div className="flex flex-wrap items-center gap-1 text-xs">
          <span className="text-[11px] text-cyan-300 font-bold uppercase mr-1">Modo de escaneo:</span>
          
          <button
            onClick={() => setScanMode('quick')}
            disabled={isScanningDrivers}
            className={`px-2.5 py-1 text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
              scanMode === 'quick'
                ? 'bg-cyan-400 text-black border-white shadow-[0_0_8px_rgba(6,182,212,0.5)]'
                : 'bg-[#000055] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
          >
            <Zap className="w-3.5 h-3.5 inline" />
            <span>Escaneo Rápido (Núcleo)</span>
          </button>

          <button
            onClick={() => setScanMode('deep')}
            disabled={isScanningDrivers}
            className={`px-2.5 py-1 text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
              scanMode === 'deep'
                ? 'bg-cyan-400 text-black border-white shadow-[0_0_8px_rgba(6,182,212,0.5)]'
                : 'bg-[#000055] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
          >
            <Search className="w-3.5 h-3.5 inline" />
            <span>Escaneo Profundo de Hardware</span>
          </button>

          <button
            onClick={() => setScanMode('custom')}
            disabled={isScanningDrivers}
            className={`px-2.5 py-1 text-xs font-bold border transition-colors cursor-pointer ${
              scanMode === 'custom'
                ? 'bg-cyan-400 text-black border-white shadow-[0_0_8px_rgba(6,182,212,0.5)]'
                : 'bg-[#000055] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
          >
            <Sliders className="w-3 h-3 inline mr-1" />
            Por Categorías
          </button>

          <button
            onClick={() => setScanMode('hwid')}
            disabled={isScanningDrivers}
            className={`px-2.5 py-1 text-xs font-bold border transition-colors cursor-pointer ${
              scanMode === 'hwid'
                ? 'bg-cyan-400 text-black border-white shadow-[0_0_8px_rgba(6,182,212,0.5)]'
                : 'bg-[#000055] text-slate-300 border-cyan-800 hover:border-cyan-400'
            }`}
          >
            <Search className="w-3 h-3 inline mr-1" />
            ID de Hardware (PCI/USB)
          </button>
        </div>
      </div>

      {/* Mode Sub-Panels */}
      {scanMode === 'custom' && (
        <div className="mt-2.5 p-2 bg-[#000044] border border-cyan-800 text-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-cyan-300 font-bold">Selecciona las categorías específicas a examinar manualmente:</span>
            <div className="flex gap-2 text-[10px]">
              <button 
                onClick={() => setSelectedCategories(categoriesList.map(c => c.id))}
                className="text-yellow-300 hover:underline cursor-pointer"
              >
                [Marcar todas]
              </button>
              <button 
                onClick={() => setSelectedCategories([])}
                className="text-slate-400 hover:underline cursor-pointer"
              >
                [Desmarcar]
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
            {categoriesList.map((cat) => {
              const Icon = cat.icon;
              const isChecked = selectedCategories.includes(cat.id);
              return (
                <label
                  key={cat.id}
                  className={`flex items-center gap-1.5 p-1.5 border text-xs cursor-pointer select-none transition-colors ${
                    isChecked
                      ? 'bg-[#000088] border-cyan-400 text-white font-bold'
                      : 'bg-[#000033] border-slate-700 text-slate-400 hover:border-cyan-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => handleToggleCategory(cat.id)}
                    className="accent-cyan-400"
                  />
                  <Icon className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span className="truncate">{cat.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {scanMode === 'hwid' && (
        <div className="mt-2.5 p-2.5 bg-[#000044] border border-cyan-800 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-cyan-300 font-bold">Inspección directa por Vendor ID, Device ID o Nombre:</span>
            <span className="text-[10px] text-slate-400">Ejemplo: PCI\VEN_10DE, VEN_8086, HDAUDIO, Realtek, RTX</span>
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-cyan-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Escribe ID de Hardware (p. ej. PCI\VEN_10DE&DEV_2704)..."
                value={hwIdSearch}
                onChange={(e) => setHwIdSearch(e.target.value)}
                className="w-full bg-[#000066] border border-cyan-400 pl-8 pr-2 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-yellow-300"
              />
            </div>
            {hwIdSearch && (
              <button
                onClick={() => setHwIdSearch('')}
                className="px-2 py-1 bg-slate-800 text-slate-300 text-xs border border-slate-600 hover:text-white"
              >
                Limpiar
              </button>
            )}
          </div>
          {hwIdSearch && (
            <div className="text-[11px] text-slate-300 bg-[#000022] p-2 border border-cyan-900 max-h-32 overflow-y-auto">
              <div className="font-bold text-yellow-300 mb-1">Coincidencias en catálogo de controladores:</div>
              {drivers
                .filter(d => 
                  d.hardwareId.toLowerCase().includes(hwIdSearch.toLowerCase()) ||
                  d.name.toLowerCase().includes(hwIdSearch.toLowerCase())
                )
                .map(d => (
                  <div key={d.id} className="py-0.5 border-b border-cyan-950 flex justify-between items-center">
                    <div>
                      <span className="text-white font-bold">{d.name}</span>
                      <div className="text-[10px] text-cyan-400 font-mono">{d.hardwareId}</div>
                    </div>
                    <span className={`text-[10px] px-1 ${d.status === 'outdated' ? 'bg-amber-950 text-amber-300 border border-amber-500' : 'bg-emerald-950 text-emerald-300 border border-emerald-500'}`}>
                      {d.status === 'outdated' ? 'Actualización disponible' : 'Al día'}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* In-Progress Live Visualizer */}
      {isScanningDrivers && (
        <div className="mt-3 p-2.5 bg-[#000055] border-2 border-yellow-300 space-y-2 animate-pulse">
          <div className="flex items-center justify-between text-xs">
            <span className="text-yellow-300 font-bold flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 animate-spin" />
              ESCANEANDO HARDWARE Y CONTROLADORES EN TIEMPO REAL...
            </span>
            <span className="text-white font-mono font-bold">{driverScanProgress}%</span>
          </div>

          <DosProgressBar value={driverScanProgress} showPercentage={false} color="cyan" />

          <div className="text-[11px] text-cyan-200 font-mono bg-[#000033] px-2 py-1 border border-cyan-800 truncate">
            &gt; {driverScanCurrentDevice || 'Inspeccionando registros de dispositivos...'}
          </div>
        </div>
      )}

      {/* Completed Results Summary */}
      {!isScanningDrivers && driverScanResults && (
        <div className="mt-3 p-2.5 bg-[#002233] border border-emerald-400 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-emerald-800 pb-1.5">
            <div className="flex items-center gap-1.5 text-xs text-emerald-300 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>ESCANEO MANUAL COMPLETADO CON ÉXITO</span>
              <span className="text-[10px] text-slate-300 font-normal">({driverScanResults.lastScanTime})</span>
            </div>
            <div className="text-[11px] text-slate-300">
              Plataforma auditada: <span className="text-cyan-300 font-bold">{driverPlatform.toUpperCase()}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
            <div className="p-1.5 bg-[#000055] border border-cyan-800">
              <div className="text-lg font-bold text-white">{driverScanResults.scannedCount}</div>
              <div className="text-[10px] text-slate-300 uppercase">Dispositivos Evaluados</div>
            </div>
            <div className="p-1.5 bg-[#000055] border border-cyan-800">
              <div className="text-lg font-bold text-emerald-300">{driverScanResults.upToDateCount}</div>
              <div className="text-[10px] text-slate-300 uppercase">Controladores al Día</div>
            </div>
            <div className="p-1.5 bg-[#000055] border border-amber-600">
              <div className="text-lg font-bold text-yellow-300">{driverScanResults.outdatedCount}</div>
              <div className="text-[10px] text-yellow-300 uppercase">Actualizaciones Disponibles</div>
            </div>
            <div className="p-1.5 bg-[#000055] border border-rose-600">
              <div className="text-lg font-bold text-rose-300">{driverScanResults.criticalCount}</div>
              <div className="text-[10px] text-rose-300 uppercase">Actualizaciones Críticas</div>
            </div>
          </div>
        </div>
      )}
    </LiquidGlassCard>
  );
};

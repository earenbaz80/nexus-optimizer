/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, lazy, Suspense } from 'react';
import { SystemProvider, useSystem } from './context/SystemContext';
import { Header } from './components/layout/Header';
import { SidebarNav } from './components/layout/SidebarNav';
const SmartCareDashboard = lazy(() => import('./components/dashboard/SmartCareDashboard').then(m => ({ default: m.SmartCareDashboard })));
const DriverSoftwareUpdater = lazy(() => import('./components/drivers/DriverSoftwareUpdater').then(m => ({ default: m.DriverSoftwareUpdater })));
const RegistryCleaner = lazy(() => import('./components/registry/RegistryCleaner').then(m => ({ default: m.RegistryCleaner })));
const RealTimeMonitor = lazy(() => import('./components/monitor/RealTimeMonitor').then(m => ({ default: m.RealTimeMonitor })));
const StartupOptimizer = lazy(() => import('./components/startup/StartupOptimizer').then(m => ({ default: m.StartupOptimizer })));
const AppUninstaller = lazy(() => import('./components/uninstaller/AppUninstaller').then(m => ({ default: m.AppUninstaller })));
const SystemToolkit = lazy(() => import('./components/toolkit/SystemToolkit').then(m => ({ default: m.SystemToolkit })));
const SystemSettings = lazy(() => import('./components/settings/SystemSettings').then(m => ({ default: m.SystemSettings })));
import { NotificationToast } from './components/common/NotificationToast';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { 
  Monitor, 
  AlertTriangle, 
  ShieldAlert, 
  Cpu, 
  RefreshCw 
} from 'lucide-react';

const AppContent: React.FC = () => {
  const { 
    activeTab, 
    setActiveTab, 
    startSystemScan, 
    scanState, 
    boostProfile, 
    setBoostProfile,
    isInspectingHardware,
    isSupportedOS,
    isRealHardwareDetected,
    isDesktopEnvironment,
    hasCheckedSystem,
    realReport,
    hostInfo,
    refreshRealHardwareReport
  } = useSystem();

  // Keyboard hotkeys (F1 to F10)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        setActiveTab('dashboard');
      } else if (e.key === 'F2') {
        e.preventDefault();
        setActiveTab('drivers');
      } else if (e.key === 'F3') {
        e.preventDefault();
        setActiveTab('registry');
      } else if (e.key === 'F4') {
        e.preventDefault();
        setActiveTab('monitor');
      } else if (e.key === 'F5') {
        e.preventDefault();
        setActiveTab('startup');
      } else if (e.key === 'F6') {
        e.preventDefault();
        setActiveTab('uninstaller');
      } else if (e.key === 'F7') {
        e.preventDefault();
        setActiveTab('toolkit');
      } else if (e.key === 'F8') {
        e.preventDefault();
        setActiveTab('settings');
      } else if (e.key === 'F9') {
        e.preventDefault();
        setActiveTab('dashboard');
        if (scanState === 'idle') startSystemScan();
      } else if (e.key === 'F10') {
        e.preventDefault();
        setBoostProfile(boostProfile === 'gaming' ? 'balanced' : 'gaming');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveTab, scanState, startSystemScan, boostProfile, setBoostProfile]);

  // Initializing state: probing real hardware
  if (!hasCheckedSystem && isInspectingHardware) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#000033] text-cyan-300 font-mono p-4">
        <div className="w-full max-w-lg border-2 border-cyan-400 bg-black p-4 space-y-3 shadow-[0_0_20px_rgba(0,255,255,0.4)]">
          <div className="flex items-center gap-2 border-b border-cyan-500 pb-2">
            <Cpu className="w-5 h-5 text-yellow-300 animate-spin" />
            <span className="font-bold text-sm text-yellow-300">NEXUS BIOS / POST TELEMETRY</span>
          </div>
          <div className="text-xs space-y-1.5 text-slate-200">
            <p>&gt; Inspeccionando arquitectura de procesador y núcleos físicos...</p>
            <p>&gt; Comprobando sistema operativo host (Exclusivo Windows / GNU-Linux)...</p>
            <p>&gt; Verificando acelerador gráfico por GPU y asignación de memoria...</p>
            <p className="text-yellow-300 font-bold">&gt; Directiva activa: 100% Hardware y Software Real (Zero Simulación).</p>
          </div>
          <div className="pt-2 flex items-center justify-center gap-2 text-xs text-cyan-300">
            <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            <span>Validando entorno de ordenador...</span>
          </div>
        </div>
      </div>
    );
  }

  // 1. Restriction: Mobile or Tablet Devices Blocked
  if (!isDesktopEnvironment) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#000022] text-white font-mono p-6 selection:bg-rose-500">
        <div className="max-w-xl w-full border-4 border-rose-500 bg-black p-6 space-y-4 shadow-[0_0_30px_rgba(244,63,94,0.5)]">
          <div className="flex items-center gap-3 border-b-2 border-rose-500 pb-3">
            <ShieldAlert className="w-8 h-8 text-rose-500" />
            <div>
              <h1 className="text-base font-extrabold text-rose-400 tracking-wider">
                ACCESO RESTRINGIDO: SOLO ORDENADORES
              </h1>
              <p className="text-[11px] text-slate-400">
                DISPOSITIVO MÓVIL O TABLET DETECTADO
              </p>
            </div>
          </div>

          <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
            <p>
              Nexus Optimizer ha sido configurado <strong className="text-white">exclusivamente para ordenadores de escritorio y portátiles PC (Desktop / Workstation)</strong>.
            </p>
            <p className="text-rose-300 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              <span>La interfaz para dispositivos móviles y tablets ha sido completamente deshabilitada por directiva de arquitectura.</span>
            </p>
            <div className="p-3 bg-[#110000] border border-rose-800 text-[11px] space-y-1">
              <div>• Dispositivo detectado: <span className="text-yellow-300">{realReport?.software.userAgent || navigator.userAgent}</span></div>
              <div>• Resolución actual: <span className="text-yellow-300">{window.innerWidth} x {window.innerHeight}</span></div>
              <div>• Entornos permitidos: <span className="text-emerald-400 font-bold">Microsoft Windows Desktop / GNU-Linux Desktop</span></div>
            </div>
            <p className="text-slate-400 text-[11px]">
              Por favor, abra esta aplicación desde un ordenador para acceder a la inspección real de hardware.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 2. Restriction: Unsupported Operating System (Not Windows or Linux)
  if (!isSupportedOS) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#000022] text-white font-mono p-6">
        <div className="max-w-xl w-full border-4 border-rose-600 bg-black p-6 space-y-4 shadow-[0_0_30px_rgba(225,29,72,0.5)]">
          <div className="flex items-center gap-3 border-b-2 border-rose-600 pb-3">
            <AlertTriangle className="w-8 h-8 text-rose-500" />
            <div>
              <h1 className="text-base font-extrabold text-rose-400 tracking-wider">
                SISTEMA OPERATIVO NO COMPATIBLE
              </h1>
              <p className="text-[11px] text-slate-400">
                SOLO COMPATIBLE CON WINDOWS O LINUX
              </p>
            </div>
          </div>

          <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
            <p>
              Esta aplicación requiere un entorno real de <strong className="text-emerald-400 font-bold">Microsoft Windows</strong> o <strong className="text-cyan-400 font-bold">GNU/Linux</strong>.
            </p>
            <p className="text-yellow-300 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-yellow-300 shrink-0" />
              <span>Directiva estricta: No se permite ningún tipo de simulación o emulación.</span>
            </p>
            <div className="p-3 bg-[#110000] border border-rose-800 text-[11px] space-y-1">
              <div>• Sistema detectado: <span className="text-rose-400 font-bold">{realReport?.software.osName || hostInfo?.platform || 'No compatible'}</span></div>
              <div>• Host Platform: <span className="text-slate-300">{hostInfo?.platform || 'Desconocido'}</span></div>
            </div>
            <p className="text-slate-400 text-[11px]">
              Si no hay una detección de hardware o software real sobre Windows o Linux, la aplicación se detiene y no muestra datos simulados.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 3. Restriction: No Real Hardware Detected (Show Nothing / Empty Guard)
  if (!isRealHardwareDetected) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#000022] text-white font-mono p-6">
        <div className="max-w-lg w-full border-2 border-yellow-400 bg-black p-5 space-y-3 shadow-[0_0_20px_rgba(234,179,8,0.4)]">
          <div className="flex items-center gap-2 border-b border-yellow-500 pb-2">
            <Monitor className="w-6 h-6 text-yellow-400" />
            <h2 className="text-sm font-bold text-yellow-300 uppercase">
              SIN DETECCIÓN DE HARDWARE REAL
            </h2>
          </div>
          <p className="text-xs text-slate-300">
            No se ha detectado hardware físico real o controladores en este sistema. De acuerdo con las instrucciones de ejecución, la aplicación no simula ningún componente y no muestra datos.
          </p>
          <button
            onClick={refreshRealHardwareReport}
            className="px-3 py-1.5 bg-yellow-400 text-black font-bold text-xs hover:bg-yellow-300 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reintentar detección real</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#000033] text-white font-mono overflow-hidden select-none">
      {/* Top Header Navigation */}
      <Header />

      {/* Main App Workspace Layout */}
      <div className="flex-1 flex w-full h-full min-h-0 overflow-hidden gap-1.5 p-1.5 sm:p-2">
        {/* Sidebar Nav */}
        <SidebarNav />

        {/* Main Content Workspace */}
        <main className="flex-1 p-1 sm:p-2 w-full overflow-y-auto min-w-0 h-full relative z-10 bg-[#000022] border-2 border-cyan-400/50">
          <Suspense fallback={<div className="p-4 text-cyan-300 text-sm">Cargando módulo...</div>}>
            {activeTab === 'dashboard' && <SmartCareDashboard />}
            {activeTab === 'drivers' && <DriverSoftwareUpdater />}
            {activeTab === 'registry' && <RegistryCleaner />}
            {activeTab === 'monitor' && <RealTimeMonitor />}
            {activeTab === 'startup' && <StartupOptimizer />}
            {activeTab === 'uninstaller' && <AppUninstaller />}
            {activeTab === 'toolkit' && <SystemToolkit />}
            {activeTab === 'settings' && <SystemSettings />}
          </Suspense>
        </main>
      </div>

      <NotificationToast />
      <OfflineIndicator />
    </div>
  );
};

export default function App() {
  return (
    <SystemProvider>
      <AppContent />
    </SystemProvider>
  );
}

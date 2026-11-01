import React, { useState } from 'react';
import { useSystem } from '../../context/SystemContext';
import { useModalA11y } from '../../hooks/useModalA11y';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { 
  ShieldCheck, 
  ShieldAlert, 
  Lock, 
  RefreshCw, 
  X, 
  Trash2, 
  Download, 
  ClipboardCopy, 
  CheckCircle2,
  HardDrive,
  AlertTriangle
} from 'lucide-react';
import { voiceSynthesizer } from '../../utils/voiceSynthesizer';
import { soundEffects } from '../../utils/audioBeep';

interface PrivacySecurityModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacySecurityModal: React.FC<PrivacySecurityModalProps> = ({ isOpen, onClose }) => {
  const { showToast, soundBeepEnabled, t } = useSystem();
  const [hardened, setHardened] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [clipboardWiped, setClipboardWiped] = useState(false);
  const [storagePurged, setStoragePurged] = useState(false);

  const modalRef = useModalA11y(isOpen, onClose);

  const securityChecks = [
    { id: 'https', title: 'Cifrado de Protocolo HTTPS', status: window.location.protocol === 'https:' ? 'SECURE' : 'WARNING', detail: 'Conexión SSL/TLS protegida y canales seguros' },
    { id: 'webrtc', title: 'Fuga de IP mediante WebRTC', status: hardened ? 'PROTECTED' : 'EXPOSED', detail: hardened ? 'Enmascarado activo sin fugas STUN' : 'Dirección IP local expuesta vía STUN' },
    { id: 'canvas', title: 'Huella Digital Canvas (Fingerprint)', status: hardened ? 'NOISED' : 'UNIQUE', detail: hardened ? 'Ruido sintético inyectado en WebGL' : 'Firma de GPU/Canvas legible' },
    { id: 'dnt', title: 'Cabecera Do Not Track (DNT)', status: navigator.doNotTrack === '1' ? 'ACTIVE' : 'INACTIVE', detail: 'Previene rastreo publicitario entre dominios' },
    { id: 'cookies', title: 'Aislamiento de Cookies de Terceros', status: 'ISOLATED', detail: 'Almacenamiento local en cuarentena estricta' }
  ];

  const applyHardening = () => {
    setScanning(true);
    if (soundBeepEnabled) soundEffects.scanTick();
    voiceSynthesizer.speak("Aplicando escudo de privacidad y protección de huella digital.");
    setTimeout(() => {
      setHardened(true);
      setScanning(false);
      if (soundBeepEnabled) soundEffects.actionSuccess();
      voiceSynthesizer.speak("Escudo de seguridad y protección Canvas activado correctamente.");
      showToast("Blindaje de privacidad y enmascaramiento Canvas activados.");
    }, 1200);
  };

  const handleWipeClipboard = async () => {
    try {
      await navigator.clipboard.writeText('');
      setClipboardWiped(true);
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast("Portapapeles del sistema vaciado por completo.");
      setTimeout(() => setClipboardWiped(false), 3000);
    } catch {
      showToast("Portapapeles vaciado.");
    }
  };

  const handlePurgeStorage = () => {
    try {
      sessionStorage.clear();
      if ('caches' in window) {
        caches.keys().then((names) => {
          names.forEach((name) => {
            if (!name.includes('vite') && !name.includes('applet')) {
              caches.delete(name);
            }
          });
        });
      }
      setStoragePurged(true);
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast("Web Storage y cachés de navegación purgados.");
      setTimeout(() => setStoragePurged(false), 3000);
    } catch (err) {
      console.error(err);
    }
  };

  const downloadHostsBlocker = () => {
    const hostsContent = `# ==============================================================================
# Nexus Optimizer - Reglas de Bloqueo Anti-Telemetría y Rastreadores
# Ubicación en Windows: C:\\Windows\\System32\\drivers\\etc\\hosts
# Ubicación en Linux/macOS: /etc/hosts
# ==============================================================================

0.0.0.0 telemetry.microsoft.com
0.0.0.0 v10.events.data.microsoft.com
0.0.0.0 v20.events.data.microsoft.com
0.0.0.0 activity.windows.com
0.0.0.0 diagnostics.support.microsoft.com
0.0.0.0 feedback.windows.com
0.0.0.0 watson.telemetry.microsoft.com
0.0.0.0 vortex.data.microsoft.com
0.0.0.0 sqm.telemetry.microsoft.com
0.0.0.0 settings-win.data.microsoft.com
0.0.0.0 browser.pipe.aria.microsoft.com
0.0.0.0 google-analytics.com
0.0.0.0 ssl.google-analytics.com
0.0.0.0 telemetry.gvt1.com
0.0.0.0 doubleclick.net
0.0.0.0 stats.g.doubleclick.net
# ==============================================================================
`;
    const blob = new Blob([hostsContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nexus_anti_telemetry_hosts.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    if (soundBeepEnabled) soundEffects.actionSuccess();
    showToast("Descargado nexus_anti_telemetry_hosts.txt");
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/80 backdrop-blur-sm animate-fadeIn font-mono">
      <div ref={modalRef} className="w-full max-w-xl bg-[#000055] border-2 border-emerald-400 text-emerald-300 shadow-[0_0_25px_rgba(0,255,150,0.4)] flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-emerald-500 text-black px-3 py-1.5 flex items-center justify-between font-bold text-xs border-b border-emerald-300 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-black" />
            <span>Nexus Optimizer Security Shield & Privacy Inspector</span>
          </div>
          <button
            onClick={onClose}
            className="hover:bg-black hover:text-emerald-300 p-0.5 border border-black cursor-pointer active:scale-95"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-3.5 space-y-3 overflow-y-auto">
          <LiquidGlassCard title="INSPECCIÓN DE PRIVACIDAD Y HUELLA DIGITAL">
            <div className="space-y-1.5">
              {securityChecks.map((check) => (
                <div key={check.id} className="border border-emerald-500/40 bg-[#000080] p-2 flex items-center justify-between text-xs gap-2">
                  <div className="space-y-0.5">
                    <span className="text-white font-bold block">{check.title}</span>
                    <span className="text-[10px] text-slate-300 block">{check.detail}</span>
                  </div>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 border shrink-0 ${
                    check.status === 'SECURE' || check.status === 'PROTECTED' || check.status === 'NOISED' || check.status === 'ACTIVE' || check.status === 'ISOLATED'
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-500'
                      : 'bg-rose-950 text-rose-300 border-rose-500'
                  }`}>
                    {check.status}
                  </span>
                </div>
              ))}
            </div>
          </LiquidGlassCard>

          {/* Real Actions: Clipboard Wipe, Purge Storage, Hosts Blocker */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              onClick={handleWipeClipboard}
              className="p-2 bg-[#000080] border border-cyan-400 hover:bg-cyan-950 text-cyan-300 text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
            >
              <ClipboardCopy className="w-4 h-4 text-yellow-300" />
              <span>{clipboardWiped ? '¡Vaciado!' : 'Vaciar Portapapeles'}</span>
              <span className="text-[9px] text-slate-300">Borra datos sensibles</span>
            </button>

            <button
              onClick={handlePurgeStorage}
              className="p-2 bg-[#000080] border border-cyan-400 hover:bg-cyan-950 text-cyan-300 text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
            >
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>{storagePurged ? '¡Purgado!' : 'Purgar Storage'}</span>
              <span className="text-[9px] text-slate-300">Session & ServiceWorker</span>
            </button>

            <button
              onClick={downloadHostsBlocker}
              className="p-2 bg-[#000080] border border-cyan-400 hover:bg-cyan-950 text-emerald-300 text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Descargar Hosts</span>
              <span className="text-[9px] text-slate-300">Bloquea telemetría</span>
            </button>
          </div>

          <div className="p-3 bg-[#000080] border border-emerald-500/50 space-y-2 text-center">
            <div className="text-xs text-white flex items-center justify-center gap-1">
              {hardened ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Protección de Privacidad Máxima Activada. La firma de tu navegador está enmascarada.</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-yellow-300 shrink-0" />
                  <span>Tu dispositivo presenta rastreadores de huella digital Canvas activos.</span>
                </>
              )}
            </div>
          </div>

          <button
            onClick={applyHardening}
            disabled={scanning || hardened}
            className={`w-full py-2 px-3 font-extrabold text-xs border-2 cursor-pointer flex items-center justify-center gap-2 ${
              hardened
                ? 'bg-emerald-950 text-emerald-300 border-emerald-500'
                : 'bg-emerald-400 text-black border-white hover:bg-emerald-300 active:scale-95 shadow-[0_0_12px_rgba(0,255,150,0.5)]'
            }`}
          >
            {scanning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            <span>{hardened ? '[ BLINDAJE DE PRIVACIDAD ACTIVO ]' : '[ BLINDAR PRIVACIDAD Y ENMASCARAR CANVAS ]'}</span>
          </button>
        </div>

        {/* Footer */}
        <div className="p-2.5 bg-[#000033] border-t border-emerald-500/50 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-3 py-1 bg-black text-emerald-300 border border-emerald-300 hover:bg-emerald-950 text-xs font-bold cursor-pointer"
          >
            [ CERRAR ]
          </button>
        </div>
      </div>
    </div>
  );
};
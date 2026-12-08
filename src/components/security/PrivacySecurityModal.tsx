import React, { useState, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { useModalA11y } from '../../hooks/useModalA11y';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import {
  ShieldCheck,
  X,
  Trash2,
  Download,
  ClipboardCopy,
  CheckCircle2,
  Info,
  AlertTriangle
} from 'lucide-react';
import { soundEffects } from '../../utils/audioBeep';

interface PrivacySecurityModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type CheckTone = 'good' | 'bad' | 'neutral';

interface SecurityCheck {
  id: string;
  title: string;
  status: string;
  detail: string;
  tone: CheckTone;
}

interface WebRtcReading {
  state: 'checking' | 'exposed' | 'clean' | 'unavailable';
  ips: string[];
  detail: string;
}

interface CanvasReading {
  state: 'checking' | 'stable' | 'unstable' | 'unavailable';
  hash: string;
  detail: string;
}

const toneClass: Record<CheckTone, string> = {
  good: 'bg-emerald-950 text-emerald-300 border-emerald-500',
  bad: 'bg-rose-950 text-rose-300 border-rose-500',
  neutral: 'bg-yellow-950 text-yellow-200 border-yellow-500'
};

/** FNV-1a over the canvas pixels: a stable, comparable fingerprint hash. */
function hashPixels(data: Uint8ClampedArray): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < data.length; i += 1) {
    hash ^= data[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function readCanvasFingerprint(): CanvasReading {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 40;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { state: 'unavailable', hash: '', detail: 'El navegador no expuso un contexto 2D.' };
    }

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#000040';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#00ffff';
      ctx.font = '14px monospace';
      ctx.fillText('Nexus fingerprint 123', 4, 18);
      const gradient = ctx.createLinearGradient(0, 0, canvas.width, 0);
      gradient.addColorStop(0, '#ff0055');
      gradient.addColorStop(1, '#00ff88');
      ctx.fillStyle = gradient;
      ctx.fillRect(4, 24, 210, 10);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    };

    const first = draw();
    const second = draw();
    const stable = first.length === second.length && first.every((value, index) => value === second[index]);

    return {
      state: stable ? 'stable' : 'unstable',
      hash: hashPixels(first),
      detail: stable
        ? `Firma legible y estable (${hashPixels(first)}); cualquier página puede leerla.`
        : 'La firma cambió entre dos lecturas: el navegador la altera.'
    };
  } catch {
    return {
      state: 'unavailable',
      hash: '',
      detail: 'El navegador bloqueó la lectura de píxeles (protección de fingerprint).'
    };
  }
}

export const PrivacySecurityModal: React.FC<PrivacySecurityModalProps> = ({ isOpen, onClose }) => {
  const { showToast, soundBeepEnabled } = useSystem();
  const [clipboardWiped, setClipboardWiped] = useState(false);
  const [storagePurged, setStoragePurged] = useState(false);
  const [webRtc, setWebRtc] = useState<WebRtcReading>({
    state: 'checking',
    ips: [],
    detail: 'Analizando candidatos ICE…'
  });
  const [canvasReading, setCanvasReading] = useState<CanvasReading>({
    state: 'checking',
    hash: '',
    detail: 'Dibujando y hasheando la firma…'
  });

  const modalRef = useModalA11y(isOpen, onClose);

  // Real WebRTC leak probe: gather ICE candidates and read the addresses they expose.
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    setWebRtc({ state: 'checking', ips: [], detail: 'Analizando candidatos ICE…' });
    setCanvasReading({ state: 'checking', hash: '', detail: 'Dibujando y hasheando la firma…' });
    setCanvasReading(readCanvasFingerprint());

    if (typeof RTCPeerConnection === 'undefined') {
      setWebRtc({
        state: 'unavailable',
        ips: [],
        detail: 'Este navegador no expone RTCPeerConnection.'
      });
      return;
    }

    const ips = new Set<string>();
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    let finished = false;

    const finish = () => {
      if (finished || cancelled) return;
      finished = true;
      pc.close();
      const list = [...ips];
      if (list.length > 0) {
        setWebRtc({
          state: 'exposed',
          ips: list,
          detail: `Los candidatos ICE exponen ${list.join(', ')}.`
        });
      } else {
        setWebRtc({
          state: 'clean',
          ips: [],
          detail: 'Sin direcciones IP visibles en los candidatos ICE (mDNS o sin candidatos).'
        });
      }
    };

    pc.onicecandidate = (event) => {
      const candidate = event.candidate?.candidate;
      if (!candidate) {
        finish();
        return;
      }
      const ipv4 = candidate.match(/(?:\d{1,3}\.){3}\d{1,3}/);
      if (ipv4) ips.add(ipv4[0]);
    };

    pc.createDataChannel('nexus-probe');
    pc.createOffer()
      .then((offer) => pc.setLocalDescription(offer))
      .catch(() => {
        if (!cancelled) {
          setWebRtc({
            state: 'unavailable',
            ips: [],
            detail: 'No se pudo iniciar la negociación ICE.'
          });
        }
      });

    const timer = setTimeout(finish, 3500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      pc.close();
    };
  }, [isOpen]);

  const wipeClipboard = async () => {
    try {
      await navigator.clipboard.writeText('');
      setClipboardWiped(true);
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast('Portapapeles vaciado.');
      setTimeout(() => setClipboardWiped(false), 3000);
    } catch {
      showToast('No se pudo vaciar el portapapeles: el navegador denegó el acceso.');
    }
  };

  const purgeStorage = () => {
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
      showToast('Web Storage y cachés de navegación purgados.');
      setTimeout(() => setStoragePurged(false), 3000);
    } catch (err) {
      console.error(err);
    }
  };

  const downloadHostsBlocker = () => {
    const hostsContent = `# ==============================================================================
# Nexus Optimizer - Reglas de Bloqueo Anti-Telemetría y Rastreadores
# Ubicación en Windows: C:\\\\Windows\\\\System32\\\\drivers\\\\etc\\\\hosts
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
    showToast('Descargado nexus_anti_telemetry_hosts.txt');
  };

  if (!isOpen) return null;

  const webRtcStatus =
    webRtc.state === 'checking'
      ? 'ANALIZANDO'
      : webRtc.state === 'exposed'
        ? 'IP VISIBLE'
        : webRtc.state === 'clean'
          ? 'SIN FUGA'
          : 'NO VERIFICABLE';

  const canvasStatus =
    canvasReading.state === 'checking'
      ? 'ANALIZANDO'
      : canvasReading.state === 'stable'
        ? 'FIRMA ESTABLE'
        : canvasReading.state === 'unstable'
          ? 'FIRMA CAMBIANTE'
          : 'NO VERIFICABLE';

  const checks: SecurityCheck[] = [
    {
      id: 'https',
      title: 'Cifrado de Protocolo HTTPS',
      status: window.location.protocol === 'https:' ? 'HTTPS' : window.location.protocol === 'http:' ? 'HTTP' : 'APP LOCAL',
      detail:
        window.location.protocol === 'https:'
          ? 'La página se sirve por TLS.'
          : 'La página no viaja por HTTPS; en la app empaquetada el contenido es local.',
      tone: window.location.protocol === 'https:' ? 'good' : 'neutral'
    },
    {
      id: 'webrtc',
      title: 'Fuga de IP mediante WebRTC',
      status: webRtcStatus,
      detail: webRtc.detail,
      tone: webRtc.state === 'exposed' ? 'bad' : webRtc.state === 'clean' ? 'good' : 'neutral'
    },
    {
      id: 'canvas',
      title: 'Huella Digital Canvas (Fingerprint)',
      status: canvasStatus,
      detail: canvasReading.detail,
      tone: canvasReading.state === 'stable' ? 'bad' : canvasReading.state === 'unstable' ? 'good' : 'neutral'
    },
    {
      id: 'dnt',
      title: 'Cabecera Do Not Track (DNT)',
      status: navigator.doNotTrack === '1' ? 'ACTIVA' : 'INACTIVA',
      detail:
        navigator.doNotTrack === '1'
          ? 'El navegador pide no ser rastreado; los sitios pueden ignorarlo.'
          : 'El navegador no envía la cabecera DNT.',
      tone: navigator.doNotTrack === '1' ? 'good' : 'neutral'
    },
    {
      id: 'cookies',
      title: 'Aislamiento de Cookies de Terceros',
      status: 'NO VERIFICABLE',
      detail: 'Una página no puede inspeccionar el aislamiento de cookies del navegador.',
      tone: 'neutral'
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/80 backdrop-blur-sm animate-fadeIn font-mono">
      <div ref={modalRef} className="w-full max-w-xl bg-[var(--panel-btn)] border-2 border-emerald-400 text-emerald-300 shadow-[0_0_25px_rgba(0,255,150,0.4)] flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-emerald-500 text-black px-3 py-1.5 flex items-center justify-between font-bold text-xs border-b border-emerald-300 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-black" />
            <span>Nexus Optimizer Security Shield & Privacy Inspector</span>
          </div>
          <button
            onClick={onClose}
            className="hover:bg-[var(--chrome)] hover:text-emerald-300 p-0.5 border border-black cursor-pointer active:scale-95"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-3.5 space-y-3 overflow-y-auto">
          <LiquidGlassCard title="INSPECCIÓN DE PRIVACIDAD Y HUELLA DIGITAL">
            <div className="space-y-1.5">
              {checks.map((check) => (
                <div key={check.id} className="border border-emerald-500/40 bg-[var(--panel-bar)] p-2 flex items-center justify-between text-xs gap-2">
                  <div className="space-y-0.5">
                    <span className="text-white font-bold block">{check.title}</span>
                    <span className="text-[10px] text-slate-300 block">{check.detail}</span>
                  </div>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 border shrink-0 ${toneClass[check.tone]}`}>
                    {check.status}
                  </span>
                </div>
              ))}
            </div>
          </LiquidGlassCard>

          {/* Real Actions: Clipboard Wipe, Purge Storage, Hosts Blocker */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              onClick={wipeClipboard}
              className="p-2 bg-[var(--panel-bar)] border border-cyan-400 hover:bg-cyan-950 text-cyan-300 text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
            >
              <ClipboardCopy className="w-4 h-4 text-yellow-300" />
              <span>{clipboardWiped ? '¡Vaciado!' : 'Vaciar Portapapeles'}</span>
              <span className="text-[9px] text-slate-300">Borra datos sensibles</span>
            </button>

            <button
              onClick={purgeStorage}
              className="p-2 bg-[var(--panel-bar)] border border-cyan-400 hover:bg-cyan-950 text-cyan-300 text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
            >
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>{storagePurged ? '¡Purgado!' : 'Purgar Storage'}</span>
              <span className="text-[9px] text-slate-300">Session & ServiceWorker</span>
            </button>

            <button
              onClick={downloadHostsBlocker}
              className="p-2 bg-[var(--panel-bar)] border border-cyan-400 hover:bg-cyan-950 text-emerald-300 text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Descargar Hosts</span>
              <span className="text-[9px] text-slate-300">Bloquea telemetría</span>
            </button>
          </div>

          <div className="p-3 bg-[var(--panel-bar)] border border-emerald-500/50 space-y-2 text-center">
            <div className="text-xs text-white flex items-start justify-center gap-1 text-left">
              {webRtc.state === 'clean' && canvasReading.state === 'unstable' ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Las sondas no encontraron una IP expuesta ni una firma Canvas estable.</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-yellow-300 shrink-0" />
                  <span>El navegador expone datos de huella digital; una página no puede enmascararlos.</span>
                </>
              )}
            </div>
            <div className="text-[10px] text-slate-300 flex items-start gap-1.5 text-left border-t border-emerald-500/30 pt-2">
              <Info className="w-3.5 h-3.5 text-cyan-300 shrink-0 mt-0.5" />
              <span>
                El blindaje de fingerprint (ruido en Canvas, WebRTC o cabeceras) solo lo puede aplicar el
                navegador o una extensión antes de cargar la página. Para bloquear telemetría del sistema,
                usá el archivo hosts descargable; para datos locales, vaciá portapapeles o purgá storage.
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-2.5 bg-[var(--panel-soft)] border-t border-emerald-500/50 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-3 py-1 bg-[var(--chrome)] text-emerald-300 border border-emerald-300 hover:bg-emerald-950 text-xs font-bold cursor-pointer"
          >
            [ CERRAR ]
          </button>
        </div>
      </div>
    </div>
  );
};

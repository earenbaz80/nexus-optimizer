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

type WebRtcReason = 'checking' | 'unsupported' | 'offer-failed' | 'exposed' | 'clean';

interface WebRtcReading {
  reason: WebRtcReason;
  ips: string[];
}

type CanvasReason = 'checking' | 'no-context' | 'blocked' | 'stable' | 'unstable';

interface CanvasReading {
  reason: CanvasReason;
  hash: string;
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
      return { reason: 'no-context', hash: '' };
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
      reason: stable ? 'stable' : 'unstable',
      hash: hashPixels(first)
    };
  } catch {
    return { reason: 'blocked', hash: '' };
  }
}

export const PrivacySecurityModal: React.FC<PrivacySecurityModalProps> = ({ isOpen, onClose }) => {
  const { showToast, soundBeepEnabled, t } = useSystem();
  const [clipboardWiped, setClipboardWiped] = useState(false);
  const [storagePurged, setStoragePurged] = useState(false);
  const [webRtc, setWebRtc] = useState<WebRtcReading>({
    reason: 'checking',
    ips: []
  });
  const [canvasReading, setCanvasReading] = useState<CanvasReading>({
    reason: 'checking',
    hash: ''
  });

  const modalRef = useModalA11y(isOpen, onClose);

  // Real WebRTC leak probe: gather ICE candidates and read the addresses they expose.
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    setWebRtc({ reason: 'checking', ips: [] });
    setCanvasReading({ reason: 'checking', hash: '' });
    setCanvasReading(readCanvasFingerprint());

    if (typeof RTCPeerConnection === 'undefined') {
      setWebRtc({
        reason: 'unsupported',
        ips: []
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
          reason: 'exposed',
          ips: list
        });
      } else {
        setWebRtc({
          reason: 'clean',
          ips: []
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
            reason: 'offer-failed',
            ips: []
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
      showToast(t('privToastClipboardWiped'));
      setTimeout(() => setClipboardWiped(false), 3000);
    } catch {
      showToast(t('privToastClipboardWipedFail'));
    }
  };

  // Waits for every cache delete before it reports a result.
  const purgeStorage = async () => {
    try {
      sessionStorage.clear();
      if ('caches' in window) {
        const names = await caches.keys();
        const targets = names.filter((name) => !name.includes('vite') && !name.includes('applet'));
        const deleted = await Promise.all(targets.map((name) => caches.delete(name)));
        if (!deleted.every(Boolean)) {
          showToast(t('privToastStorageFailed'));
          return;
        }
      }
      setStoragePurged(true);
      if (soundBeepEnabled) soundEffects.actionSuccess();
      showToast(t('privToastStoragePurged'));
      setTimeout(() => setStoragePurged(false), 3000);
    } catch (err) {
      console.error(err);
      showToast(t('privToastStorageFailed'));
    }
  };

  const downloadHostsBlocker = () => {
    const hostsContent = `# ==============================================================================
# ${t('hostsFileTitle')}
# ${t('hostsFileWindowsPath')}
# ${t('hostsFileUnixPath')}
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
    showToast(t('privToastHostsDownloaded'));
  };

  if (!isOpen) return null;

  const canvasDetail =
    canvasReading.reason === 'no-context'
      ? t('privCanvasNoContext')
      : canvasReading.reason === 'blocked'
        ? t('privCanvasBlocked')
        : canvasReading.reason === 'stable'
          ? t('privCheckCanvasUnique').replace('{hash}', canvasReading.hash)
          : canvasReading.reason === 'unstable'
            ? t('privCheckCanvasNoised')
            : t('privCanvasChecking');

  const webRtcDetail =
    webRtc.reason === 'checking'
      ? t('privWebrtcChecking')
      : webRtc.reason === 'unsupported'
        ? t('privWebrtcUnsupported')
        : webRtc.reason === 'offer-failed'
          ? t('privWebrtcOfferFailed')
          : webRtc.reason === 'exposed'
            ? t('privCheckWebrtcExposed').replace('{ips}', webRtc.ips.join(', '))
            : t('privCheckWebrtcProtected');

  const webRtcStatus =
    webRtc.reason === 'checking'
      ? t('privStatusChecking')
      : webRtc.reason === 'exposed'
        ? t('privStatusIpVisible')
        : webRtc.reason === 'clean'
          ? t('privStatusNoLeak')
          : t('privStatusUnavailable');

  const canvasStatus =
    canvasReading.reason === 'checking'
      ? t('privStatusChecking')
      : canvasReading.reason === 'stable'
        ? t('privStatusStable')
        : canvasReading.reason === 'unstable'
          ? t('privStatusChanging')
          : t('privStatusUnavailable');

  const httpsReady = window.location.protocol === 'https:';

  const checks: SecurityCheck[] = [
    {
      id: 'https',
      title: t('privCheckHttpsTitle'),
      status: httpsReady
        ? t('privStatusHttps')
        : window.location.protocol === 'http:'
          ? t('privStatusHttp')
          : t('privStatusAppLocal'),
      detail: httpsReady ? t('privCheckHttpsDetail') : t('privCheckHttpsDetailPlain'),
      tone: httpsReady ? 'good' : 'neutral'
    },
    {
      id: 'webrtc',
      title: t('privCheckWebrtcTitle'),
      status: webRtcStatus,
      detail: webRtcDetail,
      tone: webRtc.reason === 'exposed' ? 'bad' : webRtc.reason === 'clean' ? 'good' : 'neutral'
    },
    {
      id: 'canvas',
      title: t('privCheckCanvasTitle'),
      status: canvasStatus,
      detail: canvasDetail,
      tone: canvasReading.reason === 'stable' ? 'bad' : canvasReading.reason === 'unstable' ? 'good' : 'neutral'
    },
    {
      id: 'dnt',
      title: t('privCheckDntTitle'),
      status: navigator.doNotTrack === '1' ? t('privStatusDntActive') : t('privStatusDntInactive'),
      detail: navigator.doNotTrack === '1' ? t('privCheckDntDetail') : t('privCheckDntDetailMissing'),
      tone: navigator.doNotTrack === '1' ? 'good' : 'neutral'
    },
    {
      id: 'cookies',
      title: t('privCheckCookiesTitle'),
      status: t('privStatusUnavailable'),
      detail: t('privCheckCookiesDetail'),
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
            <span>{t('privModalTitle')}</span>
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
          <LiquidGlassCard title={t('privCardTitle')}>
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
              <span>{clipboardWiped ? t('privClipboardWiped') : t('privClipboardWipe')}</span>
              <span className="text-[9px] text-slate-300">{t('privClipboardSubtitle')}</span>
            </button>

            <button
              onClick={purgeStorage}
              className="p-2 bg-[var(--panel-bar)] border border-cyan-400 hover:bg-cyan-950 text-cyan-300 text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
            >
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>{storagePurged ? t('privStoragePurged') : t('privStoragePurge')}</span>
              <span className="text-[9px] text-slate-300">{t('privStorageSubtitle')}</span>
            </button>

            <button
              onClick={downloadHostsBlocker}
              className="p-2 bg-[var(--panel-bar)] border border-cyan-400 hover:bg-cyan-950 text-emerald-300 text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 text-center"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>{t('privHostsDownload')}</span>
              <span className="text-[9px] text-slate-300">{t('privHostsSubtitle')}</span>
            </button>
          </div>

          <div className="p-3 bg-[var(--panel-bar)] border border-emerald-500/50 space-y-2 text-center">
            <div className="text-xs text-white flex items-start justify-center gap-1 text-left">
              {webRtc.reason === 'clean' && canvasReading.reason === 'unstable' ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{t('privHardenedStatus')}</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-yellow-300 shrink-0" />
                  <span>{t('privExposedStatus')}</span>
                </>
              )}
            </div>
            <div className="text-[10px] text-slate-300 flex items-start gap-1.5 text-left border-t border-emerald-500/30 pt-2">
              <Info className="w-3.5 h-3.5 text-cyan-300 shrink-0 mt-0.5" />
              <span>{t('privInfoParagraph')}</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-2.5 bg-[var(--panel-soft)] border-t border-emerald-500/50 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-3 py-1 bg-[var(--chrome)] text-emerald-300 border border-emerald-300 hover:bg-emerald-950 text-xs font-bold cursor-pointer"
          >
            {t('privClose')}
          </button>
        </div>
      </div>
    </div>
  );
};

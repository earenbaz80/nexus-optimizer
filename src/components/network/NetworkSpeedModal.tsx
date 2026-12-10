import React, { useState, useEffect, useRef } from 'react';
import { useSystem } from '../../context/SystemContext';
import { useModalA11y } from '../../hooks/useModalA11y';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { DosProgressBar } from '../common/DosProgressBar';
import { 
  Wifi, 
  Activity, 
  Globe, 
  RefreshCw, 
  X, 
  Zap, 
  Layers,
  Award,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { soundEffects } from '../../utils/audioBeep';
import { voiceSynthesizer } from '../../utils/voiceSynthesizer';
import { measureRealPing } from '../../utils/realSystemEngine';

interface NetworkSpeedModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NetworkSpeedModal: React.FC<NetworkSpeedModalProps> = ({ isOpen, onClose }) => {
  const { realReport, t, soundBeepEnabled } = useSystem();
  const modalRef = useModalA11y(isOpen, onClose);
  const [testing, setTesting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<'idle' | 'pingIdle' | 'loadBurst' | 'completed'>('idle');
  
  const [idlePingMs, setIdlePingMs] = useState<number | null>(null);
  const [loadedPingMs, setLoadedPingMs] = useState<number | null>(null);
  const [jitterMs, setJitterMs] = useState<number | null>(null);
  const [bufferbloatGrade, setBufferbloatGrade] = useState<'A+' | 'A' | 'B' | 'C' | 'D' | null>(null);
  const [packetLossPct, setPacketLossPct] = useState<number | null>(null);
  const [latencyHistory, setLatencyHistory] = useState<number[]>([]);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Render network oscilloscope canvas wave
  useEffect(() => {
    if (!isOpen || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let step = 0;

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#000028';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Grid lines (retro green phosphor oscilloscope)
      ctx.strokeStyle = '#00aaaa20';
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 25) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 15) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }

      // Draw Center Axis
      ctx.strokeStyle = '#00aaaa44';
      ctx.beginPath();
      ctx.moveTo(0, canvas.height / 2);
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();

      // Draw Ping & Jitter Trace
      ctx.beginPath();
      ctx.strokeStyle = '#00ffcc';
      ctx.lineWidth = 2;

      // Only measured samples: an empty history draws no trace.
      const points = latencyHistory;
      const sliceWidth = canvas.width / (points.length - 1 || 1);

      if (points.length > 1) points.forEach((val, idx) => {
        const x = idx * sliceWidth;
        const baseline = (val / 120) * canvas.height;
        const normalizedY = canvas.height - Math.max(8, Math.min(canvas.height - 8, baseline + Math.sin(step + idx) * 3));
        if (idx === 0) {
          ctx.moveTo(x, normalizedY);
        } else {
          ctx.lineTo(x, normalizedY);
        }
              });
      if (points.length > 1) ctx.stroke();

      // Sweep glow
      step += 0.08;
      animId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [isOpen, latencyHistory]);

  const runNetworkBenchmark = async () => {
    setTesting(true);
    setProgress(0);
    setStage('pingIdle');
    if (soundBeepEnabled) soundEffects.scanTick();
    voiceSynthesizer.speak(t('netTestStartSpeech'));

    const endpoints = [
      'https://www.cloudflare.com/cdn-cgi/trace',
      'https://dns.google/resolve?name=example.com',
      'https://www.cloudflare.com/cdn-cgi/trace'
    ];

    // Phase 1: measure idle ping with the samples that really answered.
    const idlePings: number[] = [];
    let attempts = 0;
    let lostPackets = 0;

    for (let i = 1; i <= 6; i++) {
      const url = `${endpoints[i % endpoints.length]}?_t=${Date.now()}_${i}`;
      const start = performance.now();
      attempts += 1;
      try {
        await fetch(url, { mode: 'no-cors', cache: 'no-store' });
        const latency = Math.round(performance.now() - start);
        idlePings.push(Math.max(0, Math.min(250, latency)));
      } catch {
        lostPackets += 1;
        // The host ping is a real fallback. If it also fails, the sample is lost:
        // no opening latency is invented.
        const fallback = await measureRealPing();
        if (fallback.latencyMs !== null) idlePings.push(fallback.latencyMs);
      }
      setLatencyHistory([...idlePings]);
      setProgress(i * 8);
      await new Promise(r => setTimeout(r, 120));
    }

    const avgIdle =
      idlePings.length > 0
        ? Math.round(idlePings.reduce((a, b) => a + b, 0) / idlePings.length)
        : null;
    const calculatedJitter =
      idlePings.length > 0 ? Math.round(Math.abs(Math.max(...idlePings) - Math.min(...idlePings)) / 2) : null;
    setIdlePingMs(avgIdle);
    setJitterMs(calculatedJitter);

    // Phase 2: measure loaded ping while one CDN request runs in parallel. A
    // single fetch is not a saturated link, so the grade is read as a hint.
    setStage('loadBurst');
    const loadedPings: number[] = [];

    const backgroundFetch = fetch('https://www.cloudflare.com/cdn-cgi/trace', { mode: 'no-cors', cache: 'no-store' }).catch(() => {});

    for (let i = 1; i <= 6; i++) {
      const start = performance.now();
      attempts += 1;
      try {
        await fetch(`https://dns.google/resolve?name=test${i}.org&_t=${Date.now()}_${i}`, { mode: 'no-cors', cache: 'no-store' });
        const latency = Math.round(performance.now() - start);
        loadedPings.push(Math.max(0, Math.min(300, latency)));
      } catch {
        lostPackets += 1;
        const fallback = await measureRealPing();
        if (fallback.latencyMs !== null) loadedPings.push(fallback.latencyMs);
      }
      setLatencyHistory([...idlePings, ...loadedPings]);
      setProgress(50 + i * 8);
      await new Promise(r => setTimeout(r, 140));
    }

    await backgroundFetch;

    const avgLoaded =
      loadedPings.length > 0
        ? Math.round(loadedPings.reduce((a, b) => a + b, 0) / loadedPings.length)
        : null;
    setLoadedPingMs(avgLoaded);

    // Phase 3: grade only when both averages exist.
    const delta =
      avgLoaded !== null && avgIdle !== null ? Math.max(0, avgLoaded - avgIdle) : null;
    let grade: 'A+' | 'A' | 'B' | 'C' | 'D' | null = null;
    if (delta !== null) {
      if (delta <= 5) grade = 'A+';
      else if (delta <= 18) grade = 'A';
      else if (delta <= 40) grade = 'B';
      else if (delta <= 75) grade = 'C';
      else grade = 'D';
    }

    setBufferbloatGrade(grade);
    setPacketLossPct(attempts > 0 ? Math.round((lostPackets / attempts) * 100) : null);

    setProgress(100);
    setStage('completed');
    setTesting(false);
    if (soundBeepEnabled) soundEffects.actionSuccess();
    if (grade !== null && avgIdle !== null) {
      voiceSynthesizer.speak(
        t('netTestDoneSpeech').replace('{grade}', grade).replace('{ms}', String(avgIdle))
      );
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div ref={modalRef} className="w-full max-w-2xl bg-[var(--panel-deep)] border-2 border-cyan-400 text-cyan-300 font-mono shadow-[0_0_25px_rgba(0,255,255,0.4)]">
        {/* Header */}
        <div className="bg-[var(--table-head)] text-black px-3 py-1.5 flex items-center justify-between font-bold text-xs border-b border-cyan-300">
          <div className="flex items-center gap-2">
            <Wifi className="w-4 h-4 text-black" />
            <span>{t('networkQualityTitle')}</span>
          </div>
          <button
            onClick={onClose}
            className="hover:bg-[var(--chrome)] hover:text-cyan-300 p-0.5 border border-black cursor-pointer"
            aria-label={t('netCloseModal')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-3.5 space-y-3 max-h-[85vh] overflow-y-auto">
          {/* Real-time Oscilloscope Canvas */}
          <LiquidGlassCard title={t('netScopeTitle')}>
            <div className="space-y-2">
              <canvas
                ref={canvasRef}
                width={560}
                height={100}
                className="w-full h-24 border border-cyan-500/50 bg-[var(--panel-softest)] rounded-none"
              />
              <div className="flex justify-between text-[11px] text-slate-300">
                <span>{t('netConnectionType')} <strong className="text-yellow-300">{realReport?.hardware?.connectionTypeDetected ? realReport.hardware.connectionType : t('measurementUnavailable')}</strong></span>
                <span>{t('netLinkSpeed')} <strong className="text-emerald-300">{realReport?.hardware?.downlinkSpeedDetected ? `${realReport.hardware.downlinkSpeedMbps} Mbps` : t('measurementUnavailable')}</strong></span>
                <span>{t('netRttBase')} <strong className="text-cyan-300">{realReport?.hardware?.rttDetected ? `${realReport.hardware.rttLatencyMs} ms` : t('measurementUnavailable')}</strong></span>
              </div>
            </div>
          </LiquidGlassCard>

          {/* Test Controls & Progress Bar */}
          <LiquidGlassCard className="p-3 space-y-2">
            {testing && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-bold text-yellow-300">
                  <span className="flex items-center gap-1.5">
                    {stage === 'pingIdle' && (
                      <>
                        <Zap className="w-3.5 h-3.5 text-yellow-300 fill-current" />
                        <span>{t('netStageIdle')}</span>
                      </>
                    )}
                    {stage === 'loadBurst' && (
                      <>
                        <Activity className="w-3.5 h-3.5 text-cyan-300 animate-pulse" />
                        <span>{t('netStageLoad')}</span>
                      </>
                    )}
                  </span>
                  <span className="font-orbitron">{progress}%</span>
                </div>
                <DosProgressBar value={progress} color="cyan" />
              </div>
            )}

            <div className="flex justify-center pt-1">
              <button
                onClick={runNetworkBenchmark}
                disabled={testing}
                className="px-5 py-2 bg-yellow-300 text-black font-extrabold text-xs border border-white hover:bg-yellow-200 active:scale-95 cursor-pointer disabled:opacity-50 flex items-center gap-2"
              >
                <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} />
                <span>{testing ? t('netTestRunning') : t('netTestStart')}</span>
              </button>
            </div>
          </LiquidGlassCard>

          {/* Bufferbloat Grade Card */}
          <div className="border border-cyan-500/50 bg-[var(--panel-btn-hover)] p-2.5 flex items-center justify-between gap-3 flex-wrap">
            <div className="space-y-0.5">
              <span className="text-xs font-bold text-yellow-300 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-yellow-300" />
                <span>{t('bufferbloatGrade')}:</span>
              </span>
              <p className="text-[10px] text-slate-300">
                {t('bufferbloatDesc')}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className={`text-2xl font-black px-3 py-1 border ${
                bufferbloatGrade === null
                  ? 'bg-slate-900 text-slate-300 border-slate-500'
                  : bufferbloatGrade === 'A+' || bufferbloatGrade === 'A'
                  ? 'bg-emerald-950 text-emerald-300 border-emerald-400'
                  : bufferbloatGrade === 'B'
                  ? 'bg-cyan-950 text-cyan-300 border-cyan-400'
                  : 'bg-rose-950 text-rose-300 border-rose-400'
              }`}>
                {bufferbloatGrade ?? '----'}
              </span>
              <span className="text-[10px] text-slate-200">
                {bufferbloatGrade === null && t('netNotTested')}
                {bufferbloatGrade === 'A+' && t('bufferbloatGradeA')}
                {bufferbloatGrade === 'A' && t('bufferbloatGradeA')}
                {bufferbloatGrade === 'B' && t('bufferbloatGradeB')}
                {bufferbloatGrade === 'C' && t('bufferbloatGradeC')}
                {bufferbloatGrade === 'D' && t('bufferbloatGradeD')}
              </span>
            </div>
          </div>

          {/* Results Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 text-center">
              <span className="text-[10px] text-slate-300 block">{t('pingIdle')}</span>
              <span className="text-xl font-bold text-yellow-300 block">
                {idlePingMs !== null ? `${idlePingMs} ms` : '----'}
              </span>
              <span className="text-[9px] text-cyan-300">
                {idlePingMs !== null ? (idlePingMs < 30 ? t('netExcellent') : t('netAcceptable')) : t('netNotTested')}
              </span>
            </div>

            <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 text-center">
              <span className="text-[10px] text-slate-300 block">{t('pingLoaded')}</span>
              <span className="text-xl font-bold text-cyan-300 block">
                {loadedPingMs !== null ? `${loadedPingMs} ms` : '----'}
              </span>
              <span className="text-[9px] text-emerald-300">
                {loadedPingMs !== null
                  ? t('netLoadedDelta').replace('{value}', String(Math.max(0, loadedPingMs - (idlePingMs ?? 0))))
                  : t('netNotTested')}
              </span>
            </div>

            <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 text-center">
              <span className="text-[10px] text-slate-300 block">{t('netJitterLabel')}</span>
              <span className="text-xl font-bold text-emerald-300 block">
                {jitterMs !== null ? `±${jitterMs} ms` : '----'}
              </span>
              <span className="text-[9px] text-yellow-300">
                {jitterMs !== null ? (jitterMs < 6 ? t('netStabilityPro') : t('netFluctuation')) : t('netNotTested')}
              </span>
            </div>

            <div className="border border-cyan-500/50 bg-[var(--panel-bar)] p-2 space-y-1 text-center">
              <span className="text-[10px] text-slate-300 block">{t('packetLoss')}</span>
              <span className="text-xl font-bold text-white block">
                {packetLossPct !== null ? `${packetLossPct}%` : '----'}
              </span>
              <span className="text-[9px] text-cyan-300">
                {packetLossPct === null
                  ? t('netNotTested')
                  : packetLossPct === 0
                  ? t('netNoLoss')
                  : t('netTcpRetries')}
              </span>
            </div>
          </div>

          {/* MTU & Low-Latency Tuning Advice */}
          <div className="bg-[var(--panel-softest)] border border-cyan-500/40 p-2 text-[11px] text-slate-300 space-y-1">
            <span className="text-xs font-bold text-yellow-300 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>{t('mtuStatus')}:</span>
            </span>
            <p>
              {t('netMtuNoteBefore')}
              <strong>{t('netMtuTab')}</strong>
              {t('netMtuNoteAfter')}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-[var(--panel-softest)] border-t border-cyan-500/50 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-[var(--chrome)] text-cyan-300 border border-cyan-300 hover:bg-cyan-950 text-xs font-bold cursor-pointer"
          >
            {t('netClose')}
          </button>
        </div>
      </div>
    </div>
  );
};

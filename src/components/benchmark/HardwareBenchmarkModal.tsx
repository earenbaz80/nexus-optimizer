import React, { useState, useRef } from 'react';
import { useSystem } from '../../context/SystemContext';
import { useModalA11y } from '../../hooks/useModalA11y';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { DosProgressBar } from '../common/DosProgressBar';
import { Flame, Zap, Cpu, RefreshCw, X, Award, Play, Download } from 'lucide-react';
import { downloadBenchmarkReport, reportTexts } from '../../utils/reportExporter';
import { readCpuIdentity } from '../../shared/cpuReading';

interface HardwareBenchmarkModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const nextPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Renders the particle workload for a fixed window and returns the measured
 * frames per second. Returns null when WebGL cannot be used, so the caller can
 * show the GPU as not measured instead of inventing a score.
 */
async function measureGpuFps(
  canvas: HTMLCanvasElement,
  durationMs: number
): Promise<{ fps: number; score: number } | null> {
  const gl = canvas.getContext('webgl');
  if (!gl) return null;

  const vsSource = `
    attribute vec2 aPosition;
    void main() {
      gl_Position = vec4(aPosition, 0.0, 1.0);
      gl_PointSize = 3.0;
    }
  `;
  const fsSource = `
    precision mediump float;
    void main() {
      gl_FragColor = vec4(0.0, 1.0, 1.0, 1.0);
    }
  `;

  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    return shader;
  };

  const vs = compile(gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const numParticles = 10000;
  const positions = new Float32Array(numParticles * 2);
  for (let i = 0; i < numParticles * 2; i += 1) {
    positions[i] = (Math.random() - 0.5) * 2;
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

  const aPosition = gl.getAttribLocation(program, 'aPosition');
  gl.enableVertexAttribArray(aPosition);
  gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

  return new Promise((resolve) => {
    let frames = 0;
    let animId = 0;
    const start = performance.now();

    const render = () => {
      const elapsed = performance.now() - start;
      gl.clearColor(0.0, 0.0, 0.2, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const time = performance.now() * 0.002;
      for (let i = 0; i < numParticles; i += 1) {
        positions[i * 2] = Math.sin(time + i) * 0.8;
        positions[i * 2 + 1] = Math.cos(time * 0.5 + i) * 0.8;
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
      gl.drawArrays(gl.POINTS, 0, numParticles);
      frames += 1;

      if (elapsed >= durationMs) {
        const fps = Math.round(frames / Math.max(0.1, elapsed / 1000));
        resolve({ fps, score: fps * 120 });
        return;
      }
      animId = requestAnimationFrame(render);
    };

    render();

    // Never leave the loop running if the modal closes mid-benchmark.
    canvas.addEventListener(
      'webglcontextlost',
      () => {
        cancelAnimationFrame(animId);
        resolve(null);
      },
      { once: true }
    );
  });
}

/**
 * Measured copy bandwidth of main memory, in decimal MB/s.
 *
 * The workload copies a 64 MiB Float64Array into a second buffer, so every
 * pass reads the source once and writes the destination once: 128 MiB of
 * traffic per pass. The buffers are larger than the L3 of consumer CPUs, so
 * the reading comes from main memory instead of cache. The first pass is a
 * warm-up and is not timed; the median of the timed passes is reported so one
 * scheduler hiccup does not move the figure. A JavaScript loop is slower than
 * a native memcpy, so the result is a lower bound of the real bandwidth.
 *
 * The unit comes from the measurement itself: bytes moved / elapsed seconds,
 * with 1 MB = 1,000,000 bytes. No scale constant is applied afterwards.
 */
function measureRamCopyBandwidth(): { megabytesPerSecond: number } | null {
  const TIMED_PASSES = 5;
  const bufferBytes = 64 * 1024 * 1024;
  const elements = bufferBytes / Float64Array.BYTES_PER_ELEMENT;

  let source: Float64Array;
  let destination: Float64Array;
  try {
    source = new Float64Array(elements);
    destination = new Float64Array(elements);
  } catch {
    return null;
  }
  for (let i = 0; i < elements; i += 1) {
    source[i] = i * 1.5;
  }

  const copyPass = () => {
    for (let i = 0; i < elements; i += 1) {
      destination[i] = source[i];
    }
  };

  // Warm-up: pages in both buffers and lets the JIT optimise the loop.
  copyPass();

  const passTimesMs: number[] = [];
  for (let pass = 0; pass < TIMED_PASSES; pass += 1) {
    const start = performance.now();
    copyPass();
    const elapsed = performance.now() - start;
    if (elapsed > 0) passTimesMs.push(elapsed);
  }
  if (passTimesMs.length === 0) return null;

  // The copy must actually have landed, otherwise the reading is meaningless.
  if (destination[elements - 1] !== source[elements - 1]) return null;

  const sortedMs = [...passTimesMs].sort((a, b) => a - b);
  const medianMs = sortedMs[Math.floor(sortedMs.length / 2)];
  const movedBytes = elements * Float64Array.BYTES_PER_ELEMENT * 2;
  return {
    megabytesPerSecond: Math.round(movedBytes / (medianMs / 1000) / 1_000_000)
  };
}

export const HardwareBenchmarkModal: React.FC<HardwareBenchmarkModalProps> = ({ isOpen, onClose }) => {
  const { realReport, t } = useSystem();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modalRef = useModalA11y(isOpen, onClose);

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<'idle' | 'gpu' | 'cpu' | 'ram' | 'completed'>('idle');

  // Benchmark Scores. null means "not measured", never a factory score.
  const [gpuFps, setGpuFps] = useState<number | null>(null);
  const [gpuScore, setGpuScore] = useState<number | null>(null);
  const [cpuIpcScore, setCpuIpcScore] = useState<number | null>(null);
  const [ramSpeedMb, setRamSpeedMb] = useState<number | null>(null);
  const [totalScore, setTotalScore] = useState<number | null>(null);
  const [tierLabel, setTierLabel] = useState(t('hwBenchTierUnmeasured'));

  const runFullBenchmark = async () => {
    if (isRunning) return;

    setIsRunning(true);
    setProgress(0);
    setGpuFps(null);
    setGpuScore(null);
    setCpuIpcScore(null);
    setRamSpeedMb(null);
    setTotalScore(null);

    // Stage 1: GPU, measured over a fixed window on the mounted canvas.
    setStage('gpu');
    await nextPaint();
    await nextPaint();
    const gpu = canvasRef.current ? await measureGpuFps(canvasRef.current, 3000) : null;
    if (gpu) {
      setGpuFps(gpu.fps);
      setGpuScore(gpu.score);
    }
    setProgress(35);

    // Stage 2: CPU. Cores only normalise the score; without a reading, use 1
    // and do not present it as a measured core count.
    setStage('cpu');
    const cpuCores = readCpuIdentity(realReport?.hardware).cores ?? 1;
    const cpuStart = performance.now();
    let counter = 0;
    for (let i = 0; i < 3_000_000; i++) {
      counter += Math.sqrt(i) * Math.cos(i);
    }
    const cpuElapsed = performance.now() - cpuStart;
    const measuredCpuScore = Math.round((3000 / Math.max(1, cpuElapsed)) * cpuCores * 15);
    setCpuIpcScore(measuredCpuScore);
    setProgress(70);

    // Stage 3: RAM. Timed copy of a real buffer; the unit is MB/s as measured.
    setStage('ram');
    await nextPaint();
    const ram = measureRamCopyBandwidth();
    const measuredRamSpeed = ram ? ram.megabytesPerSecond : null;
    setRamSpeedMb(measuredRamSpeed);
    setProgress(100);

    // Stage 4: Total with the components that were actually measured.
    const parts = [
      { score: gpu?.score ?? null, weight: 0.4 },
      { score: measuredCpuScore, weight: 0.4 },
      { score: measuredRamSpeed, weight: 0.2 }
    ].filter((part): part is { score: number; weight: number } => part.score !== null);
    const measuredWeight = parts.reduce((sum, part) => sum + part.weight, 0);
    const finalTotal =
      parts.length > 0 && measuredWeight > 0
        ? Math.round(parts.reduce((sum, part) => sum + part.score * part.weight, 0) / measuredWeight)
        : null;
    setTotalScore(finalTotal);

    if (finalTotal !== null) {
      // The tier names the band of this test's own score, not a hardware class.
      let tier = t('hwBenchTierUnmeasured');
      if (finalTotal > 12000) tier = t('hwBenchTierOver12000');
      else if (finalTotal > 8000) tier = t('hwBenchTier8001to12000');
      else if (finalTotal > 5000) tier = t('hwBenchTier5001to8000');
      else tier = t('hwBenchTierUpTo5000');
      setTierLabel(tier);
    }

    setStage('completed');
    setIsRunning(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/80 backdrop-blur-sm font-mono select-none">
      <div ref={modalRef} className="w-full max-w-2xl bg-[var(--panel-deep)] border-2 border-yellow-400 p-2 shadow-[0_0_30px_rgba(255,255,85,0.4)] flex flex-col max-h-[88vh]">
        {/* Header Ribbon */}
        <div className="bg-yellow-300 text-black px-2 py-1 font-bold text-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 fill-current" />
            <span>{t('hwBenchHeader')}</span>
          </div>
          <button
            onClick={onClose}
            className="bg-[var(--chrome)] text-yellow-300 min-h-[32px] min-w-[32px] flex items-center justify-center p-0.5 border border-yellow-300 cursor-pointer active:scale-95"
            aria-label={t('hwBenchCloseAria')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-3 overflow-y-auto space-y-3">
          {stage === 'idle' && (
            <div className="text-center space-y-3 py-4">
              <Award className="w-12 h-12 text-yellow-300 mx-auto crt-glow-yellow" />
              <div>
                <h3 className="text-base font-bold text-white">{t('hwBenchIdleTitle')}</h3>
                <p className="text-xs text-slate-300 max-w-md mx-auto mt-1">
                  {t('hwBenchIdleDesc')}
                </p>
              </div>

              <button
                onClick={runFullBenchmark}
                className="px-6 py-2.5 bg-yellow-300 text-black font-extrabold text-xs border-2 border-white hover:bg-yellow-200 cursor-pointer shadow-[0_0_15px_rgba(255,255,85,0.5)] active:scale-95"
                aria-label={t('hwBenchStartBtn')}
              >
                {t('hwBenchStartBtn')}
              </button>
            </div>
          )}

          {isRunning && (
            <div className="space-y-3 py-2">
              <div className="text-center space-y-1">
                <span className="text-xs text-yellow-300 font-bold block crt-glow-yellow">
                  {stage === 'gpu' && t('hwBenchStageGpu')}
                  {stage === 'cpu' && t('hwBenchStageCpu')}
                  {stage === 'ram' && t('hwBenchStageRam')}
                </span>
                <span className="text-2xl font-extrabold text-cyan-300 font-mono">{progress}%</span>
              </div>

              <DosProgressBar value={progress} totalBlocks={20} color="yellow" size="md" showPercentage={false} />

              {/* WebGL Canvas viewport */}
              <div className="w-full h-36 bg-[var(--chrome)] border border-cyan-400 relative overflow-hidden flex items-center justify-center">
                <canvas ref={canvasRef} width={400} height={140} className="w-full h-full object-cover" />
                <span className="absolute bottom-1 right-2 text-[10px] text-cyan-300 bg-black/80 px-1 border border-cyan-500">
                  GPU WebGL Active Viewport
                </span>
              </div>
            </div>
          )}

          {stage === 'completed' && (
            <div className="space-y-3 py-1">
              <div className="bg-[var(--warn-surface)] border-2 border-yellow-400 p-3 text-center space-y-1">
                <span className="text-xs text-yellow-300 font-bold block uppercase crt-glow-yellow">{t('hwBenchGlobalScore')}</span>
                <span className="text-3xl font-extrabold text-white font-mono">
                  {totalScore !== null ? `${totalScore} PTS` : t('measurementUnavailable')}
                </span>
                {totalScore !== null && (
                  <span className="text-xs text-emerald-300 font-bold block">{tierLabel}</span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs text-center">
                <div className="border border-cyan-500 bg-[var(--panel-bar)] p-2">
                  <span className="text-slate-300 text-[10px] block">{t('hwBenchGpuLabel')}</span>
                  <span className="text-cyan-300 font-bold text-sm block">
                    {gpuFps !== null ? `${gpuFps} FPS` : t('measurementUnavailable')}
                  </span>
                  <span className="text-slate-400 text-[10px]">
                    {gpuScore !== null ? `${gpuScore} pts` : t('measurementUnavailable')}
                  </span>
                </div>
                <div className="border border-cyan-500 bg-[var(--panel-bar)] p-2">
                  <span className="text-slate-300 text-[10px] block">{t('hwBenchCpuLabel')}</span>
                  <span className="text-yellow-300 font-bold text-sm block">
                    {cpuIpcScore !== null ? `${cpuIpcScore} pts` : t('measurementUnavailable')}
                  </span>
                  <span className="text-slate-400 text-[10px]">{t('hwBenchMultiCore')}</span>
                </div>
                <div className="border border-cyan-500 bg-[var(--panel-bar)] p-2">
                  <span className="text-slate-300 text-[10px] block">{t('hwBenchRamLabel')}</span>
                  <span className="text-emerald-300 font-bold text-sm block">
                    {ramSpeedMb !== null ? `${ramSpeedMb} MB/s` : t('measurementUnavailable')}
                  </span>
                  <span className="text-slate-400 text-[10px]">Throughput</span>
                </div>
              </div>

              <div className="flex justify-center items-center gap-2 pt-1 flex-wrap">
                <button
                  onClick={runFullBenchmark}
                  className="px-4 py-2 bg-[var(--panel-bar)] border border-cyan-400 text-cyan-300 font-bold text-xs hover:bg-cyan-900 cursor-pointer flex items-center gap-1.5 active:scale-95"
                  aria-label={t('hwBenchRepeatBtn')}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('hwBenchRepeatBtn')}</span>
                </button>

                <button
                  onClick={() => {
                    if (
                      totalScore === null ||
                      gpuFps === null ||
                      gpuScore === null ||
                      cpuIpcScore === null ||
                      ramSpeedMb === null
                    ) {
                      return;
                    }
                    downloadBenchmarkReport({
                      totalScore,
                      tierLabel,
                      gpuFps,
                      gpuScore,
                      cpuIpcScore,
                      ramSpeedMb,
                      report: realReport
                    }, reportTexts(t));
                  }}
                  disabled={
                    totalScore === null ||
                    gpuFps === null ||
                    gpuScore === null ||
                    cpuIpcScore === null ||
                    ramSpeedMb === null
                  }
                  className="px-4 py-2 bg-yellow-300 text-black font-extrabold text-xs border border-white hover:bg-yellow-200 cursor-pointer flex items-center gap-1.5 active:scale-95 shadow-[0_0_10px_rgba(255,255,85,0.4)] disabled:opacity-50 disabled:cursor-not-allowed"
                  aria-label={t('hwBenchDownloadBtn')}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('hwBenchDownloadBtn')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

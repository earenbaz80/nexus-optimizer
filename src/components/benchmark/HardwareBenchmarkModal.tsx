import React, { useState, useEffect, useRef } from 'react';
import { useSystem } from '../../context/SystemContext';
import { useModalA11y } from '../../hooks/useModalA11y';
import { LiquidGlassCard } from '../common/LiquidGlassCard';
import { DosProgressBar } from '../common/DosProgressBar';
import { Flame, Zap, Cpu, RefreshCw, X, Award, Play, Download } from 'lucide-react';
import { downloadBenchmarkReport } from '../../utils/reportExporter';

interface HardwareBenchmarkModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HardwareBenchmarkModal: React.FC<HardwareBenchmarkModalProps> = ({ isOpen, onClose }) => {
  const { realReport, t } = useSystem();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modalRef = useModalA11y(isOpen, onClose);

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<'idle' | 'gpu' | 'cpu' | 'ram' | 'completed'>('idle');

  // Benchmark Scores
  const [gpuFps, setGpuFps] = useState(0);
  const [gpuScore, setGpuScore] = useState(0);
  const [cpuIpcScore, setCpuIpcScore] = useState(0);
  const [ramSpeedMb, setRamSpeedMb] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [tierLabel, setTierLabel] = useState(t('hwBenchTierGamer'));

  // WebGL 3D Particle Render Loop
  useEffect(() => {
    if (!isOpen || stage !== 'gpu' || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const gl = canvas.getContext('webgl');
    if (!gl) return;

    let animId: number;
    let frames = 0;
    const startTime = performance.now();

    // Setup simple particle program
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

    const createShader = (glCtx: WebGLRenderingContext, type: number, src: string) => {
      const s = glCtx.createShader(type);
      if (!s) return null;
      glCtx.shaderSource(s, src);
      glCtx.compileShader(s);
      return s;
    };

    const vs = createShader(gl, gl.VERTEX_SHADER, vsSource);
    const fs = createShader(gl, gl.FRAGMENT_SHADER, fsSource);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.useProgram(program);

    // Create 10,000 particle coordinates
    const numParticles = 10000;
    const positions = new Float32Array(numParticles * 2);
    for (let i = 0; i < numParticles * 2; i++) {
      positions[i] = (Math.random() - 0.5) * 2;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const render = () => {
      frames++;
      gl.clearColor(0.0, 0.0, 0.2, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      // Animate positions in buffer
      const time = performance.now() * 0.002;
      for (let i = 0; i < numParticles; i++) {
        positions[i * 2] = Math.sin(time + i) * 0.8;
        positions[i * 2 + 1] = Math.cos(time * 0.5 + i) * 0.8;
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
      gl.drawArrays(gl.POINTS, 0, numParticles);

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
      const durationSec = (performance.now() - startTime) / 1000;
      const measuredFps = Math.round(frames / Math.max(0.5, durationSec));
      setGpuFps(measuredFps);
      setGpuScore(measuredFps * 120);
    };
  }, [isOpen, stage]);

  const runFullBenchmark = async () => {
    setIsRunning(true);
    setProgress(5);

    // Stage 1: GPU
    setStage('gpu');
    for (let p = 5; p <= 35; p += 5) {
      setProgress(p);
      await new Promise((r) => setTimeout(r, 200));
    }

    // Stage 2: CPU
    setStage('cpu');
    const cpuCores = realReport?.hardware.cpuCores || 4;
    const cpuStart = performance.now();
    let counter = 0;
    for (let i = 0; i < 3_000_000; i++) {
      counter += Math.sqrt(i) * Math.cos(i);
    }
    const cpuElapsed = performance.now() - cpuStart;
    const measuredCpuScore = Math.round((3000 / Math.max(1, cpuElapsed)) * cpuCores * 15);
    setCpuIpcScore(measuredCpuScore);

    for (let p = 40; p <= 70; p += 5) {
      setProgress(p);
      await new Promise((r) => setTimeout(r, 150));
    }

    // Stage 3: RAM Speed
    setStage('ram');
    const ramStart = performance.now();
    const testArray = new Float64Array(1_000_000);
    for (let i = 0; i < testArray.length; i++) {
      testArray[i] = i * 1.5;
    }
    const ramElapsed = performance.now() - ramStart;
    const measuredRamSpeed = Math.round((8000 / Math.max(1, ramElapsed)) * 100);
    setRamSpeedMb(measuredRamSpeed);

    for (let p = 75; p <= 100; p += 5) {
      setProgress(p);
      await new Promise((r) => setTimeout(r, 100));
    }

    // Stage 4: Calculate Final Total
    const finalGpuScore = gpuScore || (gpuFps * 120) || 7200;
    const finalTotal = Math.round(finalGpuScore * 0.4 + measuredCpuScore * 0.4 + measuredRamSpeed * 0.2);
    setTotalScore(finalTotal);

    let tier = t('hwBenchTierGamer');
    if (finalTotal > 12000) tier = t('hwBenchTierUltra');
    else if (finalTotal > 8000) tier = t('hwBenchTierHigh');
    else if (finalTotal > 5000) tier = t('hwBenchTierStd');
    else tier = t('hwBenchTierBasic');
    setTierLabel(tier);

    setStage('completed');
    setIsRunning(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/80 backdrop-blur-sm font-mono select-none">
      <div ref={modalRef} className="w-full max-w-2xl bg-[#000040] border-2 border-yellow-400 p-2 shadow-[0_0_30px_rgba(255,255,85,0.4)] flex flex-col max-h-[88vh]">
        {/* Header Ribbon */}
        <div className="bg-yellow-300 text-black px-2 py-1 font-bold text-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 fill-current" />
            <span>{t('hwBenchHeader')}</span>
          </div>
          <button
            onClick={onClose}
            className="bg-black text-yellow-300 min-h-[32px] min-w-[32px] flex items-center justify-center p-0.5 border border-yellow-300 cursor-pointer active:scale-95"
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
              <div className="w-full h-36 bg-black border border-cyan-400 relative overflow-hidden flex items-center justify-center">
                <canvas ref={canvasRef} width={400} height={140} className="w-full h-full object-cover" />
                <span className="absolute bottom-1 right-2 text-[10px] text-cyan-300 bg-black/80 px-1 border border-cyan-500">
                  GPU WebGL Active Viewport
                </span>
              </div>
            </div>
          )}

          {stage === 'completed' && (
            <div className="space-y-3 py-1">
              <div className="bg-[#332200] border-2 border-yellow-400 p-3 text-center space-y-1">
                <span className="text-xs text-yellow-300 font-bold block uppercase crt-glow-yellow">{t('hwBenchGlobalScore')}</span>
                <span className="text-3xl font-extrabold text-white font-mono">{totalScore} PTS</span>
                <span className="text-xs text-emerald-300 font-bold block">{tierLabel}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs text-center">
                <div className="border border-cyan-500 bg-[#000080] p-2">
                  <span className="text-slate-300 text-[10px] block">{t('hwBenchGpuLabel')}</span>
                  <span className="text-cyan-300 font-bold text-sm block">{gpuFps} FPS</span>
                  <span className="text-slate-400 text-[10px]">{gpuScore} pts</span>
                </div>
                <div className="border border-cyan-500 bg-[#000080] p-2">
                  <span className="text-slate-300 text-[10px] block">{t('hwBenchCpuLabel')}</span>
                  <span className="text-yellow-300 font-bold text-sm block">{cpuIpcScore} FLOPS</span>
                  <span className="text-slate-400 text-[10px]">{t('hwBenchMultiCore')}</span>
                </div>
                <div className="border border-cyan-500 bg-[#000080] p-2">
                  <span className="text-slate-300 text-[10px] block">{t('hwBenchRamLabel')}</span>
                  <span className="text-emerald-300 font-bold text-sm block">{ramSpeedMb} MB/s</span>
                  <span className="text-slate-400 text-[10px]">Throughput</span>
                </div>
              </div>

              <div className="flex justify-center items-center gap-2 pt-1 flex-wrap">
                <button
                  onClick={runFullBenchmark}
                  className="px-4 py-2 bg-[#000080] border border-cyan-400 text-cyan-300 font-bold text-xs hover:bg-cyan-900 cursor-pointer flex items-center gap-1.5 active:scale-95"
                  aria-label={t('hwBenchRepeatBtn')}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t('hwBenchRepeatBtn')}</span>
                </button>

                <button
                  onClick={() => downloadBenchmarkReport({
                    totalScore,
                    tierLabel,
                    gpuFps,
                    gpuScore,
                    cpuIpcScore,
                    ramSpeedMb,
                    report: realReport
                  })}
                  className="px-4 py-2 bg-yellow-300 text-black font-extrabold text-xs border border-white hover:bg-yellow-200 cursor-pointer flex items-center gap-1.5 active:scale-95 shadow-[0_0_10px_rgba(255,255,85,0.4)]"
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

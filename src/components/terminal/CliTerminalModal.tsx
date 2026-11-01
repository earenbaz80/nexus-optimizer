import React, { useState, useRef, useEffect } from 'react';
import { useSystem } from '../../context/SystemContext';
import { useModalA11y } from '../../hooks/useModalA11y';
import { downloadAsciiReport } from '../../utils/reportExporter';
import { executeRealCommand } from '../../utils/realSystemEngine';
import { COMMAND_IDS, resolveCommandId } from '../../shared/commandCatalog.js';
import { Terminal as TerminalIcon, X, Play, RefreshCw, Download, Sparkles } from 'lucide-react';

interface CliTerminalModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface CommandLog {
  id: string;
  type: 'input' | 'output' | 'error' | 'system';
  text: string;
}

export const CliTerminalModal: React.FC<CliTerminalModalProps> = ({ isOpen, onClose }) => {
  const {
    realReport,
    hostInfo,
    healthScore,
    totalSpaceFreedMb,
    totalIssuesRepaired,
    lastOptimizationDate,
    purgeRamNow,
    startSystemScan,
    executeOptimization,
    flushDnsCache,
    t
  } = useSystem();

  const modalRef = useModalA11y(isOpen, onClose);

  const [inputVal, setInputVal] = useState('');
  const [history, setHistory] = useState<CommandLog[]>([
    { id: '1', type: 'system', text: t('cliTermWelcomeTitle') },
    { id: '2', type: 'system', text: t('cliTermWelcomeHelp') },
    { id: '3', type: 'system', text: 'C:\\SYS> _' }
  ]);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [history, isOpen]);

  if (!isOpen) return null;

  const handleCommandSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = inputVal.trim();
    if (!cmd) return;

    const lowerCmd = cmd.toLowerCase();
    const newLogs: CommandLog[] = [
      ...history,
      { id: Date.now().toString(), type: 'input', text: `C:\\SYS> ${cmd}` }
    ];

    if (lowerCmd === 'cls' || lowerCmd === 'clear') {
      setHistory([
        { id: Date.now().toString(), type: 'system', text: t('cliTermCleared') }
      ]);
      setInputVal('');
      return;
    }

    if (lowerCmd === 'help' || lowerCmd === 'ayuda' || lowerCmd === '?') {
      newLogs.push({
        id: (Date.now() + 1).toString(),
        type: 'output',
        text: t('cliTermHelpText')
      });
    } else if (lowerCmd === 'sysinfo' || lowerCmd === 'ver') {
      const hw = realReport?.hardware;
      const sw = realReport?.software;
      newLogs.push({
        id: (Date.now() + 1).toString(),
        type: 'output',
        text: `
${t('cliTermSysInfoTitle')}
SO           : ${sw ? `${sw.osName} ${sw.osVersion}` : 'Windows'} (${sw?.is64Bit ? '64-Bit' : '32-Bit'})
PROCESADOR   : ${hw ? `${hw.cpuCores} Cores (${hw.cpuArchitecture}) - IPC ${hw.cpuBenchmarkIpcScore} FLOPS/ms` : '4 Cores'}
TARJETA GPU  : ${hw ? `${hw.gpuRenderer} (${hw.webglVersion})` : 'Generic WebGL'}
MEMORIA RAM  : ${hw ? `${hw.deviceMemoryGb} GB ${t('cliTermDetected')}` : '8 GB'}
MONITOR      : ${hw ? `${hw.screenWidth}x${hw.screenHeight} px @ ${hw.refreshRateHz} Hz` : '1920x1080 @ 60Hz'}
ESTADO SALUD : ${healthScore}% [${t('cliTermOptimal')}]
`
      });
    } else if (lowerCmd === 'chkdsk' || lowerCmd === 'sfc') {
      newLogs.push({
        id: (Date.now() + 1).toString(),
        type: 'output',
        text: t('cliTermChkdsk')
      });
    } else if (lowerCmd === 'ping' || lowerCmd === 'flushdns') {
      flushDnsCache();
      newLogs.push({
        id: (Date.now() + 1).toString(),
        type: 'output',
        text: t('cliTermPing')
      });
    } else if (lowerCmd === 'purge' || lowerCmd === 'ram') {
      purgeRamNow();
      newLogs.push({
        id: (Date.now() + 1).toString(),
        type: 'output',
        text: t('cliTermPurge')
      });
    } else if (lowerCmd === 'scan' || lowerCmd === 'evaluar') {
      startSystemScan();
      newLogs.push({
        id: (Date.now() + 1).toString(),
        type: 'output',
        text: t('cliTermScan')
      });
    } else if (lowerCmd === 'report' || lowerCmd === 'export') {
      downloadAsciiReport({
        healthScore,
        totalSpaceFreedMb,
        totalIssuesRepaired,
        lastOptimizationDate,
        report: realReport,
        hostInfo
      });
      newLogs.push({
        id: (Date.now() + 1).toString(),
        type: 'output',
        text: t('cliTermReport')
      });
    } else if (lowerCmd === 'matrix') {
      newLogs.push({
        id: (Date.now() + 1).toString(),
        type: 'output',
        text: `01001110 01000101 01011000 01010101 01010011 :: MATRIX SYS ACTIVE`
      });
      setHistory(newLogs);
      setInputVal('');
      return;
    } else {
      // Host execution is restricted to the shared whitelist: unknown input
      // never reaches a shell, it is rejected before leaving the app.
      const commandId = resolveCommandId(cmd);
      if (!commandId) {
        newLogs.push({
          id: (Date.now() + 1).toString(),
          type: 'error',
          text: `${t('cliTermCmdNotAllowed')}: "${cmd}"\n${t('cliTermHostCmds')}: ${COMMAND_IDS.join(', ')}`
        });
      } else {
        try {
          const output = await executeRealCommand(commandId);
          newLogs.push({
            id: (Date.now() + 1).toString(),
            type: 'output',
            text: output
          });
        } catch (err) {
          newLogs.push({
            id: (Date.now() + 1).toString(),
            type: 'error',
            text: `${t('cliTermExecError')} "${commandId}": ${(err as Error).message}`
          });
        }
      }
      setHistory(newLogs);
      setInputVal('');
      return;
    }

    setHistory(newLogs);
    setInputVal('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black/80 backdrop-blur-sm font-mono select-none">
      <div ref={modalRef} className="w-full max-w-3xl bg-[#000040] border-2 border-cyan-400 p-2 shadow-[0_0_30px_rgba(0,255,255,0.4)] flex flex-col max-h-[85vh]">
        {/* Header Ribbon */}
        <div className="bg-[#00aaaa] text-black px-2 py-1 font-bold text-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <TerminalIcon className="w-4 h-4" />
            <span>TERMINAL COMMAND.COM [NEXUS CLI]</span>
          </div>
          <button
            onClick={onClose}
            className="bg-black text-cyan-300 min-h-[32px] min-w-[32px] flex items-center justify-center p-0.5 border border-cyan-300 cursor-pointer active:scale-95"
            aria-label={t('cliTermCloseAria')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Output Screen */}
        <div className="flex-1 bg-black text-cyan-300 p-3 overflow-y-auto font-mono text-xs space-y-1 border-t-2 border-b-2 border-cyan-500/40 my-2 min-h-[260px] max-h-[420px] crt-glow-cyan">
          {history.map((log) => (
            <div
              key={log.id}
              className={`whitespace-pre-wrap break-words ${
                log.type === 'input'
                  ? 'text-yellow-300 font-bold'
                  : log.type === 'error'
                  ? 'text-rose-400 font-bold'
                  : log.type === 'system'
                  ? 'text-emerald-300'
                  : 'text-cyan-200'
              }`}
            >
              {log.text}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        {/* Input prompt Form */}
        <form onSubmit={handleCommandSubmit} className="flex items-center gap-2 shrink-0 pt-1">
          <span className="text-yellow-300 font-bold text-xs shrink-0">C:\SYS&gt;</span>
          <input
            type="text"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            placeholder={t('cliTermPlaceholder')}
            className="flex-1 bg-[#000066] border border-cyan-400 px-2 py-1.5 text-xs text-white placeholder-cyan-500/60 focus:outline-none focus:border-yellow-300"
            autoFocus
          />
          <button
            type="submit"
            className="px-3 py-1.5 bg-cyan-400 text-black font-extrabold text-xs hover:bg-cyan-300 cursor-pointer shrink-0"
          >
            {t('cliTermSend')}
          </button>
        </form>
      </div>
    </div>
  );
};

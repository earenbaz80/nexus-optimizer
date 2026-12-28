#!/usr/bin/env node
/**
 * Idle working-set harness.
 *
 * Launches the packaged app `--runs` times (default 3), waits for a real
 * "the app left NEXUS BIOS and the dashboard is mounted" signal, samples the
 * summed working set of its process tree, and reports the median of the
 * per-run medians. One sample per process tree, no per-process guessing: the
 * number is the same quantity `Get-Process | Measure-Object WorkingSet64`
 * reports on Windows.
 *
 * Readiness: the app is launched with `--remote-debugging-port` and the harness
 * polls the renderer DOM until it no longer shows `NEXUS BIOS` and the real
 * dashboard is mounted inside `<main>`: one of the seven localized health
 * headings must be present in `<main>`. A `<main>` with any text (the loading
 * fallback, a host error or another tab, or the heading copied in the sidebar)
 * is not enough. If Chromium never exposes that port, it falls back to waiting
 * for a stable working set: at least `--min-wait` seconds and `stable-window`
 * consecutive samples within `--stable-tolerance` MB, with a constant process
 * count. The method used is recorded in the JSON.
 *
 * Usage:
 *   node scripts/measure-working-set.mjs --exe "<path to Nexus Optimizer.exe>"
 *   node scripts/measure-working-set.mjs --exe ... --runs 3 --samples 8 --interval 5 --json working-set.json
 */
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { platform } from 'node:os';
import { basename } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const DEFAULTS = {
  processName: 'Nexus Optimizer',
  runs: 3,
  // How long to wait for the renderer signal before giving up on it.
  readyTimeout: 180,
  // Time between the ready signal and the first sample.
  settle: 5,
  samples: 8,
  interval: 5,
  // Fallback readiness (no DevTools port): minimum elapsed time and stable window.
  minWait: 60,
  stableWindow: 6,
  stableTolerance: 10,
  stablePoll: 3
};

function parseArgs(argv) {
  const args = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!key.startsWith('--')) continue;
    const name = key.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      args[name] = true;
    } else {
      args[name] = value;
      i += 1;
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.exe) {
  console.error('Falta --exe "<ruta al ejecutable empaquetado>"');
  process.exit(2);
}
const processName = String(args.processName);
const runs = Number(args.runs);
const readyTimeoutSec = Number(args.readyTimeout);
const settleSec = Number(args.settle);
const samplesPerRun = Number(args.samples);
const intervalSec = Number(args.interval);
const minWaitSec = Number(args.minWait);
const stableWindow = Number(args.stableWindow);
const stableToleranceMb = Number(args.stableTolerance);
const stablePollSec = Number(args.stablePoll);

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return Number(((sorted[middle - 1] + sorted[middle]) / 2).toFixed(1));
};

function readWorkingSet(processNameToMatch) {
  const os = platform();

  if (os === 'win32') {
    const name = processNameToMatch.replace(/'/g, "''");
    const script = [
      `$p = @(Get-Process -Name '${name}' -ErrorAction SilentlyContinue)`,
      "if ($p.Count -eq 0) { '0 0' } else {",
      '  $sum = ($p | Measure-Object WorkingSet64 -Sum).Sum',
      '  "$($p.Count) $([math]::Round($sum / 1MB, 1))"',
      '}'
    ].join('\n');
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
      windowsHide: true
    }).trim();
    const [count, mb] = out.split(/\s+/).map(Number);
    return { count, mb };
  }

  const psArgs = os === 'linux' ? ['-eo', 'rss=,args='] : ['-axo', 'rss=,command='];
  const out = execFileSync('ps', psArgs, { encoding: 'utf8' });
  let count = 0;
  let kb = 0;
  for (const line of out.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(\d+)\s+(.*)$/);
    if (!match) continue;
    if (!match[2].includes(processNameToMatch)) continue;
    count += 1;
    kb += Number(match[1]) || 0;
  }
  return { count, mb: Number((kb / 1024).toFixed(1)) };
}

function stopTree(child) {
  try {
    if (platform() === 'win32') {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch {
    // Already gone.
  }
}

async function findRendererTarget(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`);
  if (!response.ok) throw new Error(`DevTools HTTP ${response.status}`);
  const targets = await response.json();
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  if (!page) throw new Error('sin target de página');
  return page.webSocketDebuggerUrl;
}

function evaluateInRenderer(wsUrl, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // Already closed.
      }
      reject(new Error('timeout CDP'));
    }, 5000);

    ws.addEventListener('open', () => {
      ws.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true }
        })
      );
    });
    ws.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      const value = message.result?.result?.value;
      if (value === undefined) reject(new Error('respuesta CDP sin valor'));
      else resolve(value);
    });
    ws.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('error de socket CDP'));
    });
  });
}

// SmartCareDashboard renders this heading inside `<main>` in every language.
// Checking any non-empty `<main>` matched the Suspense fallback before the real
// dashboard mounted; checking the whole body matched the sidebar copy.
const DASHBOARD_HEADINGS = [
  'ÍNDICE DE REGISTRO, ARRANQUE Y TEMPERATURA',
  'REGISTRY, STARTUP AND TEMPERATURE INDEX',
  'INDEX AUS REGISTRY, AUTOSTART UND TEMPERATUR',
  'INDICE REGISTRE, DÉMARRAGE ET TEMPÉRATURE',
  'INDICE REGISTRY, AVVIO E TEMPERATURA',
  'ÍNDICE DE REGISTRO, INICIALIZAÇÃO E TEMPERATURA',
  'レジストリ・スタートアップ・温度の指標'
];

const DASHBOARD_PROBE = `(() => {
  const text = document.body ? document.body.innerText : '';
  const main = document.querySelector('main');
  const mainText = main ? (main.innerText || '') : '';
  const headings = ${JSON.stringify(DASHBOARD_HEADINGS)};
  return {
    bios: text.includes('NEXUS BIOS'),
    dashboard: Boolean(main) && headings.some((heading) => mainText.includes(heading)),
    preview: text.replace(/\\s+/g, ' ').slice(0, 120)
  };
})()`;

/**
 * Waits for the renderer to show the dashboard; returns the moment it did.
 * Fails early when the DevTools port never opens, so the caller can fall back.
 */
async function waitForDashboard(port, timeoutMs, portTimeoutMs = 20000) {
  const started = Date.now();
  let portSeen = false;

  while (Date.now() - started < timeoutMs) {
    try {
      const wsUrl = await findRendererTarget(port);
      portSeen = true;
      const state = await evaluateInRenderer(wsUrl, DASHBOARD_PROBE);
      if (state && state.dashboard === true && state.bios === false) {
        return { afterSec: Number(((Date.now() - started) / 1000).toFixed(1)), preview: state.preview };
      }
    } catch {
      // DevTools not up yet (or the page is reloading); retry next tick.
    }
    if (!portSeen && Date.now() - started > portTimeoutMs) {
      throw new Error('DevTools no disponible');
    }
    await sleep(2000);
  }

  throw new Error('timeout esperando el dashboard en el renderer');
}

/** Fallback when the DevTools port is unavailable: stable process count and total. */
async function waitForStableWorkingSet() {
  const started = Date.now();
  const history = [];
  while (Date.now() - started < readyTimeoutSec * 1000) {
    const reading = readWorkingSet(processName);
    if (reading.count === 0) {
      await sleep(stablePollSec * 1000);
      continue;
    }
    history.push(reading);
    if (history.length > stableWindow) history.shift();
    const elapsed = Date.now() - started;
    if (elapsed >= minWaitSec * 1000 && history.length === stableWindow) {
      const counts = new Set(history.map((item) => item.count));
      const values = history.map((item) => item.mb);
      const spread = Math.max(...values) - Math.min(...values);
      if (counts.size === 1 && spread <= stableToleranceMb) {
        return {
          afterSec: Number((elapsed / 1000).toFixed(1)),
          spreadMb: Number(spread.toFixed(1)),
          preview: `${history.length} muestras estables (${spread.toFixed(1)} MB de dispersión)`
        };
      }
    }
    await sleep(stablePollSec * 1000);
  }
  throw new Error('timeout esperando muestras estabilizadas');
}

const preexisting = readWorkingSet(processName);
if (preexisting.count > 0) {
  console.error(`Abortado: ya hay ${preexisting.count} procesos "${processName}" en ejecución; cerralos para medir el arranque.`);
  process.exit(3);
}

const runMedians = [];
const runReady = [];
const startedAt = new Date();

for (let run = 1; run <= runs; run += 1) {
  const debugPort = 9300 + run;
  const child = spawn(args.exe, [`--remote-debugging-port=${debugPort}`], {
    stdio: 'ignore',
    detached: platform() !== 'win32'
  });
  const samples = [];
  let readiness;

  try {
    let rendererSignal = null;
    try {
      rendererSignal = await waitForDashboard(debugPort, readyTimeoutSec * 1000);
    } catch {
      console.log(`corrida ${run}: sin señal del renderer, esperando muestras estabilizadas`);
    }

    if (rendererSignal) {
      readiness = {
        mode: 'renderer',
        afterSec: rendererSignal.afterSec,
        preview: rendererSignal.preview
      };
    } else {
      const stable = await waitForStableWorkingSet();
      readiness = { mode: 'stabilized', afterSec: stable.afterSec, preview: stable.preview };
    }

    console.log(
      `corrida ${run}: dashboard listo por ${readiness.mode} a los ${readiness.afterSec} s (${readiness.preview})`
    );
    runReady.push(readiness);

    await sleep(settleSec * 1000);
    for (let sample = 1; sample <= samplesPerRun; sample += 1) {
      const reading = readWorkingSet(processName);
      if (reading.count === 0) {
        throw new Error(`corrida ${run}: no hay procesos "${processName}" (¿la app no arrancó?)`);
      }
      samples.push(reading.mb);
      console.log(`corrida ${run} muestra ${sample}/${samplesPerRun}: ${reading.mb} MB (${reading.count} procesos)`);
      await sleep(intervalSec * 1000);
    }
  } finally {
    stopTree(child);
    await sleep(2000);
  }

  const runMedian = median(samples);
  runMedians.push(runMedian);
  console.log(`corrida ${run}: mediana ${runMedian} MB`);
}

// The JSON is uploaded as a CI artifact. It carries only the file name and the
// readiness numbers: the full executable path and the first characters of the
// dashboard text stay out of the shared file (they can show the operator's
// user name and hardware when the harness runs outside CI).
const result = {
  exe: basename(String(args.exe)),
  processName,
  runs: runMedians,
  medianMb: median(runMedians),
  readiness: runReady.map(({ mode, afterSec }) => ({ mode, afterSec })),
  samplesPerRun,
  intervalSec,
  settleSec,
  startedAt: startedAt.toISOString(),
  finishedAt: new Date().toISOString()
};

console.log('');
console.log(`working set en reposo: ${result.medianMb} MB (mediana de ${runs} corridas: ${runMedians.join(', ')} MB)`);
console.log(`señal de arranque: ${runReady.map((item) => `${item.mode}@${item.afterSec}s`).join(', ')}`);

if (args.json) {
  writeFileSync(String(args.json), `${JSON.stringify(result, null, 2)}\n`);
  console.log(`resultado escrito en ${args.json}`);
}

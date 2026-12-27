#!/usr/bin/env node
/**
 * Smoke test for the packaged build.
 *
 * Checks that the executable is unsigned, launches the packaged app on a
 * temporary profile, confirms that the renderer is the packaged Electron app
 * (through the preload bridge, never by process name: the exe is called
 * "Nexus Optimizer.exe"), waits for the local API to answer and confirms the
 * app shell, the command catalog and the updater route load with the real
 * version. It closes the app it started and deletes its temporary profile.
 *
 * Usage: node scripts/smoke-packaged.mjs [--exe <path>] [--port 9455] [--timeout 90]
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

function argValue(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : fallback;
}

const exe = path.resolve(
  argValue('exe', path.join(process.cwd(), 'dist-electron-build', 'win-unpacked', 'Nexus Optimizer.exe'))
);
const port = Number(argValue('port', '9455'));
const timeoutMs = Number(argValue('timeout', '90')) * 1000;
const packageVersion = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')
).version;

if (process.platform !== 'win32') {
  console.log('[smoke] solo aplica al paquete de Windows; se omite.');
  process.exit(0);
}

if (!fs.existsSync(exe)) {
  console.error(`[smoke] no existe el ejecutable: ${exe}`);
  process.exit(1);
}

function signatureStatus(file) {
  const escaped = file.replace(/'/g, "''");
  const script = `(Get-AuthenticodeSignature -LiteralPath '${escaped}').Status.ToString()`;
  // In GitHub Actions the job shell is pwsh 7; a child powershell.exe 5.1
  // inherits a PSModulePath that breaks Microsoft.PowerShell.Security autoload.
  // Try pwsh first, and give the Windows PowerShell fallback a clean module path.
  const fallbackEnv = { ...process.env };
  delete fallbackEnv.PSModulePath;
  const candidates = [
    { command: 'pwsh', env: process.env },
    { command: 'powershell.exe', env: fallbackEnv }
  ];
  let lastError;
  for (const candidate of candidates) {
    try {
      const status = execFileSync(
        candidate.command,
        ['-NoProfile', '-NonInteractive', '-Command', script],
        { encoding: 'utf8', windowsHide: true, env: candidate.env }
      ).trim();
      if (status) return status;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('no se pudo leer el estado de firma');
}

function stopTree(child) {
  try {
    execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {
    // Ya no está corriendo.
  }
}

async function findPageTarget(deadline) {
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find(
          (target) => target.type === 'page' && String(target.url).includes('127.0.0.1') && target.webSocketDebuggerUrl
        );
        if (page) return page;
      }
    } catch {
      // El puerto todavía no abrió.
    }
    await sleep(500);
  }
  throw new Error('la ventana de la app no abrió el puerto de depuración');
}

function evaluate(wsUrl, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      try { ws.close(); } catch { /* ya cerrado */ }
      reject(new Error('timeout esperando la respuesta del renderer'));
    }, 60000);

    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression, awaitPromise: true, returnByValue: true }
      }));
    });
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id !== 1) return;
      clearTimeout(timer);
      try { ws.close(); } catch { /* ya cerrado */ }
      if (message.error) return reject(new Error(JSON.stringify(message.error)));
      if (message.result?.exceptionDetails) {
        return reject(new Error(message.result.exceptionDetails.exception?.description || 'error en el renderer'));
      }
      resolve(message.result?.result?.value);
    });
    ws.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('error de WebSocket CDP'));
    });
  });
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-smoke-'));
let child;
let exitCode = 0;

try {
  const status = signatureStatus(exe);
  console.log(`[smoke] firma: ${status}`);
  if (status !== 'NotSigned') {
    throw new Error(`el ejecutable empaquetado no está sin firma (estado: ${status})`);
  }

  child = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--disable-gpu'], {
    stdio: 'ignore'
  });

  const deadline = Date.now() + timeoutMs;
  const target = await findPageTarget(deadline);
  const probeExpression = `(async () => {
      for (let i = 0; i < 100 && !window.electronAPI; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      if (!window.electronAPI) throw new Error('preload sin electronAPI');
      const isElectron = window.electronAPI.isElectron === true;
      const isPackaged = (await window.electronAPI.isPackaged()) === true;
      const uaHasElectron = navigator.userAgent.includes('Electron/');
      const base = await window.electronAPI.getApiBase();
      const token = await window.electronAPI.getApiToken();
      const commands = await fetch(base + '/api/system/commands', {
        headers: { 'X-Nexus-Token': token }
      });
      const commandsBody = await commands.json().catch(() => ({}));
      const update = await fetch(base + '/api/system/app-update', {
        headers: { 'X-Nexus-Token': token }
      });
      const updateBody = await update.json().catch(() => ({}));
      const html = await fetch(base + '/', { headers: { Accept: 'text/html' } });
      const htmlText = await html.text();
      let uiReady = false;
      let uiPreview = '';
      for (let i = 0; i < 120; i += 1) {
        const text = document.body ? document.body.innerText : '';
        uiPreview = text.replace(/\s+/g, ' ').slice(0, 100);
        const root = document.querySelector('#root');
        const mounted = Boolean(root && root.children.length > 0);
        if (text && mounted && !text.includes('NEXUS BIOS') && text.includes('NEXUS')) {
          uiReady = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return JSON.stringify({
        base,
        isElectron,
        isPackaged,
        uaHasElectron,
        uiReady,
        uiPreview,
        commandsStatus: commands.status,
        commandCount: Array.isArray(commandsBody.commands) ? commandsBody.commands.length : 0,
        updateStatus: update.status,
        updateCurrentVersion: updateBody.currentVersion ?? null,
        updateSupported: updateBody.supported === true,
        updateErrorKey: updateBody.errorKey ?? null,
        htmlStatus: html.status,
        hasRoot: htmlText.includes('id="root"')
      });
    })()`;
  // The CDP context can be replaced while the first navigation finishes; a
  // fresh attach a moment later reads the settled page.
  let probe;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      probe = await evaluate(target.webSocketDebuggerUrl, probeExpression);
      break;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (attempt === 4 || !/Execution context was destroyed/i.test(message)) throw err;
      await sleep(500);
    }
  }

  const result = JSON.parse(probe);
  console.log(`[smoke] electron: isElectron=${result.isElectron} isPackaged=${result.isPackaged} ua=${result.uaHasElectron}`);
  if (!result.isElectron || !result.isPackaged || !result.uaHasElectron) {
    throw new Error('la ventana no es la app empaquetada de Electron');
  }
  console.log(`[smoke] API: ${result.base}`);
  console.log(`[smoke] comandos: ${result.commandsStatus} (${result.commandCount})`);
  console.log(
    `[smoke] actualizador: ${result.updateStatus} version=${result.updateCurrentVersion} supported=${result.updateSupported}${result.updateErrorKey ? ` (${result.updateErrorKey})` : ''}`
  );
  console.log(`[smoke] interfaz: ${result.htmlStatus} root=${result.hasRoot} lista=${result.uiReady}`);
  console.log(`[smoke] texto: ${JSON.stringify(result.uiPreview)}`);

  if (result.commandsStatus !== 200 || result.commandCount <= 0) {
    throw new Error('la API de la app empaquetada no devolvió el catálogo de comandos');
  }
  if (result.htmlStatus !== 200 || !result.hasRoot) {
    throw new Error('la app empaquetada no sirvió la interfaz');
  }
  if (result.updateStatus !== 200 || result.updateCurrentVersion !== packageVersion || !result.updateSupported) {
    throw new Error('la app empaquetada no expone el actualizador con su versión real');
  }
  if (!result.uiReady) {
    throw new Error(`la interfaz empaquetada no terminó de montar el panel (texto: ${result.uiPreview})`);
  }
  console.log('[smoke] OK');
} catch (err) {
  exitCode = 1;
  console.error(`[smoke] FALLO: ${err instanceof Error ? err.message : String(err)}`);
} finally {
  if (child) {
    stopTree(child);
    await sleep(1000);
  }
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {
    // Un perfil temporal que quede es inofensivo.
  }
}

process.exit(exitCode);

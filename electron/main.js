import { app, BrowserWindow, ipcMain, shell, Menu, session } from 'electron';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath, pathToFileURL } from 'url';
import { execFile } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import {
  getRealInstalledApps, 
  getRegisteredApps,
  getStoreApps,
  getRealDrivers, 
  getRealRegistryIssues, 
  getRealStartupItems, 
  executeRealUninstall, 
  executeFixRegistryItem, 
  executeToggleStartupItem, 
  getRealSystemInfo,
  getRealProcesses,
  getRealDisks,
  executeFlushDns,
  executeTuneTcp,
  executeScanDrivers
} from './systemEngine.js';
import { getCommandById, COMMAND_IDS } from '../src/shared/commandCatalog.js';
import { detectAdmin } from '../src/shared/privileges.js';
import { cleanupPowerShellScripts, sweepStalePowerShellScripts } from '../src/shared/powerShellScript.js';
import {
  cleanupChromiumTempFiles,
  hashDistAssets,
  snapshotChromiumTempFiles
} from '../src/shared/chromiumTempFiles.js';
import { executeDeepSystemClean } from '../src/shared/systemClean.js';
import { buildHostPurgeResult } from '../src/shared/hostPurge.js';
import { registerKillProcessIpc } from './killProcessIpc.js';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
let mainWindow = null;
// The packaged app has no backend of its own: the API runs in this process and
// the window is loaded from that same origin, so the session cookie and the
// same-origin gate work exactly as they do on the web. The port is stable so
// the origin (and with it localStorage: theme, language, collapsed sections)
// survives a restart; if it is taken, the ephemeral fallback still works.
const STABLE_API_PORT = 41837;
let apiServer = null;
let apiBase = null;
let apiSessionToken = null;
let chromiumTempBaseline = new Set();
let chromiumAssetHashes = null;

/** Removes the %TEMP% files this run created; safe to call more than once. */
function cleanupOwnTempArtifacts() {
  try {
    const removed = cleanupPowerShellScripts();
    if (removed > 0) console.log(`[Nexus Optimizer] Scripts temporales borrados al cerrar: ${removed}`);
  } catch {
    // Cleanup never blocks closing.
  }
  try {
    if (!chromiumAssetHashes) {
      chromiumAssetHashes = hashDistAssets(path.join(app.getAppPath(), 'dist'));
    }
    const removed = cleanupChromiumTempFiles({
      baseline: chromiumTempBaseline,
      hashes: chromiumAssetHashes
    });
    if (removed > 0) console.log(`[Nexus Optimizer] Temporales de Chromium borrados: ${removed}`);
  } catch {
    // Cleanup never blocks closing.
  }
}

// Menu labels follow the app language. The renderer sends the active
// translations; these defaults match the default language (Spanish).
const DEFAULT_MENU_LABELS = {
  system: 'Sistema',
  restart: 'Reiniciar Nexus Optimizer',
  fullscreen: 'Alternar Pantalla Completa',
  quit: 'Salir',
  tools: 'Herramientas',
  devTools: 'Herramientas de Desarrollador',
  zoomIn: 'Zoom +',
  zoomOut: 'Zoom -',
  zoomReset: 'Restablecer Zoom',
  help: 'Ayuda',
  about: 'Acerca de Nexus Optimizer'
};
let menuLabels = { ...DEFAULT_MENU_LABELS };
const menuLabel = (key) => menuLabels[key] || DEFAULT_MENU_LABELS[key];

/** Only http and https URLs may leave the app through the system browser. */
function parseExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed;
  } catch {
    // A value that is not a URL is refused below.
  }
  return null;
}

/**
 * True only for the page this app loaded in its own window: the dev server in
 * development, the local API origin in the packaged app, or the bundled
 * dist/index.html when the API could not start.
 */
function isTrustedPageUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (isDev) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3000';
    try {
      return url.origin === new URL(devUrl).origin;
    } catch {
      return false;
    }
  }
  if (apiBase) {
    try {
      return url.origin === new URL(apiBase).origin;
    } catch {
      return false;
    }
  }
  if (url.protocol !== 'file:') return false;
  try {
    return path.resolve(fileURLToPath(url)) === path.resolve(__dirname, '../dist/index.html');
  } catch {
    return false;
  }
}

/** Rejects IPC that does not come from the app's own main frame. */
function isTrustedIpcSender(event) {
  if (!mainWindow || !event || event.sender !== mainWindow.webContents) return false;
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) return false;
  return isTrustedPageUrl(frame.url);
}

function applyAppMenu() {
  if (!mainWindow) return;
  const menuTemplate = [
    {
      label: menuLabel('system'),
      submenu: [
        { label: menuLabel('restart'), accelerator: 'CmdOrCtrl+R', click: () => mainWindow?.reload() },
        { label: menuLabel('fullscreen'), accelerator: 'F11', click: () => mainWindow?.setFullScreen(!mainWindow.isFullScreen()) },
        { type: 'separator' },
        { label: menuLabel('quit'), accelerator: 'CmdOrCtrl+Q', click: () => app.quit() }
      ]
    },
    {
      label: menuLabel('tools'),
      submenu: [
        // F12 only exists while developing; the packaged app ships without it.
        ...(isDev
          ? [
              { label: menuLabel('devTools'), accelerator: 'F12', click: () => mainWindow?.webContents.toggleDevTools() },
              { type: 'separator' }
            ]
          : []),
        { label: menuLabel('zoomIn'), accelerator: 'CmdOrCtrl+Plus', role: 'zoomIn' },
        { label: menuLabel('zoomOut'), accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
        { label: menuLabel('zoomReset'), accelerator: 'CmdOrCtrl+0', role: 'resetZoom' }
      ]
    },
    {
      label: menuLabel('help'),
      submenu: [
        {
          label: menuLabel('about'),
          click: () => {
            shell.openExternal('https://github.com');
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));
}

ipcMain.on('app:focus-window', (event) => {
  if (!isTrustedIpcSender(event) || !mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

ipcMain.on('app:set-menu-labels', (event, labels) => {
  if (!isTrustedIpcSender(event)) return;
  if (!labels || typeof labels !== 'object') return;
  const next = { ...DEFAULT_MENU_LABELS };
  for (const key of Object.keys(DEFAULT_MENU_LABELS)) {
    if (typeof labels[key] === 'string' && labels[key].trim()) next[key] = labels[key];
  }
  menuLabels = next;
  applyAppMenu();
});

async function startLocalApi() {
  const entry = app.isPackaged
    // Bundled server is unpacked from the asar so Node's ESM loader can import it.
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'dist-server', 'server.mjs')
    : path.join(__dirname, '..', 'dist-server', 'server.mjs');

  process.env.NODE_ENV = 'production';
  process.env.NEXUS_DIST_DIR = path.join(app.getAppPath(), 'dist');
  // Build facts for the built-in updater: only an installed Windows build can
  // replace itself. The portable target sets PORTABLE_EXECUTABLE_FILE, which
  // the updater reads to answer "update by hand" instead.
  process.env.NEXUS_APP_VERSION = app.getVersion();
  process.env.NEXUS_APP_PACKAGED = '1';
  // The token goes to the server in code, never in process.env, so child
  // processes cannot read it.
  const sessionToken = crypto.randomBytes(32).toString('hex');

  const mod = await import(pathToFileURL(entry).href);
  const updaterOptions = { sessionToken, onUpdaterQuit: () => app.quit() };
  let handle;
  try {
    handle = await mod.startApiServer(STABLE_API_PORT, updaterOptions);
  } catch {
    handle = await mod.startApiServer(0, updaterOptions);
  }
  apiSessionToken = sessionToken;
  apiServer = handle;
  apiBase = `http://127.0.0.1:${handle.port}`;
  console.log(`[Nexus Optimizer] API local en ${apiBase}`);
  return apiBase;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 980,
    minHeight: 650,
    title: 'Nexus Optimizer',
    // `public/` is not packaged and nativeImage cannot decode SVG: use the PNG
    // that Vite copies into the build output.
    icon: path.join(__dirname, '../dist/pwa-512x512.png'),
    backgroundColor: '#000033',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      // No DevTools in a packaged build: nothing can open the inspector there,
      // shortcuts included. `npm run electron:dev` keeps them.
      devTools: isDev,
    },
    frame: false, // Frameless window to allow dragging via custom header
    resizable: true, // Allow resizing the application window with pointer
    autoHideMenuBar: true,
    show: false, // Show when ready to prevent flicker
  });

  applyAppMenu();

  // Remote pages must never load in this window: the preload bridge stays
  // attached across navigations, so a foreign page would inherit every IPC.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isTrustedPageUrl(url)) return;
    event.preventDefault();
    const external = parseExternalUrl(url);
    if (external) shell.openExternal(external.href).catch(() => {});
  });
  mainWindow.webContents.on('will-redirect', (event, url) => {
    if (!isTrustedPageUrl(url)) event.preventDefault();
  });

  // Load URL
  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else if (apiBase) {
    mainWindow.loadURL(apiBase);
  } else {
    // Degraded: the API did not start, so load the shell from disk and let the
    // panels that only need IPC keep working.
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  // Open external links in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const external = parseExternalUrl(url);
    if (external) shell.openExternal(external.href).catch(() => {});
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Every handler validates that the caller is the app's own main frame before
// running. A rejected call gets an error, never an action.
function registerIpc(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedIpcSender(event)) throw new Error('hostUntrustedSender');
    return handler(event, ...args);
  });
}

// Window controls IPC
registerIpc('app:minimize', () => {
  mainWindow?.minimize();
});

registerIpc('app:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});

registerIpc('app:close', () => {
  mainWindow?.close();
});

registerIpc('app:get-version', () => {
  return app.getVersion();
});

registerIpc('app:get-api-base', () => {
  return apiBase;
});

registerIpc('app:get-api-token', () => {
  return apiSessionToken;
});

registerIpc('app:get-elevation', async () => {
  const isAdmin = await detectAdmin();
  return { isAdmin, canElevate: process.platform === 'win32' };
});

registerIpc('app:is-packaged', () => {
  return app.isPackaged;
});

// Deep Real System IPC Handlers
registerIpc('system:get-installed-apps', async () => {
  return await getRealInstalledApps();
});

// The two halves of that list: the registry answers first, the Store packages
// come after it, so the screen shows programs before the packages arrive.
registerIpc('system:get-registered-apps', async () => {
  return await getRegisteredApps();
});

registerIpc('system:get-store-apps', async () => {
  return await getStoreApps();
});

registerIpc('system:get-drivers', async () => {
  return await getRealDrivers();
});

registerIpc('system:get-registry-issues', async () => {
  return await getRealRegistryIssues();
});

registerIpc('system:get-startup-items', async () => {
  return await getRealStartupItems();
});

registerIpc('system:uninstall-app', async (event, data) => {
  return await executeRealUninstall(data);
});

registerIpc('system:fix-registry-item', async (event, data) => {
  return await executeFixRegistryItem(data);
});

registerIpc('system:toggle-startup-item', async (event, data) => {
  return await executeToggleStartupItem(data);
});

registerIpc('system:run-clean', async (event, targets) => {
  return await executeDeepSystemClean(targets);
});

registerIpc('system:get-info', async () => {
  return await getRealSystemInfo();
});

registerIpc('system:get-processes', async () => {
  return await getRealProcesses();
});

registerIpc('system:get-disks', async () => {
  return await getRealDisks();
});

// The host purge neither runs nor measures anything: it answers "not measured".
registerIpc('system:purge-ram', async () => buildHostPurgeResult());

// Same PROTECTED_PROCESSES list as the local API: lsass.exe and the other
// critical processes are refused before taskkill runs.
registerKillProcessIpc({ handle: (channel, handler) => registerIpc(channel, handler) });

registerIpc('system:run-command', async (event, commandId) => {
  const definition = getCommandById(commandId);
  if (!definition) {
    throw new Error('hostCommandNotAllowed');
  }

  if (definition.inProcess) {
    const userInfo = os.userInfo();
    return definition.inProcess({
      platform: process.platform,
      type: os.type(),
      release: os.release(),
      arch: os.arch(),
      hostname: os.hostname(),
      username: userInfo.username,
      uptimeSec: os.uptime(),
      cpuCount: os.cpus().length
    });
  }

  const spec = definition.exec?.[process.platform];
  if (!spec) {
    throw new Error(`${definition.id} is not available on ${process.platform}.`);
  }

  const { stdout, stderr } = await execFileAsync(spec.bin, spec.args, {
    timeout: 10000,
    maxBuffer: 1024 * 1024,
    windowsHide: true
  });
  return (stdout || stderr || '').trim();
});

registerIpc('system:flush-dns', async () => {
  return await executeFlushDns();
});

registerIpc('system:tune-tcp', async () => {
  return await executeTuneTcp();
});

registerIpc('system:scan-drivers', async () => {
  return await executeScanDrivers();
});

registerIpc('system:open-system-restore', async () => {
  if (process.platform !== 'win32') return { success: false, errorKey: 'hostWindowsOnly' };
  // rstrui.exe stays open until the person closes it, so wait for the launch
  // only: 'spawn' means it started, 'error' means Windows did not run it.
  return await new Promise((resolve) => {
    const child = execFile('rstrui.exe', [], { windowsHide: false });
    child.once('spawn', () => resolve({ success: true }));
    child.once('error', (err) => resolve({ success: false, error: err.message }));
  });
});

registerIpc('system:open-external', async (event, url) => {
  const external = parseExternalUrl(url);
  if (!external) {
    return { success: false, error: 'URL not allowed. Only http and https links can be opened.' };
  }
  try {
    await shell.openExternal(external.href);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

app.whenReady().then(async () => {
  // Remember which Chromium temp copies already exist before this window loads.
  chromiumTempBaseline = snapshotChromiumTempFiles();

  // A read that a forced close cut leaves its temporary .ps1 in %TEMP%. This
  // app owns those names, so it clears its own leftovers when it starts.
  try {
    const removed = sweepStalePowerShellScripts();
    if (removed > 0) console.log(`[Nexus Optimizer] Scripts temporales viejos borrados: ${removed}`);
  } catch {
    // Cleanup never blocks startup.
  }

  // CSP for Electron (defense in depth)
  // Dev needs inline scripts: the Vite React preamble is injected inline, and
  // the strict policy would stop React from starting in this window.
  const scriptSrc = isDev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'";
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    let connectSrc = "'self'";
    if (isDev) {
      try {
        const dev = new URL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:3000');
        connectSrc = `'self' ${dev.origin} ws://${dev.host}`;
      } catch {
        connectSrc = "'self' http://localhost:3000 ws://localhost:3000";
      }
    } else if (apiBase) {
      connectSrc = `'self' ${new URL(apiBase).origin}`;
    }
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' https://fonts.gstatic.com data:; connect-src ${connectSrc}; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
        ]
      }
    });
  });

  try {
    const isAdmin = await detectAdmin();
    console.log(
      `[Nexus Optimizer] Privilegios: ${isAdmin
        ? 'administrador'
        : 'usuario estándar (las acciones del sistema pedirán elevación)'}`
    );
  } catch {
    // Detection is advisory: never block startup on it.
  }

  if (app.isPackaged) {
    try {
      await startLocalApi();
    } catch (err) {
      console.error('[Nexus Optimizer] No se pudo levantar la API local:', err);
    }
  }

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (apiServer) {
    // Fire and forget: the process is already leaving.
    apiServer.close().catch(() => {});
    apiServer = null;
  }
});

// Chromium helper processes may release their temp files just after the
// windows close; try at both quit stages so normal closes leave no copies.
app.on('will-quit', () => {
  cleanupOwnTempArtifacts();
});

app.on('quit', () => {
  cleanupOwnTempArtifacts();
});

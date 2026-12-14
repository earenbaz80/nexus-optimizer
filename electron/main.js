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
import { sweepStalePowerShellScripts } from '../src/shared/powerShellScript.js';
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

ipcMain.on('app:focus-window', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

ipcMain.on('app:set-menu-labels', (_event, labels) => {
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
  process.env.NEXUS_API_TOKEN = crypto.randomBytes(32).toString('hex');
  process.env.NEXUS_DIST_DIR = path.join(app.getAppPath(), 'dist');

  const mod = await import(pathToFileURL(entry).href);
  let handle;
  try {
    handle = await mod.startApiServer(STABLE_API_PORT);
  } catch {
    handle = await mod.startApiServer(0);
  }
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
    if (url.startsWith('https:') || url.startsWith('http:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Window controls IPC
ipcMain.handle('app:minimize', () => {
  mainWindow?.minimize();
});

ipcMain.handle('app:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});

ipcMain.handle('app:close', () => {
  mainWindow?.close();
});

ipcMain.handle('app:get-version', () => {
  return app.getVersion();
});

ipcMain.handle('app:get-api-base', () => {
  return apiBase;
});

ipcMain.handle('app:get-elevation', async () => {
  const isAdmin = await detectAdmin();
  return { isAdmin, canElevate: process.platform === 'win32' };
});

ipcMain.handle('app:is-packaged', () => {
  return app.isPackaged;
});

// Deep Real System IPC Handlers
ipcMain.handle('system:get-installed-apps', async () => {
  return await getRealInstalledApps();
});

// The two halves of that list: the registry answers first, the Store packages
// come after it, so the screen shows programs before the packages arrive.
ipcMain.handle('system:get-registered-apps', async () => {
  return await getRegisteredApps();
});

ipcMain.handle('system:get-store-apps', async () => {
  return await getStoreApps();
});

ipcMain.handle('system:get-drivers', async () => {
  return await getRealDrivers();
});

ipcMain.handle('system:get-registry-issues', async () => {
  return await getRealRegistryIssues();
});

ipcMain.handle('system:get-startup-items', async () => {
  return await getRealStartupItems();
});

ipcMain.handle('system:uninstall-app', async (event, data) => {
  return await executeRealUninstall(data);
});

ipcMain.handle('system:fix-registry-item', async (event, data) => {
  return await executeFixRegistryItem(data);
});

ipcMain.handle('system:toggle-startup-item', async (event, data) => {
  return await executeToggleStartupItem(data);
});

ipcMain.handle('system:run-clean', async (event, targets) => {
  return await executeDeepSystemClean(targets);
});

ipcMain.handle('system:get-info', async () => {
  return await getRealSystemInfo();
});

ipcMain.handle('system:get-processes', async () => {
  return await getRealProcesses();
});

ipcMain.handle('system:get-disks', async () => {
  return await getRealDisks();
});

// The host purge neither runs nor measures anything: it answers "not measured".
ipcMain.handle('system:purge-ram', async () => buildHostPurgeResult());

// Same PROTECTED_PROCESSES list as the local API: lsass.exe and the other
// critical processes are refused before taskkill runs.
registerKillProcessIpc(ipcMain);

ipcMain.handle('system:run-command', async (event, commandId) => {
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

ipcMain.handle('system:flush-dns', async () => {
  return await executeFlushDns();
});

ipcMain.handle('system:tune-tcp', async () => {
  return await executeTuneTcp();
});

ipcMain.handle('system:scan-drivers', async () => {
  return await executeScanDrivers();
});

ipcMain.handle('system:open-system-restore', async () => {
  if (process.platform !== 'win32') return { success: false, errorKey: 'hostWindowsOnly' };
  // rstrui.exe stays open until the person closes it, so wait for the launch
  // only: 'spawn' means it started, 'error' means Windows did not run it.
  return await new Promise((resolve) => {
    const child = execFile('rstrui.exe', [], { windowsHide: false });
    child.once('spawn', () => resolve({ success: true }));
    child.once('error', (err) => resolve({ success: false, error: err.message }));
  });
});

ipcMain.handle('system:open-external', async (event, url) => {
  try {
    await shell.openExternal(url);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

app.whenReady().then(async () => {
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
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self' http://127.0.0.1:* http://localhost:*`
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

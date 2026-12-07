import { app, BrowserWindow, ipcMain, shell, Menu, session } from 'electron';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath, pathToFileURL } from 'url';
import { execFile } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import {
  getRealInstalledApps, 
  getRealDrivers, 
  getRealRegistryIssues, 
  getRealStartupItems, 
  executeRealUninstall, 
  executeFixRegistryItem, 
  executeToggleStartupItem, 
  getRealSystemInfo,
  getRealProcesses,
  getRealDisks,
  executeKillProcess,
  executeFlushDns,
  executeTuneTcp,
  executeScanDrivers
} from './systemEngine.js';
import { getCommandById, COMMAND_IDS } from '../src/shared/commandCatalog.js';
import { detectAdmin } from '../src/shared/privileges.js';
import { executeDeepSystemClean } from '../src/shared/systemClean.js';
import { buildHostPurgeResult, sumWorkingSetKb } from '../src/shared/hostPurge.js';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
let mainWindow = null;
// The packaged app has no backend of its own: the API runs in this process on
// an ephemeral port and the window is loaded from that same origin, so the
// session cookie and the same-origin gate work exactly as they do on the web.
let apiServer = null;
let apiBase = null;

async function startLocalApi() {
  const entry = app.isPackaged
    // Bundled server is unpacked from the asar so Node's ESM loader can import it.
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'dist-server', 'server.mjs')
    : path.join(__dirname, '..', 'dist-server', 'server.mjs');

  process.env.NODE_ENV = 'production';
  process.env.NEXUS_API_TOKEN = crypto.randomBytes(32).toString('hex');
  process.env.NEXUS_DIST_DIR = path.join(app.getAppPath(), 'dist');

  const mod = await import(pathToFileURL(entry).href);
  const handle = await mod.startApiServer(0);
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

  // Custom application menu
  const menuTemplate = [
    {
      label: 'Sistema',
      submenu: [
        { label: 'Reiniciar Nexus Optimizer', accelerator: 'CmdOrCtrl+R', click: () => mainWindow?.reload() },
        { label: 'Alternar Pantalla Completa', accelerator: 'F11', click: () => mainWindow?.setFullScreen(!mainWindow.isFullScreen()) },
        { type: 'separator' },
        { label: 'Salir', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() }
      ]
    },
    {
      label: 'Herramientas',
      submenu: [
        // F12 only exists while developing; the packaged app ships without it.
        ...(isDev
          ? [
              { label: 'Herramientas de Desarrollador', accelerator: 'F12', click: () => mainWindow?.webContents.toggleDevTools() },
              { type: 'separator' }
            ]
          : []),
        { label: 'Zoom +', accelerator: 'CmdOrCtrl+Plus', role: 'zoomIn' },
        { label: 'Zoom -', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
        { label: 'Restablecer Zoom', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' }
      ]
    },
    {
      label: 'Ayuda',
      submenu: [
        {
          label: 'Acerca de Nexus Optimizer',
          click: () => {
            shell.openExternal('https://github.com');
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(menuTemplate);
  Menu.setApplicationMenu(menu);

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

/** Working set of Nexus' own processes, in KB; null when Electron cannot report it. */
function appWorkingSetKb() {
  try {
    return sumWorkingSetKb(app.getAppMetrics());
  } catch {
    return null;
  }
}

/**
 * Trims the working set of this app's processes, not the whole host. The PIDs
 * are the ones Electron reports for itself, so no other program is touched.
 */
async function trimAppWorkingSets() {
  const pids = app.getAppMetrics()
    .map((metric) => metric.pid)
    .filter((pid) => Number.isInteger(pid) && pid > 0);

  if (pids.length === 0) {
    return { ok: false, message: 'Electron no reportó los procesos de la app' };
  }

  const script = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "Add-Type -Namespace Nexus -Name Psapi -MemberDefinition '[DllImport(\"psapi.dll\", SetLastError = true)] public static extern bool EmptyWorkingSet(IntPtr hProcess);'",
    `foreach ($target in @(${pids.join(',')})) {`,
    '  $proc = Get-Process -Id $target',
    '  if ($proc) { [void][Nexus.Psapi]::EmptyWorkingSet($proc.Handle) }',
    '}'
  ].join('\n');

  await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    timeout: 15000,
    windowsHide: true
  });

  // Let the OS update the working-set counters before reading them again.
  await new Promise((resolve) => setTimeout(resolve, 250));
  return { ok: true };
}

ipcMain.handle('system:purge-ram', async () => {
  const beforeKb = appWorkingSetKb();

  let trim = { ok: false };
  if (process.platform === 'win32') {
    try {
      trim = await trimAppWorkingSets();
    } catch (err) {
      trim = { ok: false, message: err.message };
    }
  }

  // Only what was really measured; the result says when it could not measure.
  return buildHostPurgeResult({
    platform: process.platform,
    trim,
    beforeKb,
    afterKb: appWorkingSetKb()
  });
});

ipcMain.handle('system:kill-process', async (event, pid) => {
  return await executeKillProcess(pid);
});

ipcMain.handle('system:run-command', async (event, commandId) => {
  const definition = getCommandById(commandId);
  if (!definition) {
    throw new Error(`Comando no permitido. Disponibles: ${COMMAND_IDS.join(', ')}`);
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
    throw new Error(`"${definition.id}" no está disponible en ${process.platform}.`);
  }

  const { stdout, stderr } = await execFileAsync(spec.bin, spec.args, {
    timeout: 10000,
    maxBuffer: 1024 * 1024,
    windowsHide: true
  });
  return (stdout || stderr || '[Comando ejecutado sin salida]').trim();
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
  try {
    if (process.platform === 'win32') {
      execFile('rstrui.exe', [], { windowsHide: false });
      return { success: true };
    }
    return { success: false, error: 'Solo disponible en Windows.' };
  } catch (err) {
    return { success: false, error: err.message };
  }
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
  // CSP for Electron (defense in depth)
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self' http://127.0.0.1:* http://localhost:*"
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

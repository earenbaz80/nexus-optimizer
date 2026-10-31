const { app, BrowserWindow, shell } = require('electron');
const path = require('path');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    title: "Nexus Optimizer",
    autoHideMenuBar: true, // Oculta la barra de menú clásica para dar aspecto nativo de consola
    backgroundColor: '#000055', // Fondo azul clásico Nexus Optimizer para evitar destello blanco al cargar
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    }
  });

  // Si está empaquetado o en producción carga el archivo construido
  const isProd = app.isPackaged || process.env.NODE_ENV === 'production';
  
  if (isProd) {
    mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
  } else {
    // En desarrollo apunta al servidor local de Vite
    mainWindow.loadURL('http://localhost:3000');
    // mainWindow.webContents.openDevTools();
  }

  // Abrir enlaces externos en el navegador nativo del sistema en vez de dentro de Electron
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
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

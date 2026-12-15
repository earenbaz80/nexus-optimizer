const { contextBridge, ipcRenderer } = require('electron');

// Expose safe Electron APIs to renderer process
contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  minimize: () => ipcRenderer.invoke('app:minimize'),
  maximize: () => ipcRenderer.invoke('app:maximize'),
  close: () => ipcRenderer.invoke('app:close'),
  focusWindow: () => ipcRenderer.send('app:focus-window'),
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  isPackaged: () => ipcRenderer.invoke('app:is-packaged'),
  // Base URL of the API the main process started; the session cookie is
  // bound to that origin, so the renderer must use it instead of guessing.
  getApiBase: () => ipcRenderer.invoke('app:get-api-base'),
  // Per-process token the local API expects in the X-Nexus-Token header.
  getApiToken: () => ipcRenderer.invoke('app:get-api-token'),
  getElevation: () => ipcRenderer.invoke('app:get-elevation'),
  // The app menu is native; the renderer sends its labels in the active language.
  setMenuLabels: (labels) => ipcRenderer.send('app:set-menu-labels', labels),

  // Real System Deep Inspection & Execution APIs
  getSystemInfo: () => ipcRenderer.invoke('system:get-info'),
  getInstalledApps: () => ipcRenderer.invoke('system:get-installed-apps'),
  getRegisteredApps: () => ipcRenderer.invoke('system:get-registered-apps'),
  getStoreApps: () => ipcRenderer.invoke('system:get-store-apps'),
  getDrivers: () => ipcRenderer.invoke('system:get-drivers'),
  getRegistryIssues: () => ipcRenderer.invoke('system:get-registry-issues'),
  getStartupItems: () => ipcRenderer.invoke('system:get-startup-items'),
  getProcesses: () => ipcRenderer.invoke('system:get-processes'),
  getDisks: () => ipcRenderer.invoke('system:get-disks'),
  purgeRam: () => ipcRenderer.invoke('system:purge-ram'),
  killProcess: (pid) => ipcRenderer.invoke('system:kill-process', pid),
  uninstallApp: (data) => ipcRenderer.invoke('system:uninstall-app', data),
  fixRegistryItem: (data) => ipcRenderer.invoke('system:fix-registry-item', data),
  toggleStartupItem: (data) => ipcRenderer.invoke('system:toggle-startup-item', data),
  runSystemClean: (targets) => ipcRenderer.invoke('system:run-clean', targets),
  runCommand: (commandId) => ipcRenderer.invoke('system:run-command', commandId),
  flushDns: () => ipcRenderer.invoke('system:flush-dns'),
  tuneTcp: () => ipcRenderer.invoke('system:tune-tcp'),
  scanDriversNative: () => ipcRenderer.invoke('system:scan-drivers'),
  openSystemRestore: () => ipcRenderer.invoke('system:open-system-restore'),
  openExternal: (url) => ipcRenderer.invoke('system:open-external', url),
});

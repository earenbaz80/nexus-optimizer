/**
 * Shared Windows tweaks inspired by ChrisTitusTech/winutil.
 * Each tweak has: id, name, description, category, type (registry|service|script),
 * and apply/undo actions.
 *
 * Security invariant: registry paths/values are validated before execution.
 * Scripts are executed via execFile (no shell interpolation).
 */

export const TWEAK_CATEGORIES = {
  ESSENTIAL: 'Essential Tweaks',
  ADVANCED: 'Advanced Tweaks',
  CUSTOMIZE: 'Customize Preferences',
};

export const TWEAKS = [
  {
    id: 'wu-disable-auto-update',
    name: 'Windows Update - Disable Auto Update',
    description: 'Disables automatic Windows updates (requires manual check).',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', name: 'AUOptions', value: '1', type: 'DWord' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', name: 'NoAutoUpdate', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'wu-disable-driver-updates',
    name: 'Windows Update - Disable Driver Updates',
    description: 'Prevents Windows Update from installing driver updates.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate', name: 'ExcludeWUDriversInQualityUpdate', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'wu-pause-updates',
    name: 'Windows Update - Pause Updates (35 days)',
    description: 'Pauses Windows updates for 35 days.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'script',
    applyScript: 'reg add "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v PauseFeatureUpdatesStartTime /t REG_SZ /d "" /f; reg add "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v PauseQualityUpdatesStartTime /t REG_SZ /d "" /f',
    undoScript: 'reg delete "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v PauseFeatureUpdatesStartTime /f; reg delete "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v PauseQualityUpdatesStartTime /f',
  },
  // === PRIVACY & TELEMETRY ===
  {
    id: 'cortana-disable',
    name: 'Cortana - Disable',
    description: 'Disables Cortana search and voice assistant.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Search', name: 'AllowCortana', value: '0', type: 'DWord' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search', name: 'CortanaConsent', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'location-disable',
    name: 'Location Tracking - Disable',
    description: 'Disables location tracking and location-based services.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location', name: 'Value', value: 'Deny', type: 'String' },
    ],
    services: [
      { name: 'lfsvc', startupType: 'Disabled' },
    ],
  },
  {
    id: 'advertising-disable',
    name: 'Advertising ID - Disable',
    description: 'Disables advertising ID and targeted ads.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo', name: 'Enabled', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'feedback-disable',
    name: 'Feedback & Diagnostics - Disable',
    description: 'Disables Windows feedback prompts.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Siuf\\Rules', name: 'NumberOfSIUFInPeriod', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'search-highlights-disable',
    name: 'Search Highlights - Disable',
    description: 'Disables search highlights and web results in Start menu search.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\SearchSettings', name: 'IsDynamicSearchBoxEnabled', value: '0', type: 'DWord' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Search', name: 'DisableWebSearch', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'clipboard-history-disable',
    name: 'Clipboard History - Disable',
    description: 'Disables clipboard history and cloud sync.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Clipboard', name: 'EnableClipboardHistory', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'tips-disable',
    name: 'Windows Tips & Suggestions - Disable',
    description: 'Disables tips, tricks, and suggestions in Windows.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SubscribedContent-338388Enabled', value: '0', type: 'DWord' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SubscribedContent-338389Enabled', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'consumer-features-disable',
    name: 'Consumer Features - Disable',
    description: 'Stops promoted app installs and reduces app suggestions from Microsoft Store.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', name: 'DisableWindowsConsumerFeatures', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'delivery-optimization-disable',
    name: 'Delivery Optimization - Disable',
    description: 'Stops Windows from using your bandwidth to upload updates to other PCs.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization', name: 'DODownloadMode', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'background-apps-disable',
    name: 'Background Apps - Disable',
    description: 'Disables Microsoft Store apps from running in the background.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications', name: 'GlobalUserDisabled', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'storage-sense-disable',
    name: 'Storage Sense - Disable',
    description: 'Disables automatic deletion of temp files by Storage Sense.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\StorageSense\\Parameters\\StoragePolicy', name: '01', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'wu-disable-auto-update',
    name: 'Windows Update - Disable Auto Update',
    description: 'Disables automatic Windows updates (requires manual check).',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', name: 'AUOptions', value: '1', type: 'DWord' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', name: 'NoAutoUpdate', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'wu-disable-driver-updates',
    name: 'Windows Update - Disable Driver Updates',
    description: 'Prevents Windows Update from installing driver updates.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate', name: 'ExcludeWUDriversInQualityUpdate', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'file-extensions-show',
    name: 'File Extensions - Show in Explorer',
    description: 'Shows .file extensions in Explorer (.exe, .png, etc.).',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'HideFileExt', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'end-task-taskbar',
    name: 'End Task With Right Click - Enable',
    description: 'Enables option to end task when right-clicking a program in the taskbar.',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings', name: 'TaskbarEndTask', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'right-click-menu-classic',
    name: 'Right-Click Menu - Classic (Windows 11)',
    description: 'Restores the classic context menu when right-clicking in File Explorer.',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'script',
    applyScript: 'New-Item -Path "HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}" -Name InprocServer32 -Value "" -Force; Stop-Process -Name explorer -Force',
    undoScript: 'Remove-Item -Path "HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}" -Recurse -Force',
  },
  {
    id: 'dark-mode-windows',
    name: 'Dark Theme for Windows',
    description: 'Enables dark mode for system and applications.',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'AppsUseLightTheme', value: '0', type: 'DWord' },
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'SystemUsesLightTheme', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'telemetry-disable',
    name: 'Telemetry - Disable',
    description: 'Disables Microsoft Telemetry (diagtrack, WerSvc services and registry keys).',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection', name: 'AllowTelemetry', value: '0', type: 'DWord' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo', name: 'Enabled', value: '0', type: 'DWord' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy', name: 'TailoredExperiencesWithDiagnosticDataEnabled', value: '0', type: 'DWord' },
    ],
    services: [
      { name: 'diagtrack', startupType: 'Disabled' },
      { name: 'WerSvc', startupType: 'Disabled' },
    ],
  },
  {
    id: 'hibernation-disable',
    name: 'Hibernation - Disable',
    description: 'Disables hibernation to free up disk space (hiberfil.sys).',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'script',
    applyScript: 'powercfg.exe /hibernate off',
    undoScript: 'powercfg.exe /hibernate on',
  },
  {
    id: 'widgets-remove',
    name: 'Widgets - Remove',
    description: 'Removes Windows 11 widgets (WebExperience pack).',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'script',
    applyScript: 'Get-Process *Widget* -ErrorAction SilentlyContinue | Stop-Process -Force; Get-AppxPackage MicrosoftWindows.Client.WebExperience -AllUsers | Remove-AppxPackage -AllUsers',
    undoScript: 'winget install Microsoft.WidgetsPlatformRuntime --source winget',
  },
  {
    id: 'activity-disable',
    name: 'Activity History - Disable',
    description: 'Stops Windows from publishing or uploading user activities.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', name: 'EnableActivityFeed', value: '1', type: 'DWord' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', name: 'PublishUserActivities', value: '0', type: 'DWord' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', name: 'UploadUserActivities', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'consumer-features-disable',
    name: 'Consumer Features - Disable',
    description: 'Stops promoted app installs and reduces app suggestions from Microsoft Store.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', name: 'DisableWindowsConsumerFeatures', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'delivery-optimization-disable',
    name: 'Delivery Optimization - Disable',
    description: 'Stops Windows from using your bandwidth to upload updates to other PCs.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization', name: 'DODownloadMode', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'background-apps-disable',
    name: 'Background Apps - Disable',
    description: 'Disables Microsoft Store apps from running in the background.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications', name: 'GlobalUserDisabled', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'storage-sense-disable',
    name: 'Storage Sense - Disable',
    description: 'Disables automatic deletion of temp files by Storage Sense.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\StorageSense\\Parameters\\StoragePolicy', name: '01', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'right-click-menu-classic',
    name: 'Right-Click Menu - Classic (Windows 11)',
    description: 'Restores the classic context menu when right-clicking in File Explorer.',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'script',
    applyScript: 'New-Item -Path "HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}" -Name InprocServer32 -Value "" -Force; Stop-Process -Name explorer -Force',
    undoScript: 'Remove-Item -Path "HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}" -Recurse -Force',
  },
  {
    id: 'file-extensions-show',
    name: 'File Extensions - Show in Explorer',
    description: 'Shows .file extensions in Explorer (.exe, .png, etc.).',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'HideFileExt', value: '0', type: 'DWord' },
    ],
  },
  {
    id: 'end-task-taskbar',
    name: 'End Task With Right Click - Enable',
    description: 'Enables option to end task when right-clicking a program in the taskbar.',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings', name: 'TaskbarEndTask', value: '1', type: 'DWord' },
    ],
  },
  {
    id: 'dark-mode-windows',
    name: 'Dark Theme for Windows',
    description: 'Enables dark mode for system and applications.',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'AppsUseLightTheme', value: '0', type: 'DWord' },
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'SystemUsesLightTheme', value: '0', type: 'DWord' },
    ],
    invokeScript: 'Invoke-WinUtilExplorerUpdate',
  },
  {
    id: 'disk-cleanup',
    name: 'Disk Cleanup - Run',
    description: 'Runs Disk Cleanup on Drive C: and removes old Windows Updates.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'script',
    applyScript: 'cleanmgr.exe /d C: /VERYLOWDISK; Dism.exe /online /Cleanup-Image /StartComponentCleanup /ResetBase',
  },
  {
    id: 'temp-files-remove',
    name: 'Temporary Files - Remove',
    description: 'Erases TEMP folders.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'script',
    applyScript: 'Remove-Item -Path "$Env:Temp\\*" -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item -Path "$Env:SystemRoot\\Temp\\*" -Recurse -Force -ErrorAction SilentlyContinue',
  },
  {
    id: 'ipv6-disable',
    name: 'IPv6 - Disable',
    description: 'Disables IPv6 on all network adapters.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip6\\Parameters', name: 'DisabledComponents', value: '255', type: 'DWord' },
    ],
    invokeScript: 'Disable-NetAdapterBinding -Name * -ComponentID ms_tcpip6',
    undoScript: 'Enable-NetAdapterBinding -Name * -ComponentID ms_tcpip6',
  },
];

export function getTweakById(id) {
  return TWEAKS.find((t) => t.id === id) || null;
}

export function getTweaksByCategory(category) {
  return TWEAKS.filter((t) => t.category === category);
}
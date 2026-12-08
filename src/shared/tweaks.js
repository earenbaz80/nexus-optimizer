/**
 * Shared Windows tweaks for system optimization.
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
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', name: 'AUOptions', value: '1', type: 'REG_DWORD' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', name: 'NoAutoUpdate', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'wu-disable-driver-updates',
    name: 'Windows Update - Disable Driver Updates',
    description: 'Prevents Windows Update from installing driver updates.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate', name: 'ExcludeWUDriversInQualityUpdate', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'wu-pause-updates',
    name: 'Windows Update - Pause Updates (35 days)',
    description: 'Pauses Windows updates for 35 days.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'script',
    // `reg add … /d "" /f` escribe "/f" como dato: PowerShell descarta el argumento
    // vacío y `reg` toma el siguiente modificador como valor. New-ItemProperty
    // escribe el REG_SZ vacío de verdad.
    // Windows pauses by expiry dates, not by an empty start value: the old
    // script wrote "" and the UI still claimed 35 days. Compute the real window.
    applyScript: '$s = (Get-Date).ToUniversalTime(); $e = $s.AddDays(35); $fmt = "yyyy-MM-ddTHH:mm:ssZ"; $path = "HKLM:\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings"; New-ItemProperty -Path $path -Name PauseFeatureUpdatesStartTime -Value $s.ToString($fmt) -PropertyType String -Force | Out-Null; New-ItemProperty -Path $path -Name PauseFeatureUpdatesEndTime -Value $e.ToString($fmt) -PropertyType String -Force | Out-Null; New-ItemProperty -Path $path -Name PauseQualityUpdatesStartTime -Value $s.ToString($fmt) -PropertyType String -Force | Out-Null; New-ItemProperty -Path $path -Name PauseQualityUpdatesEndTime -Value $e.ToString($fmt) -PropertyType String -Force | Out-Null; New-ItemProperty -Path $path -Name PauseUpdatesExpiryTime -Value $e.ToString($fmt) -PropertyType String -Force | Out-Null',
    undoScript: 'reg delete "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v PauseFeatureUpdatesStartTime /f; reg delete "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v PauseFeatureUpdatesEndTime /f; reg delete "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v PauseQualityUpdatesStartTime /f; reg delete "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v PauseQualityUpdatesEndTime /f; reg delete "HKLM\\SOFTWARE\\Microsoft\\WindowsUpdate\\UX\\Settings" /v PauseUpdatesExpiryTime /f',
  },
  // === PRIVACY & TELEMETRY ===
  {
    id: 'cortana-disable',
    name: 'Cortana - Disable',
    description: 'Disables Cortana search and voice assistant.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Search', name: 'AllowCortana', value: '0', type: 'REG_DWORD' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search', name: 'CortanaConsent', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'location-disable',
    name: 'Location Tracking - Disable',
    description: 'Disables location tracking and location-based services.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location', name: 'Value', value: 'Deny', type: 'REG_SZ' },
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
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo', name: 'Enabled', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'feedback-disable',
    name: 'Feedback & Diagnostics - Disable',
    description: 'Disables Windows feedback prompts.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Siuf\\Rules', name: 'NumberOfSIUFInPeriod', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'search-highlights-disable',
    name: 'Search Highlights - Disable',
    description: 'Disables search highlights and web results in Start menu search.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\SearchSettings', name: 'IsDynamicSearchBoxEnabled', value: '0', type: 'REG_DWORD' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Search', name: 'DisableWebSearch', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'clipboard-history-disable',
    name: 'Clipboard History - Disable',
    description: 'Disables clipboard history and cloud sync.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Clipboard', name: 'EnableClipboardHistory', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'tips-disable',
    name: 'Windows Tips & Suggestions - Disable',
    description: 'Disables tips, tricks, and suggestions in Windows.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SubscribedContent-338388Enabled', value: '0', type: 'REG_DWORD' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SubscribedContent-338389Enabled', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'consumer-features-disable',
    name: 'Consumer Features - Disable',
    description: 'Stops promoted app installs and reduces app suggestions from Microsoft Store.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', name: 'DisableWindowsConsumerFeatures', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'delivery-optimization-disable',
    name: 'Delivery Optimization - Disable',
    description: 'Stops Windows from using your bandwidth to upload updates to other PCs.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization', name: 'DODownloadMode', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'background-apps-disable',
    name: 'Background Apps - Disable',
    description: 'Disables Microsoft Store apps from running in the background.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications', name: 'GlobalUserDisabled', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'storage-sense-disable',
    name: 'Storage Sense - Disable',
    description: 'Disables automatic deletion of temp files by Storage Sense.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\StorageSense\\Parameters\\StoragePolicy', name: '01', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'file-extensions-show',
    name: 'File Extensions - Show in Explorer',
    description: 'Shows .file extensions in Explorer (.exe, .png, etc.).',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', name: 'HideFileExt', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'end-task-taskbar',
    name: 'End Task With Right Click - Enable',
    description: 'Enables option to end task when right-clicking a program in the taskbar.',
    category: TWEAK_CATEGORIES.CUSTOMIZE,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings', name: 'TaskbarEndTask', value: '1', type: 'REG_DWORD' },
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
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'AppsUseLightTheme', value: '0', type: 'REG_DWORD' },
      { path: 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'SystemUsesLightTheme', value: '0', type: 'REG_DWORD' },
    ],
  },
  // === PRIVACY & TELEMETRY (additional) ===
  {
    id: 'recall-disable',
    name: 'Windows Recall - Disable',
    description: 'Disables Windows Recall (AI screenshot feature).',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI', name: 'DisableAIFeatures', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'copilot-disable',
    name: 'Copilot - Disable',
    description: 'Disables Windows Copilot AI assistant.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\WindowsCopilot', name: 'TurnOffWindowsCopilot', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'gamebar-disable',
    name: 'Xbox Game Bar - Disable',
    description: 'Disables Xbox Game Bar overlay.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR', name: 'AppCaptureEnabled', value: '0', type: 'REG_DWORD' },
      { path: 'HKCU:\\Software\\Microsoft\\GameBar', name: 'UseNexusForGameBarEnabled', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'spotlight-disable',
    name: 'Windows Spotlight - Disable',
    description: 'Disables Windows Spotlight on lock screen.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\CloudContent', name: 'DisableWindowsSpotlightFeatures', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'lockscreen-ads-disable',
    name: 'Lock Screen Ads - Disable',
    description: 'Disables ads and tips on lock screen.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'RotatingLockScreenEnabled', value: '0', type: 'REG_DWORD' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SubscribedContent-338387Enabled', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'suggested-apps-disable',
    name: 'Suggested Apps - Disable',
    description: 'Disables suggested apps in Start menu.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', name: 'SystemPaneSuggestionsEnabled', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'bing-search-disable',
    name: 'Bing Search - Disable',
    description: 'Disables Bing search in Start menu.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Search', name: 'BingSearchEnabled', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'inking-typing-disable',
    name: 'Inking & Typing - Disable',
    description: 'Disables inking and typing personalization.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\InputPersonalization', name: 'RestrictImplicitInkCollection', value: '1', type: 'REG_DWORD' },
      { path: 'HKCU:\\Software\\Microsoft\\InputPersonalization', name: 'RestrictImplicitTextCollection', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'tailored-experiences-disable',
    name: 'Tailored Experiences - Disable',
    description: 'Disables tailored experiences with diagnostic data.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy', name: 'TailoredExperiencesWithDiagnosticDataEnabled', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'error-reporting-disable',
    name: 'Error Reporting - Disable',
    description: 'Disables Windows Error Reporting.',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\Windows Error Reporting', name: 'Disabled', value: '1', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'ceip-disable',
    name: 'Customer Experience Improvement Program - Disable',
    description: 'Disables CEIP (Customer Experience Improvement Program).',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\SQMClient\\Windows', name: 'CEIPEnable', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'sync-settings-disable',
    name: 'Settings Sync - Disable',
    description: 'Disables sync of settings across devices.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\SettingSync', name: 'SyncPolicy', value: '5', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'edge-telemetry-disable',
    name: 'Edge Telemetry - Disable',
    description: 'Disables telemetry and data collection in Microsoft Edge.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'MetricsReportingEnabled', value: '0', type: 'REG_DWORD' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge', name: 'SendSiteInfoToImproveServices', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'chrome-telemetry-disable',
    name: 'Chrome Telemetry - Disable',
    description: 'Disables telemetry and data collection in Google Chrome.',
    category: TWEAK_CATEGORIES.ADVANCED,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Google\\Chrome', name: 'MetricsReportingEnabled', value: '0', type: 'REG_DWORD' },
    ],
  },
  {
    id: 'telemetry-disable',
    name: 'Telemetry - Disable',
    description: 'Disables Microsoft Telemetry (diagtrack, WerSvc services and registry keys).',
    category: TWEAK_CATEGORIES.ESSENTIAL,
    type: 'registry',
    entries: [
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection', name: 'AllowTelemetry', value: '0', type: 'REG_DWORD' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo', name: 'Enabled', value: '0', type: 'REG_DWORD' },
      { path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Privacy', name: 'TailoredExperiencesWithDiagnosticDataEnabled', value: '0', type: 'REG_DWORD' },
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
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', name: 'EnableActivityFeed', value: '1', type: 'REG_DWORD' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', name: 'PublishUserActivities', value: '0', type: 'REG_DWORD' },
      { path: 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', name: 'UploadUserActivities', value: '0', type: 'REG_DWORD' },
    ],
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
      { path: 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip6\\Parameters', name: 'DisabledComponents', value: '255', type: 'REG_DWORD' },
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
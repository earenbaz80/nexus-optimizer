import os from 'os';
import fs from 'fs';
import { exec, execFileSync } from 'child_process';
import { promisify } from 'util';
import { runPowerShellSlot, POWER_SHELL_PRIORITY } from './powerShellGate.js';

const execAsync = promisify(exec);

/** @type {any} */
export let cachedWinHw = null;
let lastWinHwFetchTime = 0;

/**
 * One snapshot at a time. The temperature retries ask every 500 ms while the
 * first snapshot is still running, and each ask used to spawn its own WMI
 * child: six children during the boot, all asking the same thing and holding
 * the slots the lists needed.
 * @type {Promise<any> | null}
 */
let inFlightHw = null;

/**
 * Windows hardware cache (WMI via PowerShell). Valid for 45s, then refetched.
 * Returns the cached object or null when unavailable. Never fabricates fallbacks.
 */
export async function getWindowsHardwareCached() {
  if (process.platform !== 'win32') return null;
  const now = Date.now();
  if (cachedWinHw && now - lastWinHwFetchTime < 45000) {
    return cachedWinHw;
  }
  if (inFlightHw) return inFlightHw;
  inFlightHw = fetchWindowsHardware(now).finally(() => {
    inFlightHw = null;
  });
  return inFlightHw;
}

async function fetchWindowsHardware(now) {
  try {
    const psScript = `
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'SilentlyContinue'

$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1 Manufacturer, Name, Caption, Description, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, L3CacheSize, AddressWidth, DataWidth, VirtualizationFirmwareEnabled, VMMonitorModeExtensions
$system = Get-CimInstance Win32_ComputerSystem | Select-Object -First 1 SystemType
$ram = Get-CimInstance Win32_OperatingSystem | Select-Object -First 1 TotalVisibleMemorySize, FreePhysicalMemory, TotalVirtualMemorySize, FreeVirtualMemory
$gpus = @(Get-CimInstance Win32_VideoController | Select-Object Name, AdapterRAM, DriverVersion, CurrentRefreshRate, AdapterCompatibility, PNPDeviceID)
# Prefer the physical display adapter over virtual monitors.
$gpu = $gpus | Sort-Object @{Expression={
  $score = 0
  if ($_.PNPDeviceID -like 'PCI\\*') { $score += 4 }
  if ($_.AdapterRAM -gt 0) { $score += 2 }
  if ($_.Name -and $_.Name -notmatch 'Virtual|Remote|Basic') { $score += 1 }
  $score
};Descending=$true}, @{Expression={ [int64]($_.AdapterRAM) };Descending=$true} | Select-Object -First 1
$physMem = @(Get-CimInstance Win32_PhysicalMemory | Select-Object SMBIOSMemoryType, Speed, ConfiguredClockSpeed, Capacity, Manufacturer, DeviceLocator)
$temp = (Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation -ErrorAction SilentlyContinue | Select-Object -First 1 Temperature).Temperature
$disk = Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq "_Total" } | Select-Object -First 1 DiskReadBytesPerSec, DiskWriteBytesPerSec, PercentDiskTime
# GPU temperature: vendor tool first, then a hardware monitor's WMI sensors.
# No value when no sensor answers: null, never an estimate.
$gpuTemp = $null
try {
  $smi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
  if ($smi) {
    $raw = & $smi.Source --query-gpu=temperature.gpu --format=csv,noheader,nounits 2>$null | Select-Object -First 1
    if ($raw -match '^\\s*\\d+(?:\\.\\d+)?\\s*$') { $gpuTemp = [int][math]::Round([double]$raw.Trim()) }
  }
} catch {}
if ($null -eq $gpuTemp) {
  foreach ($ns in @('root/LibreHardwareMonitor', 'root/OpenHardwareMonitor')) {
    try {
      $sensor = Get-CimInstance -Namespace $ns -ClassName Sensor -ErrorAction Stop | Where-Object { $_.SensorType -eq 'Temperature' -and $_.Name -match 'GPU' } | Select-Object -First 1
      if ($sensor -and $sensor.Value -gt 0) { $gpuTemp = [int][math]::Round($sensor.Value); break }
    } catch {}
  }
}

[PSCustomObject]@{
  cpu = $cpu
  system = $system
  ram = $ram
  gpu = $gpu
  physMem = $physMem
  temp = $temp
  gpuTemp = $gpuTemp
  disk = $disk
} | ConvertTo-Json -Depth 4 -Compress
`;
    const b64 = Buffer.from(psScript, 'utf16le').toString('base64');
    const { stdout } = await runPowerShellSlot(
      () =>
        execAsync(`powershell.exe -NoProfile -NonInteractive -EncodedCommand ${b64}`, {
          maxBuffer: 1024 * 1024 * 10,
          timeout: 12000
        }),
      POWER_SHELL_PRIORITY.INTERACTIVE
    );
    if (stdout && stdout.trim()) {
      cachedWinHw = JSON.parse(stdout.trim());
      lastWinHwFetchTime = now;
      return cachedWinHw;
    }
  } catch (err) {
    console.warn('Windows hardware inspection warning:', err && err.message ? err.message : err);
  }
  return cachedWinHw;
}

// No eager query here: this module is also loaded by the local API server, and
// that copy spawned its own WMI snapshot at start for a port the window was
// not reading yet. The first caller (`getRealSystemInfo`) starts the read.

/**
 * Real CPU details. Uses cached WMI data on Windows, /proc/cpuinfo on Linux.
 * Returns nulls when information is unavailable — never fabricates.
 */
export function getRealCpuDetails() {
  const cpus = os.cpus();
  const baseSpeed = (cpus[0] && cpus[0].speed) || 0;
  let modelName = (cpus[0] && cpus[0].model ? cpus[0].model.trim() : '') || null;
  let vendor = null;
  let family = null;
  let model = null;
  let stepping = null;
  let mhz = baseSpeed || null;
  let cacheKb = null;
  let cores = null;
  let siblings = (cpus.length) || null;
  let bogomips = null;
  let clflush = null;
  let addressSizes = null;
  let virtualization = null;
  let virtualizationEnabled = null;
  let flags = null;

  if (process.platform === 'win32' && cachedWinHw && cachedWinHw.cpu) {
    const c = cachedWinHw.cpu;
    if (c.Manufacturer) vendor = c.Manufacturer;
    if (c.Name) modelName = c.Name.trim();
    if (c.NumberOfCores) cores = c.NumberOfCores;
    if (c.NumberOfLogicalProcessors) siblings = c.NumberOfLogicalProcessors;
    if (c.MaxClockSpeed) mhz = c.MaxClockSpeed;
    if (c.L3CacheSize) cacheKb = c.L3CacheSize;
    if (c.AddressWidth && c.DataWidth) {
      addressSizes = `${c.AddressWidth}-bit virtual / ${c.DataWidth}-bit physical`;
    }
    const caption = `${c.Caption ?? ''} ${c.Description ?? ''}`;
    const match = caption.match(/Family\s+(\d+)\s+Model\s+(\d+)\s+Stepping\s+(\d+)/i);
    if (match) {
      family = match[1];
      model = match[2];
      stepping = match[3];
    }
    if (vendor && vendor.toLowerCase().includes('intel')) {
      virtualization = 'Intel VT-x';
    } else if (vendor && vendor.toLowerCase().includes('amd')) {
      virtualization = 'AMD-V / SVM';
    }
    if (typeof c.VirtualizationFirmwareEnabled === 'boolean') {
      virtualizationEnabled = c.VirtualizationFirmwareEnabled;
    } else if (typeof c.VMMonitorModeExtensions === 'boolean') {
      virtualizationEnabled = c.VMMonitorModeExtensions;
    }
  } else if (process.platform === 'linux') {
    try {
      if (fs.existsSync('/proc/cpuinfo')) {
        const raw = fs.readFileSync('/proc/cpuinfo', 'utf8');
        const sections = raw.trim().split(/\n\s*\n/);
        const cpu0 = {};
        if (sections[0]) {
          sections[0].split('\n').forEach((line) => {
            const idx = line.indexOf(':');
            if (idx === -1) return;
            const k = line.slice(0, idx).trim();
            const v = line.slice(idx + 1).trim();
            if (k && v) cpu0[k] = v;
          });
        }
        if (cpu0['vendor_id']) vendor = cpu0['vendor_id'];
        if (cpu0['model name'] && cpu0['model name'] !== 'unknown') modelName = cpu0['model name'];
        if (cpu0['cpu family']) family = cpu0['cpu family'];
        if (cpu0['model']) model = cpu0['model'];
        if (cpu0['stepping'] && cpu0['stepping'] !== 'unknown') stepping = cpu0['stepping'];
        if (cpu0['cpu MHz']) {
          const parsed = parseFloat(cpu0['cpu MHz']);
          if (!Number.isNaN(parsed)) mhz = parsed;
        }
        if (cpu0['cache size']) {
          const parsed = parseInt(cpu0['cache size'], 10);
          if (!Number.isNaN(parsed)) cacheKb = parsed;
        }
        if (cpu0['cpu cores']) {
          const parsed = parseInt(cpu0['cpu cores'], 10);
          if (!Number.isNaN(parsed)) cores = parsed;
        }
        if (cpu0['siblings']) {
          const parsed = parseInt(cpu0['siblings'], 10);
          if (!Number.isNaN(parsed)) siblings = parsed;
        }
        if (cpu0['bogomips']) {
          const parsed = parseFloat(cpu0['bogomips']);
          if (!Number.isNaN(parsed)) bogomips = parsed;
        }
        if (cpu0['clflush size']) {
          const parsed = parseInt(cpu0['clflush size'], 10);
          if (!Number.isNaN(parsed)) clflush = parsed;
        }
        if (cpu0['address sizes']) addressSizes = cpu0['address sizes'];
        if (cpu0['flags']) {
          flags = cpu0['flags'].split(/\s+/).filter(Boolean);
          if (flags.includes('svm')) virtualization = 'AMD-V / SVM';
          else if (flags.includes('vmx')) virtualization = 'Intel VT-x';
        }
      }
    } catch (e) {
      // ignore
    }
  }

  if (!vendor) {
    const m = modelName || '';
    if (m.toLowerCase().includes('intel')) vendor = 'GenuineIntel';
    else if (m.toLowerCase().includes('amd')) vendor = 'AuthenticAMD';
  }

  return {
    vendor,
    modelName,
    family,
    model,
    stepping,
    cores,
    threads: siblings,
    mhz: mhz !== null ? Number(Number(mhz).toFixed(2)) : null,
    ghz: mhz ? `${(Number(mhz) / 1000).toFixed(2)} GHz` : null,
    cacheKb,
    cacheMb: cacheKb !== null ? Number((cacheKb / 1024).toFixed(1)) : null,
    bogomips: bogomips !== null ? Number(bogomips.toFixed(2)) : null,
    clflushBytes: clflush,
    addressSizes,
    virtualization,
    virtualizationEnabled,
    keyInstructions: flags,
    allFlagsCount: flags ? flags.length : null,
    architecture: os.arch() === 'x64' ? 'x86_64 (AMD64 / Intel 64)' : os.arch()
  };
}

/**
 * Real RAM details. Uses cached WMI data on Windows, /proc/meminfo on Linux.
 * No fabricated ramType/architecture/cachedKb/activeKb fallbacks.
 */
/**
 * Page size in bytes, read from the system with `getconf PAGESIZE` on Linux and
 * macOS. Windows has no such command and only x64/ia32 use 4 KiB pages, so any
 * other architecture stays null. Read once: it does not change at runtime.
 */
let pageSizeBytes;
function readPageSizeBytes() {
  if (pageSizeBytes !== undefined) return pageSizeBytes;
  if (process.platform === 'win32') {
    const arch = os.arch();
    pageSizeBytes = arch === 'x64' || arch === 'ia32' ? 4096 : null;
    return pageSizeBytes;
  }
  try {
    const out = execFileSync('getconf', ['PAGESIZE'], { encoding: 'utf8', timeout: 2000 }).trim();
    const value = Number.parseInt(out, 10);
    pageSizeBytes = Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    pageSizeBytes = null;
  }
  return pageSizeBytes;
}

export function getRealRamDetails() {
  const totalMem = os.totalmem();
  const rawModules = process.platform === 'win32' && cachedWinHw && cachedWinHw.physMem
    ? cachedWinHw.physMem
    : [];
  const modules = Array.isArray(rawModules) ? rawModules : rawModules ? [rawModules] : [];
  let ramType = null;
  let channels = null;
  let architecture = null;
  if (process.platform === 'win32') {
    const map = { 20: 'DDR', 21: 'DDR2', 22: 'DDR2 FB-DIMM', 24: 'DDR3', 26: 'DDR4', 34: 'DDR5' };
    const types = [...new Set(modules
      .map((m) => Number(m.SMBIOSMemoryType))
      .filter((value) => Number.isFinite(value) && value > 0)
      .map((value) => map[value] || `SMBIOS type ${value}`))];
    if (types.length > 0) ramType = types.join(' / ');
    const speeds = [...new Set(modules
      .map((m) => Number(m.ConfiguredClockSpeed || m.Speed))
      .filter((value) => Number.isFinite(value) && value > 0))];
    if (ramType && speeds.length > 0) ramType += ` @ ${speeds.join('/')} MHz`;

    const channelLabels = new Set();
    for (const module of modules) {
      const match = /Channel\s*([A-Za-z0-9]+)/i.exec(String(module.DeviceLocator || ''));
      if (match) channelLabels.add(match[1].toUpperCase());
    }
    if (channelLabels.size > 0) channels = channelLabels.size;
    if (cachedWinHw && cachedWinHw.system && cachedWinHw.system.SystemType) {
      architecture = String(cachedWinHw.system.SystemType);
    }
  }
  const freeMem = os.freemem();
  let memTotalKb = Math.round(totalMem / 1024);
  let memFreeKb = Math.round(freeMem / 1024);
  let memAvailableKb = memFreeKb;
  // Linux-only readings: on Windows these stay null instead of a 0 that reads
  // as a measured "nothing cached".
  let cachedKb = null;
  let buffersKb = null;
  let activeKb = null;
  let inactiveKb = null;
  let shmemKb = null;
  let swapTotalKb = 0;
  let swapFreeKb = 0;

  if (process.platform === 'win32' && cachedWinHw && cachedWinHw.ram) {
    const r = cachedWinHw.ram;
    // Total and free stay as the live os readings taken above. The Windows
    // hardware snapshot lives for 45 s, and RAM changes every second: a cached
    // figure left the gauge showing the usage of the previous minute (69% while
    // Windows was at 27%) until the window was reloaded. Only the pagefile
    // numbers, which move slowly, come from that snapshot.
    if (r.TotalVirtualMemorySize && r.TotalVisibleMemorySize) {
      swapTotalKb = Math.max(0, r.TotalVirtualMemorySize - r.TotalVisibleMemorySize);
    }
    if (r.FreeVirtualMemory && r.FreePhysicalMemory) {
      swapFreeKb = Math.max(0, r.FreeVirtualMemory - r.FreePhysicalMemory);
    }
  } else if (process.platform === 'linux') {
    try {
      if (fs.existsSync('/proc/meminfo')) {
        const raw = fs.readFileSync('/proc/meminfo', 'utf8');
        const mem = {};
        raw.split('\n').forEach((line) => {
          const idx = line.indexOf(':');
          if (idx === -1) return;
          const k = line.slice(0, idx).trim();
          const v = parseInt(line.slice(idx + 1).trim(), 10);
          if (k) mem[k] = Number.isNaN(v) ? 0 : v;
        });
        if (mem['MemTotal']) memTotalKb = mem['MemTotal'];
        if (mem['MemFree']) memFreeKb = mem['MemFree'];
        if (mem['MemAvailable']) memAvailableKb = mem['MemAvailable'];
        if (mem['Cached']) cachedKb = mem['Cached'];
        if (mem['Buffers']) buffersKb = mem['Buffers'];
        if (mem['Active']) activeKb = mem['Active'];
        if (mem['Inactive']) inactiveKb = mem['Inactive'];
        if (mem['Shmem']) shmemKb = mem['Shmem'];
        if (mem['SwapTotal']) swapTotalKb = mem['SwapTotal'];
        if (mem['SwapFree']) swapFreeKb = mem['SwapFree'];
      }
    } catch (e) {
      // ignore
    }
  }

  const usedKb = Math.max(0, memTotalKb - memAvailableKb);
  const totalMb = Math.round(memTotalKb / 1024);
  const usedMb = Math.round(usedKb / 1024);
  const freeMb = Math.round(memFreeKb / 1024);
  const availableMb = Math.round(memAvailableKb / 1024);
  const usedPercentage = Math.round((usedKb / (memTotalKb || 1)) * 100);
  const pageBytes = readPageSizeBytes();

  return {
    ramType,
    channels,
    totalBytes: memTotalKb * 1024,
    totalKb: memTotalKb,
    totalMb,
    totalGb: Number((totalMb / 1024).toFixed(2)),
    freeMb,
    availableMb,
    usedMb,
    usedPercentage,
    cachedMb: cachedKb === null ? null : Math.round(cachedKb / 1024),
    buffersMb: buffersKb === null ? null : Math.round(buffersKb / 1024),
    activeMb: activeKb === null ? null : Math.round(activeKb / 1024),
    inactiveMb: inactiveKb === null ? null : Math.round(inactiveKb / 1024),
    sharedMb: shmemKb === null ? null : Math.round(shmemKb / 1024),
    swapTotalMb: Math.round(swapTotalKb / 1024),
    swapFreeMb: Math.round(swapFreeKb / 1024),
    pageSizeBytes: pageBytes,
    pageSizeKb: pageBytes === null ? null : Math.round(pageBytes / 1024),
    // The bus width of the memory modules is not read anywhere: null, not the
    // width of the process architecture.
    busWidth: null,
    architecture,
    allocator: process.platform === 'win32' ? 'Windows NT Virtual Memory Manager (Paging)' : 'Linux Kernel Slub/Buddy Allocator'
  };
}

/**
 * Real GPU details. Uses cached WMI data on Windows; null on Linux/other.
 * No fabricated fallbacks (Intel HD 620 / 1GB / driver 31.0.101.2140).
 */
export function getRealGpuDetails() {
  if (process.platform === 'win32' && cachedWinHw && cachedWinHw.gpu) {
    const g = cachedWinHw.gpu;
    const vramBytes = typeof g.AdapterRAM === 'number' && g.AdapterRAM > 0 ? g.AdapterRAM : null;
    const vramMb = vramBytes !== null ? Math.round(vramBytes / (1024 * 1024)) : null;
    return {
      name: g.Name || null,
      vendor: g.AdapterCompatibility || null,
      driverVersion: g.DriverVersion || null,
      vramMb,
      vramGb: vramMb !== null ? Number((vramMb / 1024).toFixed(1)) : null,
      refreshRateHz: g.CurrentRefreshRate || null,
      clockMhz: null
    };
  }
  // No reliable generic GPU query without vendor tools; report nulls.
  return { name: null, vendor: null, driverVersion: null, vramMb: null, vramGb: null, refreshRateHz: null, clockMhz: null };
}

/**
 * Reads the GPU temperature from a hardware snapshot. A missing, zero or
 * negative reading means no sensor answered, so it returns null.
 * @param {any} snapshot
 * @returns {number | null}
 */
export function readGpuTemp(snapshot) {
  const value = snapshot && snapshot.gpuTemp;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

/** Real GPU temperature in °C from the cached snapshot, or null without a sensor. */
export function getRealGpuTemp() {
  if (process.platform !== 'win32') return null;
  return readGpuTemp(cachedWinHw);
}

/**
 * Minimum time between two CPU samples. Windows reports CPU times in coarse
 * ticks (~15 ms): readings taken closer than this see a delta of zero or one
 * tick, which reads as a false 0% or 100%. The host is asked for its info by
 * the boot report and the telemetry poll at almost the same moment, so a
 * reading inside the window returns the last cached one instead of noise.
 */
export const CPU_SAMPLE_WINDOW_MS = 500;

let prevServerCpuTimes = null;
let prevServerCpuAt = 0;
let lastServerCpuMetrics = null;

/**
 * Real CPU metrics. Samples os.cpus() twice and computes delta.
 * Returns null on first call (no prior sample) — never fabricates 8%/50%.
 */
export function getLiveCpuMetrics() {
  const now = Date.now();
  if (prevServerCpuTimes && now - prevServerCpuAt < CPU_SAMPLE_WINDOW_MS) {
    return lastServerCpuMetrics;
  }

  const cpus = os.cpus();
  const current = cpus.map((cpu) => {
    const t = cpu.times;
    const total = t.user + t.nice + t.sys + t.idle + t.irq;
    return { idle: t.idle, total };
  });

  if (!prevServerCpuTimes || prevServerCpuTimes.length !== current.length) {
    prevServerCpuTimes = current;
    prevServerCpuAt = now;
    lastServerCpuMetrics = null;
    return null;
  }

  const cores = [];
  let totalUsage = 0;

  for (let i = 0; i < current.length; i++) {
    const dTotal = current[i].total - prevServerCpuTimes[i].total;
    const dIdle = current[i].idle - prevServerCpuTimes[i].idle;
    let pct = 0;
    if (dTotal > 0) {
      pct = Math.max(0, Math.min(100, Math.round(((dTotal - dIdle) / dTotal) * 100)));
    }
    cores.push(pct);
    totalUsage += pct;
  }

  prevServerCpuTimes = current;
  prevServerCpuAt = now;
  const cpuTotal = Math.round(totalUsage / (current.length || 1));
  lastServerCpuMetrics = {
    cpuTotal,
    cpuCores: cores
  };
  return lastServerCpuMetrics;
}

// Default export bundle (optional convenience)
export default {
  getWindowsHardwareCached,
  getRealCpuDetails,
  getRealRamDetails,
  getRealGpuDetails,
  getRealGpuTemp,
  getLiveCpuMetrics,
};

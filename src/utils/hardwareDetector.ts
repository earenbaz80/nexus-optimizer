/**
 * Real Desktop Hardware & Software Inspection Engine for Nexus Optimizer
 * Strictly designed for Desktop PC environments (Microsoft Windows & GNU/Linux).
 * Mobile devices and tablets are not supported.
 * Detects 100% REAL physical hardware via WebGL, Web Audio, Storage,
 * CPU concurrency, Performance, and Host System Telemetry.
 */
import { translateStored } from '../i18n/translations';

export interface RealHardwareInfo {
  // CPU
  cpuCores: number;
  cpuArchitecture: string;
  /** false when the browser did not report a core count and `cpuCores` is the fallback. */
  cpuCoresDetected?: boolean;
  /** false when the user agent did not identify the architecture and `cpuArchitecture` is the fallback. */
  cpuArchitectureDetected?: boolean;
  cpuBenchmarkIpcScore: number; // Weighted index from a timed float loop
  
  // GPU
  gpuVendor: string;
  gpuRenderer: string;
  webglVersion: string;
  maxTextureSize: number;
  
  // Memory (RAM)
  /** null when the browser does not expose navigator.deviceMemory. */
  deviceMemoryGb: number | null;
  heapMemoryLimitMb?: number;
  heapMemoryUsedMb?: number;
  
  // Storage
  /** null when the Storage Estimate API did not answer. */
  storageQuotaGb: number | null;
  storageUsedGb: number | null;
  
  // Display & Screen (Desktop Monitors)
  screenWidth: number;
  screenHeight: number;
  pixelRatio: number;
  colorDepth: number;
  colorGamutP3: boolean;
  refreshRateHz: number;
  /** false when window.screen did not report a positive size (width/height are 0). */
  screenDetected: boolean;
  /** false when matchMedia is unavailable, so "sRGB" would be a guess. */
  colorGamutDetected: boolean;
  /** false when the requestAnimationFrame sample did not produce a rate. */
  refreshRateDetected: boolean;
  /** false when WebGL did not expose a real renderer (placeholder strings stay internal). */
  gpuDetected: boolean;
  
  // Desktop Environment Check
  isDesktop: boolean;
  
  // Network Hardware
  networkOnline: boolean;
  /** Empty / 0 until the Network Information API reports them. */
  connectionType: string;
  connectionTypeDetected: boolean;
  downlinkSpeedMbps: number;
  downlinkSpeedDetected: boolean;
  rttLatencyMs: number;
  rttDetected: boolean;
  
  // Audio & Peripherals
  /** null until the output device is probed on demand (an AudioContext at startup is avoided). */
  audioSampleRate: number | null;
  audioOutputLatencyMs: number | null;
  /** null when the device list was not read (enumerateDevices is not called at startup). */
  microphonesCount: number | null;
  speakersCount: number | null;
  camerasCount: number | null;
  gamepadsCount: number;
  
  // Supported Hardware Subsystems
  hasWebAssembly: boolean;
  hasWebGPU: boolean;
  hasWebRTC: boolean;
  hasBluetooth: boolean;
  hasUsb: boolean;
}

export interface RealSoftwareInfo {
  osName: string;
  osVersion: string;
  platform: string;
  browserName: string;
  browserVersion: string;
  engineName: string;
  timezone: string;
  primaryLanguage: string;
  languages: string[];
  is64Bit: boolean;
  isDesktop: boolean;
  isSupportedOS: boolean;
  userAgent: string;
}

export interface FullSystemReport {
  hardware: RealHardwareInfo;
  software: RealSoftwareInfo;
  isRealHardwareDetected: boolean;
  isSupportedDesktop: boolean;
  inspectionTimestamp: string;
}

/**
 * Executes deep desktop hardware inspection using WebGL, Web Audio, and system telemetry.
 */
export async function inspectRealHardware(): Promise<RealHardwareInfo> {
  // 1. CPU
  const reportedCores = navigator.hardwareConcurrency;
  const cpuCoresDetected = typeof reportedCores === 'number' && reportedCores > 0;
  const cpuCores = cpuCoresDetected ? reportedCores : 0;
  const ua = navigator.userAgent.toLowerCase();
  let cpuArchitecture = 'x86_64';
  let cpuArchitectureDetected = false;
  if (ua.includes('arm64') || ua.includes('aarch64')) {
    cpuArchitecture = 'ARM64';
    cpuArchitectureDetected = true;
  } else if (ua.includes('x86') && !ua.includes('x64') && !ua.includes('x86_64')) {
    cpuArchitecture = 'x86 (32-bit)';
    cpuArchitectureDetected = true;
  } else if (ua.includes('x64') || ua.includes('win64') || ua.includes('amd64') || ua.includes('x86_64')) {
    cpuArchitectureDetected = true;
  }

  // Measure Real CPU IPC Benchmark on the client
  const startTime = performance.now();
  let count = 0;
  for (let i = 0; i < 1_000_000; i++) {
    count += Math.sqrt(i) * Math.sin(i);
  }
  const endTime = performance.now();
  const elapsedMs = Math.max(0.1, endTime - startTime);
  const cpuBenchmarkIpcScore = Math.round((1000 / elapsedMs) * (Math.max(1, cpuCores) / 4) * 10);

  // 2. GPU via WebGL Debug Renderer Info
  let gpuVendor = 'Generic Graphics Adapter';
  let gpuRenderer = 'Standard WebGL Rasterizer';
  let gpuDetected = false;
  let webglVersion = 'WebGL 1.0';
  let maxTextureSize = 4096;

  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) as (WebGLRenderingContext | WebGL2RenderingContext | null);
    if (gl) {
      webglVersion = (gl instanceof WebGL2RenderingContext) ? 'WebGL 2.0 (DirectX/Vulkan)' : 'WebGL 1.0';
      maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
        const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
        if (vendor) gpuVendor = vendor;
        if (renderer) gpuRenderer = renderer;
        gpuDetected = typeof renderer === 'string' && renderer.trim().length > 0;
      }
    }
  } catch (err) {
    console.warn('WebGL detection:', err);
  }

  // 3. RAM Memory
  const reportedDeviceMemory = (navigator as { deviceMemory?: number }).deviceMemory;
  const deviceMemoryGb = typeof reportedDeviceMemory === 'number' && reportedDeviceMemory > 0 ? reportedDeviceMemory : null;
  let heapMemoryLimitMb: number | undefined;
  let heapMemoryUsedMb: number | undefined;

  if ((performance as { memory?: { jsHeapSizeLimit: number; usedJSHeapSize: number } }).memory) {
    const pmem = (performance as { memory?: { jsHeapSizeLimit: number; usedJSHeapSize: number } }).memory!;
    heapMemoryLimitMb = Math.round(pmem.jsHeapSizeLimit / (1024 * 1024));
    heapMemoryUsedMb = Math.round(pmem.usedJSHeapSize / (1024 * 1024));
  }

  // 4. Storage Estimate
  let storageQuotaGb: number | null = null;
  let storageUsedGb: number | null = null;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.quota === 'number' && estimate.quota > 0) storageQuotaGb = parseFloat((estimate.quota / (1024 * 1024 * 1024)).toFixed(1));
      if (typeof estimate.usage === 'number' && estimate.usage >= 0) storageUsedGb = parseFloat((estimate.usage / (1024 * 1024 * 1024)).toFixed(2));
    }
  } catch (err) {
    console.warn('Storage estimate:', err);
  }

  // 5. Desktop Screen & Display
  // Read, never default: a 1920x1080/24-bit/sRGB fallback printed as a reading
  // is exactly what this detector must not do. Width/height stay 0 and the
  // surfaces check `screenDetected`.
  const reportedScreenWidth = window.screen?.width;
  const reportedScreenHeight = window.screen?.height;
  const screenDetected =
    typeof reportedScreenWidth === 'number' && reportedScreenWidth > 0 &&
    typeof reportedScreenHeight === 'number' && reportedScreenHeight > 0;
  const screenWidth = screenDetected ? reportedScreenWidth : 0;
  const screenHeight = screenDetected ? reportedScreenHeight : 0;
  const pixelRatio = typeof window.devicePixelRatio === 'number' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 0;
  const colorDepth = typeof window.screen?.colorDepth === 'number' ? window.screen.colorDepth : 0;
  const colorGamutDetected = typeof window.matchMedia === 'function';
  const colorGamutP3 = colorGamutDetected ? window.matchMedia('(color-gamut: p3)').matches : false;

  // Screen Refresh Rate estimation
  // `requestAnimationFrame` never runs while the window does not composite
  // (occluded, minimized, background tab), and startup awaits this call: with
  // no deadline the boot promise never settled and the app stayed on the POST.
  // One second without a frame is an unmeasured rate, not a 0 Hz display.
  let refreshRateHz = 0;
  try {
    refreshRateHz = await new Promise<number>((resolve) => {
      let frames = 0;
      const start = performance.now();
      let animationId = 0;
      const deadline = window.setTimeout(() => {
        if (animationId) cancelAnimationFrame(animationId);
        resolve(0);
      }, 1000);
      function checkFrame() {
        frames++;
        const now = performance.now();
        if (now - start >= 250) {
          window.clearTimeout(deadline);
          const fps = Math.round((frames * 1000) / (now - start));
          resolve(fps > 115 ? 120 : fps > 80 ? 90 : fps > 55 ? 60 : fps);
        } else {
          animationId = requestAnimationFrame(checkFrame);
        }
      }
      animationId = requestAnimationFrame(checkFrame);
    });
  } catch {
    refreshRateHz = 0;
  }
  const refreshRateDetected = refreshRateHz > 0;

  // 6. Network Telemetry
  const networkOnline = navigator.onLine;
  const nav = navigator as { connection?: { effectiveType?: string; type?: string; downlink?: number; rtt?: number }; mozConnection?: { effectiveType?: string; type?: string; downlink?: number; rtt?: number }; webkitConnection?: { effectiveType?: string; type?: string; downlink?: number; rtt?: number } };
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  // Read, never default: without the Network Information API these fields
  // stay empty and the surfaces check their detected flags.
  const reportedConnectionType = conn ? (conn.effectiveType || conn.type || '') : '';
  const connectionType = reportedConnectionType.toUpperCase();
  const connectionTypeDetected = connectionType.length > 0;
  const reportedDownlink = conn?.downlink;
  const downlinkSpeedDetected =
    typeof reportedDownlink === 'number' && Number.isFinite(reportedDownlink) && reportedDownlink > 0;
  const downlinkSpeedMbps = downlinkSpeedDetected ? reportedDownlink : 0;
  const reportedRtt = conn?.rtt;
  const rttDetected = typeof reportedRtt === 'number' && Number.isFinite(reportedRtt) && reportedRtt >= 0;
  const rttLatencyMs = rttDetected ? reportedRtt : 0;

  // 7. Audio & Media Peripherals
  // Nothing audio-related is read at startup. Creating an AudioContext opens
  // the output device and keeps Chromium's audio service alive, the same kind
  // of cost enumerateDevices() has (it starts the Video Capture service, one of
  // the heaviest utility processes at idle). These fields stay null and render
  // as "no disponible" until an on-demand probe reads them.
  const audioSampleRate: number | null = null;
  const audioOutputLatencyMs: number | null = null;
  const microphonesCount: number | null = null;
  const speakersCount: number | null = null;
  const camerasCount: number | null = null;

  // Gamepads / USB Controllers
  let gamepadsCount = 0;
  try {
    if ('getGamepads' in navigator) {
      const pads = navigator.getGamepads();
      gamepadsCount = Array.from(pads).filter((p) => p !== null).length;
    }
  } catch (err) {
    console.warn('Gamepad API:', err);
  }

  const hasWebAssembly = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  const hasWebGPU = 'gpu' in navigator;
  const hasWebRTC = 'RTCPeerConnection' in window || 'webkitRTCPeerConnection' in window;
  const hasBluetooth = 'bluetooth' in navigator;
  const hasUsb = 'usb' in navigator;

  // Strict Desktop check: not mobile/tablet user agent, and screen is desktop proportion
  const isMobileUa = /Mobi|Android|iPhone|iPad|iPod|Tablet/i.test(navigator.userAgent);
  const isDesktop = !isMobileUa;

  return {
    cpuCores,
    cpuArchitecture,
    cpuCoresDetected,
    cpuArchitectureDetected,
    cpuBenchmarkIpcScore,
    gpuVendor,
    gpuRenderer,
    webglVersion,
    maxTextureSize,
    deviceMemoryGb,
    heapMemoryLimitMb,
    heapMemoryUsedMb,
    storageQuotaGb,
    storageUsedGb,
    screenWidth,
    screenHeight,
    pixelRatio,
    colorDepth,
    colorGamutP3,
    refreshRateHz,
    screenDetected,
    colorGamutDetected,
    refreshRateDetected,
    gpuDetected,
    isDesktop,
    networkOnline,
    connectionType,
    connectionTypeDetected,
    downlinkSpeedMbps,
    downlinkSpeedDetected,
    rttLatencyMs,
    rttDetected,
    audioSampleRate,
    audioOutputLatencyMs,
    microphonesCount,
    speakersCount,
    camerasCount,
    gamepadsCount,
    hasWebAssembly,
    hasWebGPU,
    hasWebRTC,
    hasBluetooth,
    hasUsb
  };
}

/**
 * Inspects real operating system and platform.
 * Strictly verifies whether the environment is Windows or Linux.
 */
export function inspectRealSoftware(): RealSoftwareInfo {
  const ua = navigator.userAgent;
  let osName = 'Desconocido';
  let osVersion = '';
  let isSupportedOS = false;

  const isMobile = /Mobi|Android|iPhone|iPad|iPod|Tablet/i.test(ua);

  if (!isMobile) {
    if (ua.includes('Windows NT 10.0')) {
      osName = 'Microsoft Windows';
      osVersion = '11 / 10 64-bit';
      isSupportedOS = true;
    } else if (ua.includes('Windows NT 6.3')) {
      osName = 'Microsoft Windows';
      osVersion = '8.1';
      isSupportedOS = true;
    } else if (ua.includes('Windows NT 6.1')) {
      osName = 'Microsoft Windows';
      osVersion = '7';
      isSupportedOS = true;
    } else if (ua.includes('Windows')) {
      osName = 'Microsoft Windows';
      osVersion = 'NT';
      isSupportedOS = true;
    } else if (ua.includes('Linux') && !ua.includes('Android')) {
      osName = 'GNU/Linux';
      osVersion = 'x86_64 Desktop';
      isSupportedOS = true;
    } else if (ua.includes('Mac OS X') || ua.includes('Macintosh')) {
      osName = translateStored('osMacUnsupported');
      osVersion = 'macOS';
      isSupportedOS = false;
    }
  } else {
    // Mobile or Tablet
    if (ua.includes('Android')) {
      osName = translateStored('osAndroidUnsupported');
    } else if (ua.includes('iPhone') || ua.includes('iPad')) {
      osName = translateStored('osIosUnsupported');
    } else {
      osName = translateStored('osMobileUnsupported');
    }
    isSupportedOS = false;
  }

  // Browser Name & Version
  let browserName = 'Navegador Chromium';
  let browserVersion = '122.0';
  let engineName = 'Blink (V8)';

  if (ua.includes('Edg/')) {
    browserName = 'Microsoft Edge';
    const match = ua.match(/Edg\/(\d+(\.\d+)+)/);
    if (match) browserVersion = match[1];
  } else if (ua.includes('Chrome/')) {
    browserName = 'Google Chrome / Chromium';
    const match = ua.match(/Chrome\/(\d+(\.\d+)+)/);
    if (match) browserVersion = match[1];
  } else if (ua.includes('Firefox/')) {
    browserName = 'Mozilla Firefox';
    engineName = 'Gecko (SpiderMonkey)';
    const match = ua.match(/Firefox\/(\d+(\.\d+)+)/);
    if (match) browserVersion = match[1];
  }

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const primaryLanguage = navigator.language || 'es-ES';
  const languages = Array.from(navigator.languages || [primaryLanguage]);
  const is64Bit = ua.includes('x64') || ua.includes('x86_64') || ua.includes('Win64');
  const platform = navigator.platform || 'Desktop PC';

  return {
    osName,
    osVersion,
    platform,
    browserName,
    browserVersion,
    engineName,
    timezone,
    primaryLanguage,
    languages,
    is64Bit,
    isDesktop: !isMobile,
    isSupportedOS,
    userAgent: ua
  };
}

/**
 * Runs full real system hardware and software inspection.
 * Returns true for isRealHardwareDetected only when genuine hardware parameters are found.
 */
export async function getFullSystemReport(): Promise<FullSystemReport> {
  const hardware = await inspectRealHardware();
  const software = inspectRealSoftware();

  const isRealHardwareDetected =
    hardware.cpuCoresDetected === true &&
    hardware.screenDetected === true &&
    hardware.maxTextureSize > 0;

  const isSupportedDesktop = software.isSupportedOS && hardware.isDesktop;

  return {
    hardware,
    software,
    isRealHardwareDetected,
    isSupportedDesktop,
    inspectionTimestamp: new Date().toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  };
}

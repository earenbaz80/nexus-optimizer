/**
 * Read-only security state of the machine: Defender, firewall, UAC, SmartScreen,
 * BitLocker and pending Windows updates.
 *
 * Every value comes from Windows itself. When a source cannot be read (module
 * missing, permission denied, search offline) that entry says
 * `available: false` and the panel shows "not available" instead of a guess.
 * Nothing here writes: the scripts only read cmdlets, registry values and run a
 * Windows Update search.
 */
import { runPowerShellScript } from './systemClean.js';

const isWindows = process.platform === 'win32';

/** Fast reads: Defender, firewall, UAC, SmartScreen and BitLocker. */
const QUICK_SCRIPT = [
  `$ErrorActionPreference = 'SilentlyContinue'`,
  `$out = [ordered]@{}`,
  `try {`,
  `  $mp = Get-MpComputerStatus -ErrorAction Stop`,
  `  $out.defender = @{ enabled = [bool]$mp.AntivirusEnabled; realTime = [bool]$mp.RealTimeProtectionEnabled; signatureAge = [int]$mp.AntivirusSignatureAge }`,
  `} catch {}`,
  `try {`,
  `  $profiles = @(Get-NetFirewallProfile -ErrorAction Stop)`,
  `  if ($profiles.Count -gt 0) { $out.firewall = @{ on = @($profiles | Where-Object { $_.Enabled }).Count; total = $profiles.Count } }`,
  `} catch {}`,
  `try {`,
  `  $sys = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System' -ErrorAction Stop`,
  `  $out.uac = @{ enabled = [bool]$sys.EnableLUA; prompt = [int]$sys.ConsentPromptBehaviorAdmin }`,
  `} catch {}`,
  `try {`,
  `  $ss = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer' -ErrorAction Stop`,
  `  $app = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\AppHost' -ErrorAction SilentlyContinue`,
  `  $appValue = $app.EnableWebContentEvaluation`,
  `  $appOn = if ($null -ne $appValue) { [bool]$appValue } else { $null }`,
  `  $out.smartScreen = @{ explorer = [string]$ss.SmartScreenEnabled; appHost = $appOn }`,
  `} catch {}`,
  `try {`,
  `  $vols = @(Get-BitLockerVolume -ErrorAction Stop)`,
  `  $out.bitLocker = @{ total = $vols.Count; protected = @($vols | Where-Object { $_.ProtectionStatus -eq 'On' }).Count }`,
  `} catch {}`,
  `$out | ConvertTo-Json -Depth 4 -Compress`
].join('\n');

/** The update search is slow and may fail offline, so it runs on its own. */
const UPDATES_SCRIPT = [
  `$ErrorActionPreference = 'SilentlyContinue'`,
  `try {`,
  `  $session = New-Object -ComObject Microsoft.Update.Session`,
  `  $searcher = $session.CreateUpdateSearcher()`,
  `  $result = $searcher.Search('IsInstalled=0 and IsHidden=0')`,
  `  @{ updates = @{ pending = [int]$result.Updates.Count } } | ConvertTo-Json -Depth 3 -Compress`,
  `} catch {}`
].join('\n');

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function integer(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : null;
}

/**
 * @param {unknown} text
 * @returns {Record<string, unknown> | null}
 */
function parseJson(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  try {
    const value = JSON.parse(text.trim());
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

/** @returns {{ available: false }} */
function unavailable() {
  return { available: false };
}

/**
 * Turns the script output into the six checks. A section that the script did
 * not print stays unavailable; nothing is filled in by default.
 * @param {unknown} text
 * @returns {{
 *   defender: { available: boolean, enabled?: boolean, realTime?: boolean, signatureAgeDays?: number | null },
 *   firewall: { available: boolean, on?: number, total?: number },
 *   uac: { available: boolean, enabled?: boolean, prompt?: number | null },
 *   smartScreen: { available: boolean, explorer?: string, appHost?: boolean | null },
 *   bitLocker: { available: boolean, protected?: number, total?: number },
 *   updates: { available: boolean, pending?: number }
 * }}
 */
export function parseSecurityReport(text) {
  const data = parseJson(text) || {};

  const checks = {
    defender: unavailable(),
    firewall: unavailable(),
    uac: unavailable(),
    smartScreen: unavailable(),
    bitLocker: unavailable(),
    updates: unavailable()
  };

  const defender = data.defender;
  if (defender && typeof defender === 'object') {
    const entry = /** @type {Record<string, unknown>} */ (defender);
    checks.defender = {
      available: true,
      enabled: entry.enabled === true,
      realTime: entry.realTime === true,
      signatureAgeDays: integer(entry.signatureAge)
    };
  }

  const firewall = data.firewall;
  if (firewall && typeof firewall === 'object') {
    const entry = /** @type {Record<string, unknown>} */ (firewall);
    const total = integer(entry.total);
    const on = integer(entry.on);
    if (total !== null && total > 0 && on !== null) {
      checks.firewall = { available: true, on: Math.min(on, total), total };
    }
  }

  const uac = data.uac;
  if (uac && typeof uac === 'object') {
    const entry = /** @type {Record<string, unknown>} */ (uac);
    if (typeof entry.enabled === 'boolean') {
      checks.uac = { available: true, enabled: entry.enabled, prompt: integer(entry.prompt) };
    }
  }

  const smartScreen = data.smartScreen;
  if (smartScreen && typeof smartScreen === 'object') {
    const entry = /** @type {Record<string, unknown>} */ (smartScreen);
    const explorer = typeof entry.explorer === 'string' ? entry.explorer.trim() : '';
    const appHost = typeof entry.appHost === 'boolean' ? entry.appHost : null;
    if (explorer || appHost !== null) {
      checks.smartScreen = { available: true, explorer, appHost };
    }
  }

  const bitLocker = data.bitLocker;
  if (bitLocker && typeof bitLocker === 'object') {
    const entry = /** @type {Record<string, unknown>} */ (bitLocker);
    const total = integer(entry.total);
    const protectedVolumes = integer(entry.protected);
    if (total !== null && protectedVolumes !== null) {
      checks.bitLocker = { available: true, total, protected: Math.min(protectedVolumes, total) };
    }
  }

  const updates = data.updates;
  if (updates && typeof updates === 'object') {
    const entry = /** @type {Record<string, unknown>} */ (updates);
    const pending = integer(entry.pending);
    if (pending !== null && pending >= 0) {
      checks.updates = { available: true, pending };
    }
  }

  return checks;
}

/**
 * Reads the five fast checks. A section that cannot be read is returned as
 * unavailable; the call itself succeeds so the panel can show each state.
 * The update search is not part of this call: it is slow and has its own.
 * @returns {Promise<{ success: true, checks: ReturnType<typeof parseSecurityReport> }>}
 */
export async function readQuickSecurityChecks() {
  if (!isWindows) {
    return { success: true, checks: parseSecurityReport('') };
  }

  let quick = '';
  try {
    quick = await runPowerShellScript(QUICK_SCRIPT);
  } catch {
    // The whole script failed: every entry stays unavailable.
    quick = '';
  }
  return { success: true, checks: parseSecurityReport(quick) };
}

/**
 * Counts the pending updates. Windows Update can take up to 90 seconds and may
 * fail offline, so this runs on its own and never holds the other five back.
 * @returns {Promise<{ success: true, updates: ReturnType<typeof parseSecurityReport>['updates'] }>}
 */
export async function readPendingUpdates() {
  if (!isWindows) {
    return { success: true, updates: unavailable() };
  }

  try {
    // The search talks to Windows Update; it gets its own, shorter limit.
    const text = await runPowerShellScript(UPDATES_SCRIPT, { timeout: 90000 });
    const parsed = parseSecurityReport(`{"updates":${JSON.stringify(
      (parseJson(text) || {}).updates ?? null
    )}}`);
    return { success: true, updates: parsed.updates };
  } catch {
    // Offline, blocked or too slow: the entry stays unavailable.
    return { success: true, updates: unavailable() };
  }
}

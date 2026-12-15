/**
 * Real Deep System Operations Engine for Nexus Optimizer
 * Performs 100% real Windows (PowerShell/WMI/Registry) & Linux system inspection and repairs.
 */
import { exec, execFile } from 'child_process';
import { detectAdmin, isPermissionError, permissionDetail, psQuote, runPrivileged } from './privileges.js';
import { removePowerShellScript, writePowerShellScript } from './powerShellScript.js';
import { runPowerShellSlot, POWER_SHELL_PRIORITY } from './powerShellGate.js';
import { POWERSHELL_TIMEOUT_MS, commandFailure } from './commandFailure.js';
import { classifyDriverSignature } from './driverSignature.js';
import { promisify } from 'util';
import os from 'os';
import fs from 'fs';
import path from 'path';
const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);
const platform = os.platform();
const isWindows = platform === 'win32';
const isLinux = platform === 'linux';
// English fallback for a reply, for a host that cannot resolve the key. It
// carries the tool's words, not the command line Node prints, so the reason
// is there too.
function failureReason(err) {
    // Windows prints a denial in the language of the machine, so the English
    // fallback says what happened without repeating that text.
    if (isPermissionError(err))
        return 'permission denied by Windows';
    const { reason } = commandFailure(err);
    return reason || (err && err.message) || String(err);
}
// Helper to execute PowerShell with proper UTF-8 output & 30 s timeout.
// Reads swallow a failure (an empty reading is valid); an action must not, or
// a denied uninstall would be reported as done.
async function runPowerShell(command, { strict = false, priority = POWER_SHELL_PRIORITY.BACKGROUND } = {}) {
    if (!isWindows)
        return '';
    try {
        const tmpFile = path.join(os.tmpdir(), `nexus-ps-${Date.now()}-${Math.random().toString(36).slice(2)}.ps1`);
        writePowerShellScript(tmpFile, command);
        try {
            const { stdout } = await runPowerShellSlot(() => execAsync(`powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${tmpFile}"`, {
                maxBuffer: 1024 * 1024 * 10,
                timeout: POWERSHELL_TIMEOUT_MS
            }), priority);
            return stdout.trim();
        }
        finally {
            // A single unlink can lose the race against Windows releasing the
            // file, and the script then stayed in %TEMP% for good.
            removePowerShellScript(tmpFile);
        }
    }
    catch (err) {
        // `exec` reports the failure as `Command failed: powershell.exe ...
        // -File "C:\...\nexus-ps-1.ps1"`: that names our temp script and hides
        // what Windows printed, so a caller could not tell why it failed.
        const failure = commandFailure(err);
        if (err && typeof err === 'object') {
            if (failure.reason) {
                err.powerShellReason = failure.reason;
                // A permission error already carries a key: its OS text stays out
                // of the reply, so no toast shows Windows in another language.
                if (!isPermissionError(err))
                    err.message = failure.reason;
            }
            if (failure.timedOut)
                err.timedOut = true;
        }
        if (strict)
            throw err;
        console.warn('PowerShell execution warning:', failure.reason || err.message || err);
        return err.stdout || '';
    }
}
/**
 * 1. REAL INSTALLED SOFTWARE & UWP APPS
 */
/**
 * 1. REAL INSTALLED SOFTWARE & UWP APPS
 *
 * Two reads instead of one: the registry answers first and the Store packages
 * after it, so the list is on screen before the packages arrive.
 */
const REGISTRY_APPS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$apps = [System.Collections.Generic.List[PSCustomObject]]::new()

# Las tres ramas se recorren con la API del registro de .NET: se pide solo el
# valor que usa la lista y no se arma un objeto por entrada. Con Get-ItemProperty
# cada clave traía todas sus propiedades y la lectura se iba a ~1,8 s.
function Read-Hive([string]$hive, [string]$path, [string]$prefix) {
    $base = [Microsoft.Win32.Registry]::LocalMachine
    if ($hive -eq 'HKCU') { $base = [Microsoft.Win32.Registry]::CurrentUser }
    $root = $base.OpenSubKey($path)
    if (-not $root) { return }
    foreach ($child in $root.GetSubKeyNames()) {
        $k = $root.OpenSubKey($child)
        if (-not $k) { continue }
        $display = [string]$k.GetValue('DisplayName', '')
        if (-not $display) { $k.Close(); continue }
        $quiet = [string]$k.GetValue('QuietUninstallString', '')
        $plain = [string]$k.GetValue('UninstallString', '')
        $size = $k.GetValue('EstimatedSize', $null)
        $apps.Add([PSCustomObject]@{
            id = $prefix + $child
            name = $display
            publisher = [string]$k.GetValue('Publisher', '')
            version = [string]$k.GetValue('DisplayVersion', '')
            uninstallString = if ($quiet) { $quiet } else { $plain }
            installDate = [string]$k.GetValue('InstallDate', '')
            installLocation = [string]$k.GetValue('InstallLocation', '')
            sizeMb = if ($size) { [math]::Round([double]$size / 1024, 1) } else { $null }
            isUwp = $false
            packageName = ""
        })
        $k.Close()
    }
    $root.Close()
}

# 1. HKLM 64-bit y 2. HKLM 32-bit (Wow6432Node)
Read-Hive 'HKLM' 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall' 'reg64-'
Read-Hive 'HKLM' 'Software\\Wow6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall' 'reg32-'
# 3. HKCU del usuario
Read-Hive 'HKCU' 'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall' 'regusr-'

$apps | ConvertTo-Json -Depth 2 -Compress
`;

/**
 * The Store package list script. `-AllUsers` needs an elevated token: as the
 * signed-in user Windows refuses that whole read with "Access is denied", and
 * the option used to hide the refusal as an empty list. Without elevation the
 * script reads the packages of this user, which is a list that exists.
 * @param {{ allUsers?: boolean }} [options]
 */
export function buildStoreAppsScript({ allUsers = false } = {}) {
    return `
$ErrorActionPreference = 'SilentlyContinue'
$apps = [System.Collections.Generic.List[PSCustomObject]]::new()

# 4. UWP / Windows Store Packages
$packages = @()
$failed = $false
$reason = ''
$readAll = ${allUsers ? '$true' : '$false'}
if ($readAll) {
    # Even elevated, a refusal must not end the read: this user's packages
    # still answer, so the script repeats the query without the flag.
    try { $packages = @(Get-AppxPackage -AllUsers -ErrorAction Stop) }
    catch { $packages = @(); $readAll = $false }
}
if (-not $readAll) {
    try { $packages = @(Get-AppxPackage -ErrorAction Stop) }
    catch { $packages = @(); $failed = $true; $reason = [string]$_.Exception.Message }
}
if ($failed) {
    # A refused read is reported, not returned as an empty list.
    [PSCustomObject]@{ ok = $false; reason = $reason } | ConvertTo-Json -Compress
    exit 0
}

$packages | Where-Object { -not $_.IsFramework -and $_.NonRemovable -ne $true -and $_.SignatureKind -ne "System" } | ForEach-Object {
    # The short name is the last segment of the package Name, but a segment
    # that is only a number (a language or version suffix) is not a name:
    # using it made different packages look like "1". Keep the full Name there.
    $packageId = [string]$_.Name
    $cleanName = $packageId
    if ($packageId) {
        $segments = $packageId.Split('.')
        $last = $segments[$segments.Length - 1]
        if ($last -notmatch '^\\d+$') { $cleanName = $last }
    }
    if (-not $cleanName) { $cleanName = [string]$_.PackageFullName }
    $apps.Add([PSCustomObject]@{
        id = "uwp-" + $_.PackageFullName
        name = $cleanName + " (Windows Store App)"
        publisher = if ($_.PublisherId) { "Microsoft Store (" + $_.PublisherId + ")" } else { "" }
        version = [string]$_.Version
        uninstallString = "Remove-AppxPackage -Package " + $_.PackageFullName
        installDate = ""
        installLocation = [string]$_.InstallLocation
        sizeMb = $null
        isUwp = $true
        packageName = [string]$_.PackageFullName
    })
}

[PSCustomObject]@{ ok = $true; apps = @($apps) } | ConvertTo-Json -Depth 4 -Compress
`;
}

/**
 * One entry for the screens, or null when the host sent no name.
 */
function toAppEntry(app) {
    if (!app || !app.name)
        return null;
    const lowerPublisher = (app.publisher || '').toLowerCase();
    const lowerName = (app.name || '').toLowerCase();
    const isBloat = lowerName.includes('toolbar') || lowerName.includes('adware') || lowerPublisher.includes('unknown') || lowerName.includes('search assistant');
    return {
        id: app.id || `app-${Math.random()}`,
        name: app.name,
        publisher: typeof app.publisher === 'string' ? app.publisher.trim() : '',
        version: typeof app.version === 'string' ? app.version.trim() : '',
        uninstallString: app.uninstallString || '',
        installDate: typeof app.installDate === 'string' ? app.installDate : '',
        // Sin EstimatedSize no hay tamaño leído: null, no un valor fijo.
        sizeMb: typeof app.sizeMb === 'number' ? app.sizeMb : null,
        isUwp: !!app.isUwp,
        packageName: app.packageName || '',
        isBloatware: isBloat,
        categoryKey: app.isUwp ? 'hostCatWindowsApp' : 'hostCatDesktopApp',
        category: app.isUwp ? 'Windows app' : 'Desktop app'
    };
}

function appsFromRaw(rawApps, keyOf = (entry) => entry.name.toLowerCase()) {
    const seen = new Set();
    const apps = [];
    for (const raw of rawApps) {
        const entry = toAppEntry(raw);
        if (!entry)
            continue;
        const key = keyOf(entry);
        if (seen.has(key))
            continue;
        seen.add(key);
        apps.push(entry);
    }
    return apps;
}

async function readApps(script) {
    const output = await runPowerShell(script, { priority: POWER_SHELL_PRIORITY.INTERACTIVE });
    if (!output)
        return [];
    const parsed = JSON.parse(output);
    const rawApps = Array.isArray(parsed) ? parsed : [parsed];
    return appsFromRaw(rawApps);
}

/**
 * Reads the Store package envelope. `null` means the read was refused or
 * failed; an empty list means Windows answered that this user has none.
 */
async function readStoreApps(script) {
    const output = await runPowerShell(script, { priority: POWER_SHELL_PRIORITY.INTERACTIVE });
    if (!output)
        return null;
    const parsed = JSON.parse(output);
    if (!parsed || parsed.ok !== true || !Array.isArray(parsed.apps))
        return null;
    // Each Store row is one package instance, not a registry copy: keying by
    // package keeps two packages that share a visible name instead of
    // dropping one. Registry entries still dedupe by name as before.
    return appsFromRaw(parsed.apps, (entry) => entry.packageName || entry.id || entry.name.toLowerCase());
}

/**
 * The registry part: it answers in about 1,5 s and the screen shows it first.
 */
export async function getRegisteredApps() {
    if (!isWindows)
        return [];
    try {
        return await readApps(REGISTRY_APPS_SCRIPT);
    }
    catch (err) {
        console.warn('Error fetching Windows apps:', err);
        return [];
    }
}

/**
 * The Store package list, or `null` when Windows refused or failed the read.
 * The screens show a refusal as "could not read", never as zero packages.
 */
export async function getStoreApps() {
    if (!isWindows)
        return [];
    // `-AllUsers` is refused without an elevated token, so it is asked for
    // only when the app already runs elevated.
    const allUsers = await detectAdmin();
    try {
        return await readStoreApps(buildStoreAppsScript({ allUsers }));
    }
    catch (err) {
        console.warn('Error fetching Store apps:', err);
        return null;
    }
}

export async function getRealInstalledApps() {
    if (isWindows) {
        const [registered, store] = await Promise.all([getRegisteredApps(), getStoreApps()]);
        // A package the registry also lists is one program: the registry entry
        // wins because it carries the uninstall command. A failed Store read
        // contributes nothing here; the split Store read reports the failure.
        const seen = new Set();
        const apps = [];
        for (const app of [...registered, ...(store ?? [])]) {
            const key = app.name.toLowerCase();
            if (seen.has(key))
                continue;
            seen.add(key);
            apps.push(app);
        }
        return apps;
    }
    const apps = [];
    if (isLinux) {
        try {
            const { stdout } = await execAsync("dpkg-query -W -f='${Package}@@@${Version}@@@${Installed-Size}@@@${Section}\n' 2>/dev/null");
            const lines = stdout.trim().split('\n');
            lines.forEach((line) => {
                if (!line.trim())
                    return;
                const [pkg, ver, sizeKbStr, section] = line.split('@@@');
                if (!pkg || !ver)
                    return;
                // Validate package name: Linux package names are [a-z0-9][a-z0-9+.-]+
                if (!/^[a-z0-9][a-z0-9+.\-]+$/.test(pkg))
                    return;
                const sizeKb = parseInt(sizeKbStr, 10);
                apps.push({
                    id: `pkg-${pkg}`,
                    name: pkg,
                    publisher: '',
                    version: ver,
                    uninstallString: `sudo apt-get remove -y ${pkg}  (ejecutar manualmente en terminal)`,
                    installDate: '',
                    sizeMb: Number.isFinite(sizeKb) ? Number((sizeKb / 1024).toFixed(1)) : null,
                    isUwp: false,
                    packageName: pkg,
                    isBloatware: false,
                    categoryKey: section ? undefined : 'hostCatLinuxPackage',
                    category: section ? section.charAt(0).toUpperCase() + section.slice(1) : 'Linux package'
                });
            });
        }
        catch (err) {
            console.warn('Error fetching Linux apps:', err);
        }
    }
    return apps;
}
/**
 * 2. REAL HARDWARE DRIVERS & PNP CONTROLLERS
 */
export async function getRealDrivers() {
    const drivers = [];
    if (isWindows) {
        const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$drvs = [System.Collections.Generic.List[PSCustomObject]]::new()
$driverStore = Join-Path $env:windir 'System32\\DriverStore\\FileRepository'

# Índice de catálogos del DriverStore por nombre de archivo (~160 entradas): se
# recorre con .NET, que enumera en una pasada y no arma un objeto por archivo.
# Los paquetes publicados viven ahí aunque su INF sea un oemNN.inf.
$catalogIndex = @{}
try {
    foreach ($catPath in [System.IO.Directory]::EnumerateFiles($driverStore, '*.cat', [System.IO.SearchOption]::AllDirectories)) {
        $catKey = [System.IO.Path]::GetFileName($catPath).ToLower()
        if (-not $catalogIndex.ContainsKey($catKey)) { $catalogIndex[$catKey] = $catPath }
    }
} catch {
    # Una carpeta que no se deja leer corta el recorrido: el índice se queda con
    # lo que vio, y el controlador sin catálogo queda sin verificar, no adivinado.
}
$signatureCache = @{}

# El filtro y las columnas van en la consulta: pedir las 9 columnas que se usan
# y no las 30 de la clase para 299 dispositivos baja la lectura de ~1,8 s a
# ~0,4 s. Las filas y su orden son las mismas que devolvía la consulta completa.
$driverProps = 'DeviceName','DriverVersion','InfName','DeviceID','DeviceClass','HardWareID','DriverDate','DriverProviderName','Manufacturer'
# La consulta se corta en los primeros 60 dispositivos, que son los que se
# muestran: sin ese corte el proveedor recorre los 299 y la consulta se va a
# ~1,9 s; con el corte queda en ~0,6 s. Cada fila cuesta unos 15 ms.
$raw = @(Get-CimInstance -ClassName Win32_PnPSignedDriver -Filter "DeviceName IS NOT NULL AND DriverVersion IS NOT NULL" -Property $driverProps -ErrorAction SilentlyContinue | Select-Object -First 60)
if (-not $raw) { $raw = @(Get-WmiObject -Class Win32_PnPSignedDriver -Filter "DeviceName IS NOT NULL AND DriverVersion IS NOT NULL" -Property $driverProps -ErrorAction SilentlyContinue | Select-Object -First 60) }
$raw | Where-Object { $_.DeviceName -and $_.DriverVersion } | Select-Object -First 60 | ForEach-Object {
    # Firma del paquete: su INF declara el catálogo y el catálogo se verifica
    # criptográficamente. Sin catálogo que leer no hay firma que afirmar.
    $infName = [string]$_.InfName
    $catalogStatus = $null
    $signerSubject = $null
    if ($infName) {
        $catalogName = $null
        $infPath = Join-Path $env:windir ('INF\\' + $infName)
        if (Test-Path -LiteralPath $infPath) {
            $catalogLine = Select-String -LiteralPath $infPath -Pattern '^\\s*CatalogFile\\s*=\\s*([^\\s;]+)' -List
            if ($catalogLine) { $catalogName = $catalogLine.Matches[0].Groups[1].Value.Trim() }
        }
        if ($catalogName) {
            $catalogPath = $catalogIndex[$catalogName.ToLower()]
            if ($catalogPath) {
                if (-not $signatureCache.ContainsKey($catalogPath)) {
                    $sig = Get-AuthenticodeSignature -LiteralPath $catalogPath
                    $signatureCache[$catalogPath] = [PSCustomObject]@{
                        status = [string]$sig.Status
                        subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { $null }
                    }
                }
                $catalogStatus = $signatureCache[$catalogPath].status
                $signerSubject = $signatureCache[$catalogPath].subject
            }
        }
    }
    $drvs.Add([PSCustomObject]@{
        id = "drv-" + ($_.DeviceID -replace '[^a-zA-Z0-9]', '_')
        name = [string]$_.DeviceName
        deviceCategory = if ($_.DeviceClass) { [string]$_.DeviceClass } else { "System" }
        hardwareId = if ($_.HardWareID) { [string]$_.HardWareID } else { [string]$_.DeviceID }
        infName = $infName
        currentVersion = [string]$_.DriverVersion
        releaseDate = if ($_.DriverDate) { ([datetime]$_.DriverDate).ToString('yyyyMMdd') } else { "Instalado" }
        publisher = if ($_.DriverProviderName) { [string]$_.DriverProviderName } else { [string]$_.Manufacturer }
        catalogStatus = $catalogStatus
        signerSubject = $signerSubject
    })
}

$drvs | ConvertTo-Json -Depth 2 -Compress
`;
        try {
            // These four lists are the startup inventories: short status reads,
            // so they use the same row as the host info instead of waiting
            // behind long jobs.
            const output = await runPowerShell(psScript, { priority: POWER_SHELL_PRIORITY.INTERACTIVE });
            if (output) {
                const parsed = JSON.parse(output);
                const rawDrvs = Array.isArray(parsed) ? parsed : [parsed];
                rawDrvs.forEach((drv, idx) => {
                    if (!drv.name)
                        return;
                    let cat = drv.deviceCategory || 'System';
                    const lowerCat = cat.toLowerCase();
                    const lowerName = drv.name.toLowerCase();
                    if (lowerCat.includes('display') || lowerName.includes('nvidia') || lowerName.includes('radeon') || lowerName.includes('intel') || lowerName.includes('graphics')) {
                        cat = 'Display';
                    }
                    else if (lowerCat.includes('net') || lowerName.includes('wi-fi') || lowerName.includes('ethernet') || lowerName.includes('bluetooth')) {
                        cat = 'Network';
                    }
                    else if (lowerCat.includes('media') || lowerCat.includes('audio') || lowerName.includes('realtek') || lowerName.includes('high definition audio')) {
                        cat = 'Audio';
                    }
                    else if (lowerCat.includes('hdc') || lowerCat.includes('scsi') || lowerName.includes('nvme') || lowerName.includes('sata') || lowerName.includes('disk')) {
                        cat = 'Storage';
                    }
                    else if (lowerCat.includes('processor') || lowerName.includes('cpu') || lowerName.includes('amd') || lowerName.includes('intel core')) {
                        cat = 'CPU';
                    }
                    const signature = classifyDriverSignature({
                        catalogStatus: drv.catalogStatus,
                        signerSubject: drv.signerSubject
                    });
                    drivers.push({
                        id: drv.id || `drv-${idx}`,
                        name: drv.name,
                        deviceCategory: cat,
                        hardwareId: typeof drv.hardwareId === 'string' ? drv.hardwareId.trim() : '',
                        // Solo lo leído: versión y fecha instaladas, y la firma
                        // del catálogo. El host no informa versión disponible.
                        currentVersion: typeof drv.currentVersion === 'string' ? drv.currentVersion.trim() : '',
                        releaseDate: typeof drv.releaseDate === 'string' ? drv.releaseDate.trim() : '',
                        publisher: typeof drv.publisher === 'string' ? drv.publisher.trim() : '',
                        signature: signature.status,
                        signerName: signature.signerName
                    });
                });
            }
        }
        catch (err) {
            console.warn('Error fetching Windows drivers:', err);
        }
    }
    else if (isLinux) {
        try {
            const { stdout } = await execAsync('lspci 2>/dev/null || true');
            const lines = stdout.trim().split('\n');
            lines.forEach((line, idx) => {
                if (!line.trim())
                    return;
                const parts = line.split(': ');
                const devName = parts[1] || line;
                drivers.push({
                    id: `drv-linux-${idx}`,
                    name: devName,
                    deviceCategory: line.includes('VGA') ? 'Display' : line.includes('Network') ? 'Network' : 'System',
                    hardwareId: line.split(' ')[0] || '',
                    currentVersion: '',
                    // lspci reports no install date and no package publisher.
                    releaseDate: '',
                    publisher: '',
                    signature: 'unverified',
                    signerName: null
                });
            });
        }
        catch (err) {
            console.warn('Error fetching Linux drivers:', err);
        }
    }
    return drivers;
}
/**
 * 3. REAL WINDOWS REGISTRY ISSUES & CLEANER
 */
export async function getRealRegistryIssues() {
    const issues = [];
    if (isWindows) {
        const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$issues = [System.Collections.Generic.List[PSCustomObject]]::new()

# Resolves a registry path before deciding it is orphaned. Registry values are
# stored the way the shell consumes them, not as clean paths: they may be
# quoted, carry arguments, use %VARS% or end with a backslash. Returns the
# resolved path when it exists on disk, $null when it really does not.
function Get-ExistingPath([string]$raw) {
    if (-not $raw) { return $null }
    $text = $raw.Trim()
    if (-not $text) { return $null }

    $candidates = New-Object System.Collections.Generic.List[string]
    if ($text.StartsWith('"')) {
        $closing = $text.IndexOf('"', 1)
        if ($closing -gt 1) { $candidates.Add($text.Substring(1, $closing - 1)) }
    }
    else {
        # An unquoted path may contain spaces, so try the whole string first and
        # only then cut at the first argument separator.
        $candidates.Add($text)
        foreach ($marker in @(' -', ' /')) {
            $idx = $text.IndexOf($marker)
            if ($idx -gt 0) { $candidates.Add($text.Substring(0, $idx)) }
        }
    }

    foreach ($candidate in $candidates) {
        $expanded = [Environment]::ExpandEnvironmentVariables($candidate.Trim().Trim([char]'"'))
        if (-not $expanded) { continue }
        if (Test-Path -LiteralPath $expanded) { return $expanded }
        $withoutTrailingSlash = $expanded.TrimEnd('\\')
        if ($withoutTrailingSlash -and $withoutTrailingSlash -ne $expanded -and (Test-Path -LiteralPath $withoutTrailingSlash)) {
            return $withoutTrailingSlash
        }
    }
    return $null
}

# 1. Invalid App Paths
$appPaths = Get-ChildItem "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths"
foreach ($item in $appPaths) {
    $val = (Get-ItemProperty $item.PSPath).'(default)'
    if ($val -and -not (Get-ExistingPath ([string]$val))) {
        $issues.Add([PSCustomObject]@{
            id = "reg-apppath-" + $item.PSChildName
            categoryKey = "hostCatRegistryAppPath"
            category = "Invalid App Paths"
            key = $item.Name
            valueName = "(Default)"
            path = [string]$val
            descriptionKey = "hostDescRegistryAppPath"
            descriptionName = $item.PSChildName
            description = "The executable set for '" + $item.PSChildName + "' no longer exists on disk."
            severity = "High"
        })
    }
}

# 2. Orphaned Uninstall Registry Entries
$uninst = Get-ItemProperty "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*"
foreach ($u in $uninst) {
    if ($u.InstallLocation -and -not (Get-ExistingPath ([string]$u.InstallLocation))) {
        $issues.Add([PSCustomObject]@{
            id = "reg-uninst-" + $u.PSChildName
            categoryKey = "hostCatRegistryUninstall"
            category = "Orphaned uninstall entries"
            key = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\" + $u.PSChildName
            valueName = "InstallLocation"
            path = [string]$u.InstallLocation
            descriptionKey = "hostDescRegistryUninstall"
            descriptionName = $u.DisplayName
            description = "Install folder for '" + $u.DisplayName + "' does not exist."
            severity = "Medium"
        })
    }
}

# 3. Orphaned Startup Run Entries
$runProps = Get-ItemProperty "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
if ($runProps) {
    $runProps.psobject.properties | Where-Object { $_.Name -notmatch '^PS' } | ForEach-Object {
        $rawValue = [string]$_.Value
        if ($rawValue -and -not (Get-ExistingPath $rawValue)) {
            $issues.Add([PSCustomObject]@{
                id = "reg-run-" + $_.Name
                categoryKey = "hostCatRegistryRun"
                category = "Stale Windows startup"
                key = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
                valueName = [string]$_.Name
                path = [string]$_.Value
                descriptionKey = "hostDescRegistryRun"
                descriptionName = $_.Name
                description = "Startup entry '" + $_.Name + "' points to a program that does not exist."
                severity = "High"
            })
        }
    }
}

$issues | ConvertTo-Json -Depth 2 -Compress
`;
        try {
            // These four lists are the startup inventories: short status reads,
            // so they use the same row as the host info instead of waiting
            // behind long jobs.
            const output = await runPowerShell(psScript, { priority: POWER_SHELL_PRIORITY.INTERACTIVE });
            if (output) {
                const parsed = JSON.parse(output);
                const rawIssues = Array.isArray(parsed) ? parsed : [parsed];
                rawIssues.forEach((issue) => {
                    if (!issue.description)
                        return;
                    // Without the key the host read, the fix would delete a value
                    // somewhere else: drop the entry instead of inventing a path.
                    if (!issue.key || typeof issue.key !== 'string' || !issue.key.trim())
                        return;
                    issues.push({
                        id: issue.id || `reg-${Math.random()}`,
                        categoryKey: issue.categoryKey || 'hostCatWindowsRegistry',
                        category: issue.category || 'Windows registry',
                        key: issue.key.trim(),
                        valueName: issue.valueName || '',
                        path: issue.path || '',
                        descriptionKey: issue.descriptionKey,
                        descriptionParams: issue.descriptionName ? { name: issue.descriptionName } : undefined,
                        description: issue.description,
                        // Only the severity the host reported: no default grade.
                        severity: typeof issue.severity === 'string' && issue.severity.trim()
                            ? issue.severity.trim()
                            : undefined,
                        selected: true
                    });
                });
            }
        }
        catch (err) {
            console.warn('Error inspecting Windows Registry:', err);
        }
    }
    return issues;
}
/**
 * 4. REAL STARTUP DAEMONS & SERVICES
 */
export async function getRealStartupItems() {
    const startup = [];
    if (isWindows) {
        const psScript = `
$ErrorActionPreference = 'SilentlyContinue'
$items = [System.Collections.Generic.List[PSCustomObject]]::new()

# Estado real de cada entrada: Windows guarda en StartupApproved\Run un binario
# por valor; el primer byte impar (03, 07) significa deshabilitada.
function Read-Approved($hive) {
    $map = @{}
    $key = $hive + ':/Software/Microsoft/Windows/CurrentVersion/Explorer/StartupApproved/Run'
    # Una sola lectura de la clave: pedir cada valor por separado costaba ~0,5 s
    # de los ~0,7 s del script, con una llamada de registro por entrada.
    $obj = Get-ItemProperty -Path $key -ErrorAction SilentlyContinue
    if ($obj) {
        foreach ($p in $obj.psobject.properties) {
            if ($p.Name -like 'PS*') { continue }
            $raw = $p.Value
            # 02/06/01 = habilitada; 03/07/0B = deshabilitada. Es impar y >= 3.
            if ($raw -is [byte[]] -and $raw.Length -gt 0) { $map[$p.Name] = ((($raw[0] % 2) -eq 1) -and $raw[0] -ge 3) }
        }
    }
    return $map
}
$approvedHkcu = Read-Approved 'HKCU'
$approvedHklm = Read-Approved 'HKLM'

# HKCU Run
$hkcuRun = Get-ItemProperty "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
if ($hkcuRun) {
    $hkcuRun.psobject.properties | Where-Object { $_.Name -notmatch '^PS' } | ForEach-Object {
        $items.Add([PSCustomObject]@{
            id = "start-hkcu-" + $_.Name
            name = [string]$_.Name
            publisher = "Registro de Usuario (HKCU)"
            command = [string]$_.Value
            location = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
            enabled = -not ($approvedHkcu.ContainsKey($_.Name) -and $approvedHkcu[$_.Name])
            categoryKey = "hostCatUserApp"
            category = "User app"
            regKey = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
            valueName = [string]$_.Name
        })
    }
}

# HKLM Run
$hklmRun = Get-ItemProperty "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
if ($hklmRun) {
    $hklmRun.psobject.properties | Where-Object { $_.Name -notmatch '^PS' } | ForEach-Object {
        $items.Add([PSCustomObject]@{
            id = "start-hklm-" + $_.Name
            name = [string]$_.Name
            publisher = "Registro de Sistema (HKLM)"
            command = [string]$_.Value
            location = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
            enabled = -not ($approvedHklm.ContainsKey($_.Name) -and $approvedHklm[$_.Name])
            categoryKey = "hostCatSystemService"
            category = "System service"
            regKey = "HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
            valueName = [string]$_.Name
        })
    }
}

$items | ConvertTo-Json -Depth 2 -Compress
`;
        try {
            // These four lists are the startup inventories: short status reads,
            // so they use the same row as the host info instead of waiting
            // behind long jobs.
            const output = await runPowerShell(psScript, { priority: POWER_SHELL_PRIORITY.INTERACTIVE });
            if (output) {
                const parsed = JSON.parse(output);
                const rawItems = Array.isArray(parsed) ? parsed : [parsed];
                rawItems.forEach((item) => {
                    if (!item.name)
                        return;
                    startup.push({
                        id: item.id || `start-${Math.random()}`,
                        name: item.name,
                        publisher: typeof item.publisher === 'string' ? item.publisher : '',
                        command: item.command || '',
                        location: typeof item.location === 'string' ? item.location : '',
                        enabled: !!item.enabled,
                        categoryKey: item.categoryKey || 'hostCatWindowsRegistry',
                        category: item.category || 'Startup item',
                        regKey: item.regKey || '',
                        valueName: item.valueName || ''
                    });
                });
            }
        }
        catch (err) {
            console.warn('Error inspecting Windows startup:', err);
        }
    }
    else if (isLinux) {
        try {
            const { stdout } = await execAsync('systemctl list-unit-files --type=service --state=enabled 2>/dev/null | head -n 30 || true');
            const lines = stdout.trim().split('\n');
            lines.forEach((line, idx) => {
                if (!line.includes('.service'))
                    return;
                const name = line.split('.service')[0];
                startup.push({
                    id: `start-linux-${idx}`,
                    name: `${name}.service`,
                    publisher: 'systemd Daemon',
                    command: `systemctl status ${name}`,
                    location: '/etc/systemd/system',
                    enabled: true,
                    categoryKey: 'hostCatLinuxService',
                    category: 'Linux service'
                });
            });
        }
        catch (err) {
            console.warn('Error inspecting Linux startup:', err);
        }
    }
    return startup;
}
/** Registry keys we are willing to touch: existing hives only, safe charset. */
const REG_KEY_PATTERN = /^(HKEY_CURRENT_USER|HKEY_LOCAL_MACHINE|HKCU|HKLM)\\[A-Za-z0-9 _\-.\\{}(),+%#@]{1,512}$/;
/** Registry value names: no quotes, no shell metacharacters, no newlines. */
const REG_VALUE_PATTERN = /^[A-Za-z0-9 _\-.{}(),+%#@]{1,255}$/;
/** UWP package names: dots, dashes, underscores and alphanumerics only. */
const UWP_PACKAGE_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;
function isValidRegistryKey(key) {
    return REG_KEY_PATTERN.test(key) && !key.includes('..');
}
function isValidRegistryValue(value) {
    return REG_VALUE_PATTERN.test(value);
}
/**
 * `HKCU:\Software\...` (PowerShell) and `HKCU\Software\...` name the same
 * hive; reg.exe only accepts the second form, so the colon is dropped here.
 */
function normalizeRegistryKey(key) {
    return String(key || '').replace(/^(HKEY_CURRENT_USER|HKEY_LOCAL_MACHINE|HKCU|HKLM):(?=\\|$)/i, '$1');
}
/**
 * Split a Windows uninstall command into executable + arguments WITHOUT a
 * shell. Registry strings are data, not commands: we never let cmd.exe or
 * PowerShell interpret them.
 */
function parseWindowsUninstallCommand(raw) {
    const trimmed = raw.trim();
    if (!trimmed || /[|;&<>`]|\$\(/.test(trimmed))
        return null;
    let bin = '';
    let rest = '';
    if (trimmed.startsWith('"')) {
        const closing = trimmed.indexOf('"', 1);
        if (closing === -1)
            return null;
        bin = trimmed.slice(1, closing);
        rest = trimmed.slice(closing + 1);
    }
    else {
        const spaceIdx = trimmed.indexOf(' ');
        bin = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
        rest = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx);
    }
    bin = bin.trim();
    if (!bin || !/^[A-Za-z]:\\/.test(bin))
        return null;
    if (!bin.toLowerCase().endsWith('.exe'))
        return null;
    if (!fs.existsSync(bin))
        return null;
    const args = rest.match(/"[^"]*"|\S+/g)?.map((a) => a.replace(/^"|"$/g, '')) || [];
    return { bin, args };
}
/**
 * 5. UNINSTALL APP TRIGGER EXECUTION
 */
export async function executeRealUninstall(data) {
    if (data.isUwp && data.packageName) {
        if (!UWP_PACKAGE_PATTERN.test(data.packageName)) {
            return { success: false, messageKey: 'hostInvalidPackageName', message: 'Invalid UWP package name.' };
        }
        if (isWindows) {
            try {
                await runPowerShell(`Remove-AppxPackage -Package ${psQuote(data.packageName)} -ErrorAction Stop`, { strict: true });
                // Exit 0 only says the cmdlet returned. Read the package back for
                // this user: one that is still listed was not removed.
                let left = '';
                try {
                    left = await runPowerShell(`if (Get-AppxPackage -Package ${psQuote(data.packageName)}) { 'STILL' } else { 'GONE' }`, { strict: true });
                }
                catch (readErr) {
                    // A read that failed says nothing about the package: no
                    // confirmation, so it cannot be called removed.
                    left = '';
                }
                if (left.includes('STILL')) {
                    return {
                        success: false,
                        messageKey: 'hostUwpStillInstalled',
                        messageParams: { name: data.packageName },
                        message: `Windows Store app (${data.packageName}) is still installed for this user.`
                    };
                }
                if (!left.includes('GONE')) {
                    // The removal ran, but Windows did not hand back the package
                    // list: unverified, not removed.
                    return {
                        success: true,
                        verified: false,
                        messageKey: 'hostUwpUninstallUnverified',
                        messageParams: { name: data.packageName },
                        message: `The uninstall of ${data.packageName} ran, but Windows did not return the package list: it stays unverified.`
                    };
                }
                return { success: true, messageKey: 'hostUwpUninstalled', messageParams: { name: data.packageName }, message: `Windows Store app (${data.packageName}) uninstalled.` };
            }
            catch (err) {
                // Windows may print the reason and then hang: keep that reason.
                // With no text at all, say that Windows did not answer in time.
                if (err && err.timedOut && !err.powerShellReason) {
                    const seconds = Math.round(POWERSHELL_TIMEOUT_MS / 1000);
                    return {
                        success: false,
                        messageKey: 'hostUwpUninstallTimeout',
                        messageParams: { name: data.packageName, seconds },
                        message: `Windows did not answer the UWP uninstall within ${seconds} s: the app may still be installed.`
                    };
                }
                return { success: false, messageKey: 'hostUwpUninstallError', messageParams: { message: await permissionDetail(err) }, message: `Error uninstalling UWP: ${failureReason(err)}` };
            }
        }
    }
    if (data.uninstallString) {
        if (isWindows) {
            const parsed = parseWindowsUninstallCommand(data.uninstallString);
            if (!parsed) {
                return {
                    success: false,
                    messageKey: 'hostUninstallChainRejected',
                    message: 'Uninstall command rejected: it must point to an existing local executable and cannot contain shell operators.'
                };
            }
            try {
                await execFileAsync(parsed.bin, parsed.args, { timeout: 120000, windowsHide: false });
                return { success: true, messageKey: 'hostUninstallDone', message: 'Uninstall process completed.' };
            }
            catch (err) {
                return { success: false, messageKey: 'hostUninstallRunError', messageParams: { message: await permissionDetail(err) }, message: `Error running the uninstaller: ${failureReason(err)}` };
            }
        }
        else if (isLinux) {
            return {
                success: false,
                messageKey: 'hostUninstallLinuxUnavailable',
                message: 'Automatic uninstall is not available: run your distribution\'s package manager yourself.'
            };
        }
    }
    return { success: false, messageKey: 'hostUninstallNoMethod', message: 'No uninstall command or method was found for this app.' };
}
/**
 * Builds the `reg delete` argv for ONE conflicting value.
 *
 * The (Default) value is deleted with `/ve`, never the whole key: an App Paths
 * key also holds Path / UseUrl / SaveURL values that may still be valid, so
 * removing the key would destroy them.
 * @param {string} key
 * @param {string} [valueName]
 * @returns {string[]}
 */
export function buildRegistryDeleteArgs(key, valueName) {
    const isDefaultValue = !valueName || valueName === '(Default)';
    return isDefaultValue
        ? ['delete', key, '/ve', '/f']
        : ['delete', key, '/v', valueName, '/f'];
}

/**
 * 6. FIX REGISTRY ITEM TRIGGER EXECUTION
 *
 * Scope: deletes the single conflicting value reported by the scanner. The key
 * itself and its other values are preserved.
 */
export async function executeFixRegistryItem(data) {
    if (!isWindows) {
        return { success: false, messageKey: 'hostRegistryWindowsOnly', message: 'Registry cleanup applies to Windows only.' };
    }
    const key = normalizeRegistryKey(data.key);
    if (!key || !isValidRegistryKey(key)) {
        return { success: false, messageKey: 'hostRegistryKeyInvalid', message: 'Invalid registry key, or outside the allowed hives.' };
    }
    if (data.valueName && data.valueName !== '(Default)' && !isValidRegistryValue(data.valueName)) {
        return { success: false, messageKey: 'hostRegistryValueInvalid', message: 'Invalid registry value name.' };
    }

    const isDefaultValue = !data.valueName || data.valueName === '(Default)';
    const valueLabel = isDefaultValue ? '(Default)' : data.valueName;

    try {
        // Backup: read the current value before deleting it.
        let backupInfo = '';
        try {
            const queryArgs = isDefaultValue
                ? ['query', key, '/ve']
                : ['query', key, '/v', data.valueName];
            const { stdout } = await execFileAsync('reg.exe', queryArgs, { timeout: 5000, windowsHide: true });
            backupInfo = stdout.trim();
        } catch {
            // The value may not exist yet: continue anyway.
        }
        if (backupInfo) {
            const backupFile = path.join(os.tmpdir(), 'nexus-reg-backup-' + Date.now() + '.txt');
            fs.writeFileSync(backupFile, 'Key: ' + key + '\nValue: ' + valueLabel + '\n\n' + backupInfo + '\n', 'utf8');
        }

        await runPrivileged('reg.exe', buildRegistryDeleteArgs(key, data.valueName), { timeout: 10000, windowsHide: true });

        return {
            success: true,
            messageKey: backupInfo ? 'hostRegistryValueRemovedBackup' : 'hostRegistryValueRemoved',
            messageParams: { name: valueLabel },
            message: 'Stale value removed from the registry (' + valueLabel + '). The key and its other values are kept.' + (backupInfo ? ' Backup saved in %TEMP%.' : '')
        };
    }
    catch (err) {
        return { success: false, messageKey: 'hostRegistryFixError', messageParams: { message: await permissionDetail(err) }, message: `Error changing the registry: ${failureReason(err)}` };
    }
}
/**
 * 7. TOGGLE STARTUP ITEM TRIGGER EXECUTION
 *
 * Disabling copies the Run value (name, type, command) to a backup file before
 * it deletes it, so enabling can put it back. Nothing is deleted without that
 * copy: a Run value that is gone cannot be restored from anywhere else.
 */
const STARTUP_BACKUP_FILE = path.join(
    process.env.APPDATA || path.join(os.homedir(), '.config'),
    'NexusOptimizer',
    'startup-backup.json'
);

/** The value `reg query` printed, or null when it printed none. */
function parseRegValue(stdout) {
    for (const line of String(stdout || '').split(/\r?\n/)) {
        const match = /^\s{4}(.+?)\s{4}(REG_[A-Z_]+)\s{4}(.*)$/.exec(line);
        if (match) return { name: match[1], type: match[2], data: match[3] };
    }
    return null;
}

function readStartupBackup() {
    try {
        const parsed = JSON.parse(fs.readFileSync(STARTUP_BACKUP_FILE, 'utf8'));
        return parsed && typeof parsed === 'object' ? parsed : {};
    }
    catch {
        return {};
    }
}

function writeStartupBackup(entries) {
    fs.mkdirSync(path.dirname(STARTUP_BACKUP_FILE), { recursive: true });
    fs.writeFileSync(STARTUP_BACKUP_FILE, JSON.stringify(entries, null, 2), 'utf8');
}

/** One entry per key and value name: the same name can live in two keys. */
function startupBackupId(regKey, valueName) {
    return `${regKey}\\${valueName}`.toLowerCase();
}

export async function executeToggleStartupItem(data) {
    if (!isWindows) {
        return { success: false, messageKey: 'hostStartupWindowsOnly', message: 'Startup management through the registry applies to Windows only.' };
    }
    const regKey = normalizeRegistryKey(data.regKey);
    if (!regKey || !isValidRegistryKey(regKey)) {
        return { success: false, messageKey: 'hostStartupKeyInvalid', message: 'Invalid startup key.' };
    }
    if (!data.valueName || !isValidRegistryValue(data.valueName)) {
        return { success: false, messageKey: 'hostStartupValueInvalid', message: 'Invalid startup value name.' };
    }
    const id = startupBackupId(regKey, data.valueName);
    try {
        if (data.enabled) {
            const entries = readStartupBackup();
            const entry = entries[id];
            if (!entry) {
                return {
                    success: false,
                    messageKey: 'hostStartupNoBackup'
                };
            }
            await runPrivileged('reg.exe', ['add', entry.key, '/v', entry.name, '/t', entry.type, '/d', entry.data, '/f'], { timeout: 10000, windowsHide: true });
            delete entries[id];
            try { writeStartupBackup(entries); } catch { /* the value is back; a leftover copy is harmless */ }
            return { success: true, message: `Startup entry ${entry.name} restored in ${entry.key}.` };
        }

        // Read the value first: the delete below cannot be undone without it.
        const { stdout } = await execFileAsync('reg.exe', ['query', regKey, '/v', data.valueName], { timeout: 5000, windowsHide: true });
        const value = parseRegValue(stdout);
        if (!value) {
            return { success: false, messageKey: 'hostStartupUnreadable' };
        }
        const entries = readStartupBackup();
        entries[id] = {
            key: regKey,
            name: data.valueName,
            type: value.type,
            data: value.data,
            disabledAt: new Date().toISOString()
        };
        try {
            writeStartupBackup(entries);
        }
        catch (err) {
            // No copy, no delete: stopping here keeps the entry working.
            return { success: false, messageKey: 'hostStartupError', messageParams: { message: failureReason(err) }, message: `Startup error: ${failureReason(err)}` };
        }
        await runPrivileged('reg.exe', ['delete', regKey, '/v', data.valueName, '/f'], { timeout: 10000, windowsHide: true });
        return { success: true, messageKey: 'hostStartupDisabled', messageParams: { name: data.valueName }, message: `Startup entry ${data.valueName} disabled in the registry. A copy was saved and can be restored from the app.` };
    }
    catch (err) {
        return { success: false, messageKey: 'hostStartupError', messageParams: { message: await permissionDetail(err) }, message: `Startup error: ${failureReason(err)}` };
    }
}
/**
 * 8. REAL DEEP DISK CLEANING
 *
 * Implemented once in `src/shared/systemClean.js` so the Express server and
 * the Electron main process cannot drift apart. Only explicitly supported
 * targets are touched, and Windows Prefetch is deliberately left alone:
 * deleting it slows down application launches.
 */
export { CLEAN_TARGET_IDS, WINDOWS_CLEAN_DIRS, executeDeepSystemClean } from '../shared/systemClean.js';

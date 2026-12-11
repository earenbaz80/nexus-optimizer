import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guard against values and labels nobody measured, and against user-facing
 * text that skipped the i18n keys. Each of these came back once already:
 * "100% OFFLINE", "Android Mobile HAL", the WHQL publisher name and the x64
 * default architecture.
 */

const ROOTS = ['src/components', 'src/App.tsx'];

/** Literals that state a fact the app cannot prove. */
const FORBIDDEN = [
  '100% OFFLINE',
  '100 % OFFLINE',
  'Android Mobile HAL',
  'x64 (64-bit)',
  'Microsoft Windows Hardware Compatibility Publisher',
  'Game Turbo Core'
];

/** Directories that may hold a forbidden literal as data for a test. */
const SKIPPED = ['src/tests/'];

/**
 * Labels that still render as literal JSX text. They are already on screen, so
 * the guard accepts them for now; the list only shrinks, and any new text that
 * is not here fails the test.
 */
const KNOWN_HARDCODED = [
  'NEXUS',
  'NEXUS BIOS / POST TELEMETRY',
  'OPTIMIZER DESKTOP SYSTEM',
  'TERMINAL COMMAND.COM [NEXUS CLI]',
  '[ KILL ]',
  'BOGOMIPS',
  'Heap JS V8:',
  'Arquitectura:',
  'PID',
  'SYS',
  'CPU',
  'CPU:',
  'CPU %',
  'RAM',
  'RAM:',
  'RAM MB',
  'PWA',
  'WHQL',
  'winget',
  'Linux Bash',
  'Windows PC',
  'GNU/Linux PC',
  'Web Crypto SHA-256',
  'GPU WebGL Active Viewport',
  'Throughput',
  // Generics that the plain-text scan reads as text: TypeScript, not markup.
  'new Promise',
  'Promise'
];

/**
 * Promises in the translation table that no measurement backs. They shipped in
 * seven languages and came back once already: "100% Real Hardware", "100%
 * Offline", "Zero Simulation" and "Native performance".
 */
const PROMISE_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: '100% real', pattern: /100\s?%.{0,40}(real|echt|réel|reale|matériel|実)/i },
  { label: '100% offline', pattern: /100\s?%.{0,20}(offline|hors ligne|オフライン|sin conexión)/i },
  {
    label: 'zero simulation',
    pattern: /(z[eé]ro|cero|keine|sin|aucune|nessuna|sem)\s*(simulaci|simulation|simulazione|simulação)/i
  },
  {
    // The same promise written as a policy: "ningún tipo de simulación",
    // "keine Art von Simulation", "シミュレーション…許可されません".
    label: 'no simulation policy',
    pattern: /(ningún|ningun|aucune|nessuna|keine|nenhum|sem|no)\s+(tipo de\s+)?(simulación|simulation|simulazione|simulação)/i
  },
  { label: 'no simulation policy (ja)', pattern: /シミュレーション.{0,20}許可されません/ },
  // The gaming profile only switches the Windows plan; it does not boost anything.
  { label: 'invented turbo profile', pattern: /turbo gaming|gaming pro/i }
];

/** Marketing phrases that claim native speed. */
const NATIVE_PROMISES = [
  'rendimiento nativo',
  'native performance',
  'performance native',
  'prestazioni native',
  'desempenho nativo',
  'ネイティブのパフォーマンス'
];

/** Copy for the install button. The app loads without a network, but its data needs the host. */
const PWA_OFFLINE =
  /(offline|sin conexión|hors ligne|オフライン|sem conexão|senza connessione|keine Verbindung)/i;

/** The optimize step purges caches; it applies no patches. */
const PATCH_CLAIM = /\b(parche|parches|patch|patches|correctif|correctifs)\b|パッチ/gi;

/** The network panel reads no MTU from the system. */
const MTU_CLAIM = /MTU.{0,40}(detect|encontr|found|erkannt|détect|rilevat|検出)/i;

/** Jitter is measured after a test, so no text can promise zero jitter. */
const JITTER_PROMISE =
  /(cero|zero|sin|without|ohne|sans|senza|sem|ゼロ)\s*[- ]?(jitter|gigue|ジッター)|(jitter|gigue|ジッター)\s*なし/i;

/**
 * Keyed claims: the feature behind these keys does less than the broad phrase
 * suggests, so the key's text cannot say it. The registry scan reads App Paths,
 * uninstall folders and Run entries only; the uninstaller deletes no leftovers;
 * the driver quick link opens a read-only module; the scan measures no speed;
 * and the browser, not the app, can shield a fingerprint.
 */
/** Words that promise a speed or optimization gain in the seven languages. */
const OPTIMIZATION =
  /optimiz|optimis|otimiz|optimier|ottimizz|最適化|aceler|acceler|beschleunig|veloc|potenci|boost/i;

/** Words that name GPU acceleration, which the app never reads. */
const ACCELERATION =
  /aceler|acceler|beschleunig|accélér|acceleraz|aceleraç|高速化|アクセラレーション|acceleration/i;

/** Words that name a health figure or state, which the app measures nowhere. */
const HEALTH = /salud|health|gesundheit|zustand|santé|salute|saúde|soh|ヘルス|健康|状態/i;

/** Words that claim a deep clean, which only clears temp files and app caches. */
const DEEP_CLEAN = /profund|profond|deep|gründlich|tiefen|approfond|詳細/i;

/** Words that call the timed loop IPC or FLOPS. */
const IPC_FLOPS = /\bIPC\b|\bFLOPS?\b|instructions per cycle/i;

/** Wording that presents a buffer copy as RAM speed or bandwidth. */
const MEMORY_SPEED =
  /velocidad (de la )?(memoria|ram)|ram speed|ram-geschwindigkeit|vitesse (de la )?m[ée]moire|velocità della memoria|velocidade da memória|メモリ速度|ancho de banda|bandwidth|bandbreite|largeur de bande|larghezza di banda|largura de banda|帯域/i;

/** Words that name physical cores or a multi-core test. */
const PHYSICAL_CORES =
  /multi-?core|multinúcleo|multinucleo|multi-cœur|multicore|マルチコア|núcleos? físicos?|physical (cpu )?cores?|physische[rn]? (cpu-)?kerne|cœurs? physiques?|core fisici|núcleos físicos|物理コア/i;

/** Wording that presents a one-shot reading as live. */
const LIVE = /en vivo|\blive\b|echtzeit|temps réel|tempo reale|リアルタイム|tiempo real|real ?time/i;

const KEY_CLAIMS: Array<{ key: RegExp; label: string; pattern: RegExp }> = [
  {
    key: /^(cat_registry_issues_desc|helpTopicRegistryContent0)$/,
    label: 'registry depth',
    pattern: /\bDLLs?\b|\bActiveX\b|\bCOM\b|extension|estensione|extensi|Erweiterung|Dateiendung|拡張子/i
  },
  {
    key: /^(uninstaller_module_title|total_software_mgmt|helpTopicUninstallerTitle)$/,
    label: 'leftover purge in title',
    pattern: /residu|leftover|résidu|resíduo|残存|残留|\brest[eo]s?\b|purge|purgar/i
  },
  {
    key: /^quick_launch_drivers$/,
    label: 'driver updater',
    pattern: /updat|actualiz|aktualis|mise à jour|aggiorn|atualiz|アップデータ|更新/i
  },
  {
    // The module reads the signed-driver list, the .inf, the catalog signature
    // and installed software. It inspects no Windows subsystem, DirectX adapter,
    // disk controller or network adapter.
    key: /^(drvPlatformDescWindows|drvPlatformDescLinux)$/,
    label: 'subsystem, DirectX or controller claim in the driver description',
    pattern: /subsistemas?|subsystems?|DirectX|controladoras? de disco|disk controllers?|Festplattencontroller|contrôleurs? de disque|controller[^.]*disco|ディスク コントローラー|adaptadores? de red|network adapters?|Netzwerkadapter|adaptateurs? réseau|adattatori? di rete|adaptadores? de rede|ネットワーク アダプター/i
  },
  {
    // The module lists signed drivers and installed software. It reads no
    // runtime list and, on Linux, no kernel module list or kernel version. The
    // quick link names no hardware categories.
    key: /^(drivers_module_title|drivers_subtab_software|drvSoftwareHeader|helpTopicDriversTitle|drvHeroDescLinux|quick_launch_drivers_desc|helpTopicShortcutsContent1)$/,
    label: 'runtime, kernel module or hardware category claim in the driver labels',
    pattern: /runtimes?|ランタイム|módulos? que (el|o) kernel|modules? the kernel|Module, die der Kernel|modules? que (le|o) noyau|moduli riportati dal kernel|カーネルが示す|versión del kernel|kernel version|Kernel-Version|version du noyau|versione del kernel|versão do kernel|カーネル ?バージョン|GPU|Chipset|チップセット|Red, Audio|Network, Audio|Réseau, Audio|Rete, Audio|Rede, Áudio|ネットワーク、オーディオ/i
  },
  {
    key: /^scan_state_completed_heading$/,
    label: 'peak performance',
    pattern: /peak|máxim|maxim|höchst|最高/i
  },
  {
    key: /^repair_recommendation$/,
    label: 'speed promise',
    pattern: /agiliz|aceler|accélér|acceler|beschleunig|velociz|高速化|速度向上/i
  },

  {
    // An unread swap is not 0 MB: the panel says "not available".
    key: /^rtmSwapNone$/,
    label: 'unread swap shown as zero',
    pattern: /0\s*(MB|Mo)\b|direct ?ram|RAM directa|direkter RAM|直接 ?RAM/i
  },
  {
    // The score starts at 100 and subtracts for registry values, startup entries
    // and CPU temperature. It measures no general system health, no disk
    // fragmentation and no recoverable space.
    key: /^helpTopicSmartcareContent3$/,
    label: 'invented health input or full-health claim',
    pattern: /fragment|frammenta|断片化|defrag|recoverable free space|espacio libre recuperable|rückgewinnbar|récupérable|recuperabile|recuperável|回復可能|salud del sistema|system health|Systemgesundheit|santé du système|salute del sistema|saúde do sistema|システム ヘルス/i
  },
  {
    // The disk map stops at host partitions: no folder tree, no file types.
    key: /^(treemapTitle|treemapDesc|scanStorage|scanningDisk)$/,
    label: 'folder tree claim',
    pattern: /WINDIRSTAT|treemap|\btree\b|árbol|arborescen|explor|esplorazione|exploração|carpetas|\bfolders?\b|Ordner|dossiers|cartelle|pastas|フォルダー|ディレクトリ|スキャン|\bscan|escane/i
  },
  {
    // `purge` only clears app caches, and the terminal has no `benchmark`
    // handler: that word ends in the host whitelist and is rejected.
    key: /^cliTermHelpText$/,
    label: 'terminal command that does not exist',
    pattern: /benchmark|memoria RAM|memory RAM|mémoire RAM|memória RAM|RAM purge|RAM-Bereinigung|RAM の即時/i
  },
  {
    // The hosts button downloads a file; the person applies it by hand, so the
    // subtitle must name the download and cannot say the block is in place.
    key: /^privHostsSubtitle$/,
    label: 'hosts blocker applied',
    pattern: /^(Bloquea|Blocks|Blockiert|Bloque la|Blocca|Bloqueia)\b|^テレメトリをブロック$|^(?!.*(descarg|download|télécharg|lädt|scarica|baixa|ダウンロード)).*$/i
  },
  {
    // The clipboard call writes empty text: it clears text, not images or files,
    // and the subtitle has to say so too.
    key: /^(privToastClipboardWiped|privClipboardSubtitle)$/,
    label: 'whole clipboard wiped',
    pattern: /por completo|completely|vollständig|entièrement|completamente|totalmente|完全に|^(?!.*(texto|text|texte|testo|テキスト)).*$/i
  },
  {
    // The section holds DNS flush and TCP settings; it accelerates nothing.
    key: /^toolkit_network_title$/,
    label: 'network accelerator',
    pattern: /acelerad|accelerat|beschleunig|accélér|アクセラレータ/i
  },
  {
    // The button writes one TCP autotuning value and reads it back, so no text
    // in this path, help included, can name an optimization or a speed gain.
    key: /^(tcp_tune_btn|hostTcpDone|hostTcpWindowsDone|hostTcpLinuxDone|hostTcpFailed|hostTcpFlushError|hostTcpIpcError|hostTcpUnsupported|helpTopicToolkitContent1)$/,
    label: 'tcp optimization',
    pattern: /optimiz|optimis|otimiz|optimier|ottimizz|最適化|aceler|acceler|beschleunig|veloc/i
  },
  {
    // The audit entry for the same TCP action: one autotuning value is written
    // and read back. No text in the log can name an optimization or a gain.
    key: /^auditTcpOptimized$/,
    label: 'tcp optimization in the audit log',
    pattern: OPTIMIZATION
  },
  {
    // The power entry activates an existing plan with `powercfg /setactive`.
    // It changes no setting inside the plan, so it is not an update.
    key: /^auditPowerUpdated$/,
    label: 'power plan update claim',
    pattern: /actualiz|update|aktualisier|mis à jour|aggiorn|更新/i
  },
  {
    // The process entry prints the memory read before the stop. Nothing reads
    // the memory again after the kill, so the log cannot claim it was freed.
    key: /^auditMemoryFreed$/,
    label: 'memory freed claim in the audit log',
    pattern: /liberad|liberat|freed|freigegeben|libér|解放/i
  },
  {
    // Linux reads totals from /proc/meminfo only. It reads no type or speed, so
    // the note and tooltip cannot name SMBIOS, the kernel or a module speed.
    key: /^(rtmRamLinuxSource|tooltip_ram_text_linux)$/,
    label: 'SMBIOS, kernel or module speed claim on Linux',
    pattern: /SMBIOS|kernel|noyau|カーネル|velocidad|speed|Geschwindigkeit|vitesse|velocità|velocidade|速度/i
  },
  {
    // The section lists the actions the app ran: cleanup, power, DNS, TCP and
    // process stops. It audits no system, so its title names the app actions.
    key: /^audit_logs_title$/,
    label: 'system audit claim in the log title',
    pattern: /audit|auditor|auditoría|auditoria|監査/i
  },
  {
    // The button opens the Windows System Restore tool. The app lists no
    // points and creates none, so the title names the tool it opens.
    key: /^restore_points_title$/,
    label: 'restore point list or creation claim',
    pattern: /puntos?|points?|punti|\bpunkte?\b|復元ポイント/i
  },
  {
    // The registry fix deletes one stale value and keeps the key; the KPI adds
    // every applied step, cleanup included. None of these keys name a repair.
    key: /^(registry_module_title|helpTopicRegistryTitle|registry_status_repaired|registry_status_unrepaired|btn_optimized_label|btn_tweaks_singular|btn_tweaks_plural)$/,
    label: 'correction or repair claim',
    pattern: /correcc|correç|correct|\bfix|repar|répar|ripar|reparo|修復|修正/i
  },
  {
    // The tooltip covers the cache purge and the temp cleanup. It measures no
    // performance gain, so its title names the app actions.
    key: /^tooltip_perf_title$/,
    label: 'performance gain claim',
    pattern: new RegExp(
      `${OPTIMIZATION.source}|rendimiento|performance|leistung|prestazioni|desempenho|パフォーマンス`,
      'i'
    )
  },
  {
    // The main flow scans, deletes temp files and app storage, and repairs
    // registry values. It measures no speed gain, so it cannot promise one.
    key: /^scan_state_idle_heading$/,
    label: 'optimization promise',
    pattern: OPTIMIZATION
  },
  {
    // The banner counts what the probes found; repair covers only temp files,
    // so it cannot promise a gain or a general repair.
    key: /^items_to_optimize$/,
    label: 'optimization, clean or repair claim',
    pattern: new RegExp(
      `${OPTIMIZATION.source}|limpi|clean|repar|bereinig|nettoy|répar|pulir|ripar|limpar|クリーン|修復`,
      'i'
    )
  },
  {
    // The scan adds the sizes of the files it found. It measures no recoverable
    // space, so the toast names the found files.
    key: /^toastDiagDone$/,
    label: 'recoverable space claim',
    pattern: /recuperab|récupérab|wiederherstellbar|rückgewinnbar|recuperabil|復元可能|回収/i
  },
  {
    // The toast reports app buffers and file sizes, not system RAM. The run may
    // only clean files, so the toast cannot name a repair.
    key: /^toastOptDone$/,
    label: 'optimization, system RAM or repair claim',
    pattern: new RegExp(
      `${OPTIMIZATION.source}|memoria|memory|speicher|mémoire|memória|メモリ|repar|répar|ripar|reparo|修復`,
      'i'
    )
  },
  {
    // Only the renderer's JS buffers are measured; the host purge is not run.
    key: /^(auditRamPurgeDone|auditRamPurgeIncomplete|toastRamPurge|runRamSubject)$/,
    label: 'host RAM purge',
    pattern: /\bRAM\b(?!\})|memoria RAM|memory|Speicher|mémoire|memória|メモリ/i
  },
  {
    // A clean category, the count of applied fixes and the end-of-run log
    // promise no speed gain and no deep clean.
    key: /^(clean_and_optimized|btn_optimized_label|auditCleanDone|auditCleanErrors)$/,
    label: 'optimization or deep-clean promise',
    pattern: new RegExp(`${OPTIMIZATION.source}|${DEEP_CLEAN.source}`, 'i')
  },
  {
    // The button acts on the selected categories, purges caches and temp files
    // only: not on everything, and it repairs no driver or startup item.
    key: /^fixAll$/,
    label: 'everything cleaned or repair claim',
    pattern: /\btodo\b|\ball\b|alles|tout|tutto|tudo|すべて|repar|repair|répar|ripar|修復/i
  },
  {
    // The network dialog measures ping, jitter and bufferbloat. It runs no
    // throughput test, so the button cannot promise network speed.
    key: /^title_network_btn$/,
    label: 'network speed test',
    pattern: /velocidad|speed|Geschwindigkeit|vitesse|velocità|velocidade|速度|throughput|Mbps/i
  },
  {
    // Both values come from the browser's connection estimate, not from a
    // measurement, so no label can present them as measured latency or RTT.
    key: /^(rtmNetLatency|netRttBase)$/,
    label: 'measured latency claim',
    pattern: /(?:latencia|latency|latence|Latenz|latenza|latência|レイテンシ)(?!\})|RTT Base|Base RTT|Basis-RTT|RTT de base|RTT base|基準 RTT/i
  },
  {
    // The benchmark renders WebGL particles, loops the CPU and copies a buffer.
    // It is a short benchmark, not a sustained stress test.
    key: /^(title_benchmark_btn|hwBenchHeader)$/,
    label: 'stress test claim',
    pattern: /estrés|estres|stress|負荷/i
  },
  {
    // These labels sit over the GPU renderer name. The app reads no
    // acceleration value, so they cannot name one.
    key: /^(smartGpu|rtmGpuCard)$/,
    label: 'GPU acceleration claim',
    pattern: ACCELERATION
  },
  {
    // The header button purges the JS buffers; the host decides what RAM, if
    // any, it gives back.
    key: /^hdrAriaPurgeRam$/,
    label: 'RAM freed claim',
    pattern: /liberar|liber|free|freigeb|libér|RAM を解放/i
  },
  {
    // Grade A means low added latency under load, not no delay at all.
    key: /^bufferbloatGradeA$/,
    label: 'no delay claim',
    pattern: /sin retraso|no delay|no noticeable delay|keine spürbare|aucun décalage|nessun ritardo|sem atraso|遅延なし/i
  },
  {
    // The test runs once and the scan only asks Windows to re-detect hardware;
    // neither streams live samples.
    key: /^(netScopeTitle|networkQualityTitle|manualScanScanning)$/,
    label: 'live monitoring claim',
    pattern: /en vivo|live|en direct|in diretta|ao vivo|ライブ|tiempo real|real time|echtzeit|temps réel|tempo reale|リアルタイム/i
  },
  {
    // The battery API reports level and charging state; it reports no battery
    // health or wear, so no title can offer a health figure.
    key: /^(batteryModalTitle|title_battery_btn|hdrAriaBattery)$/,
    label: 'battery health claim',
    pattern: HEALTH
  },
  {
    // The banner says the scan ended, not that every driver is current.
    key: /^manualScanCompleted$/,
    label: 'scan success claim',
    pattern: /éxito|success|erfolgreich|succès|sucesso|正常に|成功/i
  },
  {
    // The grid also holds drivers, registry, startup and network; only the junk
    // category cleans files.
    key: /^modulesTitle$/,
    label: 'file cleaning or inspection claim',
    pattern: /archivo|arquivo|file|fichier|bereinig|limpieza|cleaning|nettoyage|pulizia|limpeza|クリーンアップ/i
  },
  {
    // The scan runs three probes (client storage, host info, ping); it is not
    // deep and measures no performance. The CLI runs the same scan.
    key: /^(runScan|cliTermHelpText|cliTermScan)$/,
    label: 'deep scan claim',
    pattern: /profund|deep|tiefen|profond|approfond|詳細|rendimiento|performance|leistung|prestazioni|desempenho|パフォーマンス/i
  },
  {
    // sysinfo prints what the host and the browser answered; many readings
    // can be missing, so it cannot promise a complete summary.
    key: /^cliTermHelpText$/,
    label: 'complete summary claim',
    pattern: /complet|vollständig|vollstaendig|\bfull\b|entire|intégral|integrale|完全|すべて|全て|全部/i
  },
  {
    // The button opens CPU, RAM, disk and network telemetry, not processes or
    // threads.
    key: /^quick_launch_monitor_desc$/,
    label: 'process or thread claim',
    pattern: /proceso|process|hilo|thread|proces|processus|processi|processos|プロセス|スレッド/i
  },
  {
    // These headings show when the phase ends, even if a probe or the cleanup
    // failed; they cannot call the run complete or report issues.
    key: /^(scan_state_scanned_heading|scan_state_completed_heading)$/,
    label: 'complete scan or issues claim',
    pattern: /complet|vollständig|vollstaendig|完全|problema|issues|errores|falhas|problemi|problème|fehler|問題/i
  },
  {
    // The panel dates the last optimization; it runs no check, and a missing
    // record cannot read as today or as real time.
    key: /^(lastCheck|lastOptInitial)$/,
    label: 'check or real time claim',
    pattern: /\bcheck\b|contrôle|controle|チェック|\bhoy\b|today|heute|aujourd|oggi|hoje|今日|real ?time|tiempo real|echtzeit|temps réel|tempo reale|リアルタイム/i
  },
  {
    // The score subtracts for unfixed registry values, enabled startup entries
    // and CPU heat. The panel, the report and the CLI name an index, not PC
    // health, and a high score is high, not optimal.
    key: /^(healthLevel|tooltip_health_title|health_badge_label|pc_status_label|state_optimal|state_review|rptLabelHealth|cliTermIndexLabel)$/,
    label: 'system health or optimal state claim',
    pattern: new RegExp(
      `${HEALTH.source}|estado del pc|pc status|pc-status|état du pc|stato del pc|status do pc|óptim|optim|optimal|ottimo|ótimo|最適`,
      'i'
    )
  },
  {
    // The banner shows after any cleanup, failed or not; the app cleaned no
    // whole system.
    key: /^scanClean$/,
    label: 'whole system clean claim',
    pattern: /sistema limpio|system clean|system sauber|système propre|sistema pulito|sistema limpo|システムは正常/i
  },
  {
    // The dashboard shows the accumulated space the app freed, not the free
    // space left on the disk.
    key: /^(spaceFreed|runResultFreed)$/,
    label: 'free space instead of freed space',
    pattern: /espacio libre|espaço livre|free space|freier platz|空き領域/i
  },
  {
    // The run result names freed bytes and applied steps; it names no health
    // score and no fixed registry keys.
    key: /^runResultFreed$/,
    label: 'health score or keys in the run result',
    pattern: new RegExp(`${HEALTH.source}|claves|keys|problemas|issues|score|índice`, 'i')
  },
  {
    // The profiles apply a host power plan; they add no acceleration.
    key: /^rtmProfilesTitle$/,
    label: 'acceleration profiles',
    pattern: /acelerac|aceleraç|accelerat|acceleraz|beschleunig|accélér|高速化|boost|turbo|potenci/i
  },
  {
    // The tweak writes CPMINCORES; it promises no gaming gain and no maximum
    // performance, in any of the seven languages.
    key: /^tweakUnparkCpu$/,
    label: 'gaming or peak performance gain',
    pattern: /gaming|gioco|ゲーム|jeux|jogos|maximal|máxim|最高|potenci/i
  },
  {
    // The driver module reads the installed version, its date and the catalog
    // signature. The host reports no available version, so nothing is outdated.
    key: /^helpTopicDriversContent0$/,
    label: 'outdated driver detection',
    pattern: /desactualiz|outdated|veraltet|obsol|desatualiz|古い/i
  },
  {
    // The card title covers the OS, the GPU renderer and the CPU arch. No
    // kernel, memory or descriptor value is read, so neither the title nor the
    // description can name one. The description says so in a denial, which
    // isNegated must recognise.
    key: /^(smartKernelName|smartKernelDesc)$/,
    label: 'kernel, memory or descriptor settings measured',
    pattern: /kernel|noyau|カーネル|configuraci|configuração|configuration|Konfiguration|configurazione|parametri|parámetro|parameter|paramètre|parametro|パラメーター|alineaci|alinhament|memoria virtual|memória virtual|virtual memory|Speicher|descriptor|descripteur|accelerat|accelerazi|acceleraci|beschleunig|仮想メモリ|高速化/i
  },
  {
    // RegistryCleaner renders these two keys over registry entries, so neither
    // may talk about drivers or files: one entry is not a driver or a file.
    key: /^(registry_status_unrepaired|registry_entry_count)$/,
    label: 'driver or file word in the registry list',
    pattern: /desactualiz|outdated|veraltet|obsol|desatualiz|古い|archivos|files?|dateien|fichiers|arquivos|ファイル/i
  },
  {
    // RegistryCleaner marks a repaired entry, so the badge says repaired; it
    // is not a driver that became current.
    key: /^registry_status_repaired$/,
    label: 'driver status in the registry list',
    pattern: /al día|actualiz|up to date|aktuell|à jour|aggiornato|em dia|最新/i
  },
  {
    // The notice sits over scripts that run powercfg, registry writes and
    // sysctl: they apply settings at user level, not kernel level.
    key: /^runAsAdminNotice$/,
    label: 'kernel level change',
    pattern: /kernel|noyau|カーネル/i
  },
  {
    // The benchmark report's verdict comes from canvas FPS, a CPU loop and a
    // buffer copy; it rates no game and no rendering workload.
    key: /^(rptBmGreat|rptBmAdvice)$/,
    label: 'hardware verdict for games or rendering',
    pattern: /excepcional|excellent|ausgezeichnet|ottime|excelente|十分な|renderiz|\brender\b|gaming|juegos|jeux|giochi|spiele|jogos|ゲーム|fluidez|smoothness|Flüssigkeit|maximis|maximiz|maximier|purg/i
  },
  {
    // The inspector reads a hash, the PE machine field and the .inf lines; it
    // verifies no signature and checks no integrity.
    key: /^driverInspectorDesc$/,
    label: 'signature or integrity check',
    pattern: /integr|intégrit|integrità|整合性|verif|prüf|vérifi|firma|signature|署名/i
  },
  {
    // The tree root is the machine, not the C: drive: the host lists every
    // partition it reports.
    key: /^treemap_back_root$/,
    label: 'root fixed to C:',
    pattern: /C:|ドライブ|drive|disco|disk/i
  },
  {
    // `powercfg /setactive` activates an existing scheme and changes no
    // setting inside a plan.
    key: /^hostPowerChangeError$/,
    label: 'power plan settings changed',
    pattern: /cambiar|change|ändern|changer|modific|変更|alterar|modificar/i
  },
  {
    // These three messages come from the power-plan switch. The host rejects an
    // id it does not know, does not list a scheme, or reads back a different
    // active scheme. None of them creates or edits a plan.
    key: /^(hostPowerUnknown|hostPowerMissing|hostPowerNotConfirmed)$/,
    label: 'power plan created or modified',
    pattern: /desconocid|desconhec|unknown|unbekannt|inconnu|sconosciut|不明|no tiene|does not have|hat keinen|a pas le plan|non ha il piano|não tem|がない|no confirmó|did not confirm|nicht bestätigt|pas confirmé|non ha confermato|não confirmou|確認しません/i
  },
  {
    // The scan measures one request to the app's own backend. That round trip
    // is not network latency, and the scan reads no DNS cache or TCP setting.
    key: /^(cat_network_optim_name|cat_network_optim_desc|smartNetName|smartNetDesc|smartNetUnreadable|smartRtt)$/,
    label: 'network latency or TCP measurement',
    pattern: /latencia|latency|Latenz|Latenza|latência|レイテンシ|RTT|\bTCP\b|congesti|bottleneck|cuello|goulot|gargalo|ボトルネック|\bDNS\b/i
  },
  {
    // The scan runs `pnputil /scan-devices`: it asks Windows to re-detect the
    // hardware. It reads no driver list and scans no driver files.
    key: /^(hostScanFailed|hostScanDone|hostScanIpcError)$/,
    label: 'driver scan',
    pattern: /driver|controlador|treiber|pilote|ドライバー/i
  },
  {
    // Smart Care deletes temporary files and the thumbnail cache; it reads no
    // recent file list and no browsing history.
    key: /^helpTopicSmartcareContent2$/,
    label: 'privacy cleanup of browsing data',
    pattern: /privac|privacy|Datenschutz|vie privée|privacidade|プライバシー|recent|récents|recenti|recientes|navegaci|navigation|Surfspuren|traces|rastros|閲覧/i
  },
  {
    // Smart Care reads the app's web storage, the host status and a local RTT.
    // It reads no system configuration and no kernel settings.
    key: /^helpTopicSmartcareContent0$/,
    label: 'system configuration inspection',
    pattern: /configuraci|configuraç|configuration|Konfiguration|configurazione|構成/i
  },
  {
    // The temp cleanup touches %TEMP%, C:\Windows\Temp, the thumbnail cache
    // and, on Linux, /tmp. It deletes no browser data from other programs.
    key: /^helpTopicSmartcareContent1$/,
    label: 'browser data cleanup',
    pattern: /navegador|browser|navigateur|navegatore|ブラウザ/i
  },
  {
    // A probe that did not run is unknown; the grid cannot call it zero issues
    // or a clean category.
    key: /^scan_category_not_measured$/,
    label: 'zero or clean claim for an unmeasured probe',
    pattern: /\b0\b|cero|zero|limpio|clean|sauber|propre|pulito|limpo|正常/i
  },
  {
    // The count leaves out the probes that did not run, so its note cannot
    // call the total complete.
    key: /^scanFoundPartial$/,
    label: 'complete total for a partial count',
    pattern: /\btotal\b|complet|vollständig|completo|completa|完全|すべて/i
  },
  {
    // One number per kind: the memory label names no files or disk space.
    key: /^purgeFreedLabel$/,
    label: 'files or disk in the memory label',
    pattern: /archivo|file|datei|fichier|arquivo|disco|disk|espacio|space|platz|espace|spazio|容量/i
  },
  {
    // And the deleted-files label names no memory.
    key: /^cleanFreedLabel$/,
    label: 'memory in the files label',
    pattern: /memoria|memory|speicher|mémoire|memória|メモリ|\bRAM\b/i
  },
  {
    // The report prints the readings it has, with their provenance and gaps.
    // It audits nothing, so its title names readings, not an audit.
    key: /^rptTitle(Audit|Benchmark)$/,
    label: 'hardware audit claim',
    pattern: /audit|auditor|auditoría|auditoria|監査/i
  },
  {
    // The report prints one line per kind, so its memory label names no files.
    key: /^rptLabelPurgeFreed$/,
    label: 'files or disk in the report memory label',
    pattern: /archivo|file|datei|fichier|arquivo|disco|disk|espacio|space|platz|espace|spazio|容量/i
  },
  {
    // And its deleted-files label names no memory.
    key: /^rptLabelCleanFreed$/,
    label: 'memory in the report files label',
    pattern: /memoria|memory|speicher|mémoire|memória|メモリ|\bRAM\b/i
  },
  {
    // The report counts applied steps: a purge and a cleanup are not registry
    // keys or repaired problems.
    key: /^rptLabelFixed$/,
    label: 'registry keys or problems in the applied steps label',
    pattern: /clave|key|schlüssel|clé|chiav|chave|キー|problema|issue|fehler|erreur|errore|erro|問題/i
  },
  {
    // The monitor and the boot screen read what the browser and the host
    // answer; no probe inspects physical hardware.
    key: /^(hw_inspect_title|hw_specs_title|rescan_hw_btn|appMobileOpenFromPc)$/,
    label: 'physical inspection claim',
    pattern: /físic|fisic|physical|physisch|physique|real hardware|hardware real/i
  },
  {
    // The boot lines read the processor and the renderer; they verify no
    // physical core count and no graphics accelerator.
    key: /^(appPostCpu|appPostGpu)$/,
    label: 'verification or accelerator claim',
    pattern: /físic|physical|physisch|verific|verif|accelerat|acelerador|beschleunig|accélér/i
  },
  {
    // The benchmark renders particles, runs a float loop and copies a buffer
    // for a few seconds; it is not a stress test and shows no live samples.
    key: /^hwBenchIdleTitle$/,
    label: 'stress or real-time claim',
    pattern: /estrés|estresse|stress|real ?time|tiempo real|echtzeit|temps réel|tempo reale|リアルタイム/i
  },
  {
    // The host reports how much RAM is used, not the memory generation.
    key: /^rtmRamCard$/,
    label: 'memory generation claim',
    pattern: /DDR|GDDR|SDRAM/i
  },
  {
    // The card and the tooltip show OS usage. The module type and speed are
    // separate SMBIOS readings, so the usage cannot pass as a physical reading.
    key: /^(rtmRamCard|hdrRamTitle|tooltip_ram_text|tooltip_ram_text_linux)$/,
    label: 'physical memory claim for usage',
    pattern: /físic|fisic|physical|physisch|physique/i
  },
  {
    // The benchmark times a JavaScript float loop and a buffer copy; it does
    // not measure CPU compute capacity, RAM speed or memory bandwidth.
    key: /^(hwBenchIdleDesc|hwBenchStageRam)$/,
    label: 'compute capacity, RAM speed or bandwidth claim',
    pattern: /capacidad de cálculo|compute capacity|rechenleistung|capacité de calcul|capacità di calcolo|capacidade de cálculo|計算能力|velocidad de la (memoria|ram)|ram speed|ram-geschwindigkeit|vitesse de la mémoire|velocità della memoria|velocidade da memória|メモリ速度|ancho de banda|bandwidth|bandbreite|largeur de bande|larghezza di banda|largura de banda|帯域/i
  },
  {
    // The CPU stage times a JavaScript loop, the RAM stage copies a buffer
    // and the total adds those results; none of them measures IPC, RAM module
    // speed, physical cores or the hardware as a whole.
    key: /^(hwBenchStageCpu|hwBenchCpuLabel|hwBenchRamLabel|hwBenchGlobalScore|rptBmScore|rptBmCpu|rptBmRamSpeed|rptBmCores)$/,
    label: 'IPC, RAM speed, physical cores or global hardware score claim',
    pattern: new RegExp(
      `${IPC_FLOPS.source}|${MEMORY_SPEED.source}|puntuación global|global (hardware )?score|globale hardware|score global|punteggio globale|nexus\\s*score|${PHYSICAL_CORES.source}`,
      'i'
    )
  },
  {
    // The CPU score multiplies by the reported core count; the label says so
    // instead of claiming the test itself ran on several cores.
    key: /^hwBenchMultiCore$/,
    label: 'multi-core claim',
    pattern: PHYSICAL_CORES
  },
  {
    // navigator.hardwareConcurrency reports logical processors, not cores. The
    // report, the dashboard tooltip and the boot line read the same count.
    key: /^(rptHwCores|scCpuTooltipText|appPostCpu)$/,
    label: 'physical core claim',
    pattern: /cores?|\bkerne\b|prozessorkerne|cœurs?|núcleos?|コア|físic|physical|physisch|physique|fisici/i
  },
  {
    // The monitor stores the time of the last report; it inspects nothing new.
    key: /^rtmLastInspection$/,
    label: 'inspection claim',
    pattern: /inspecc|inspect|inspeção|ispezione|検査|prüfung/i
  },
  {
    // The privacy panel lists what a page can read; it adds no shield. The
    // section button and the header label open the same panel.
    key: /^(title_privacy_btn|privModalTitle|hdrAriaPrivacy)$/,
    label: 'security shield claim',
    pattern: /shield|escudo|bouclier|scudo|schild|schutzschild|seguridad|security|sicherheit|sicurezza|segurança|セキュリティ|盾|保護/i
  },

  {
    // The score is a weighted index from a timed float loop; it is neither
    // IPC nor FLOPS, and it is no live sample.
    key: /^(rtmIpcBenchmark|rptHwIpc)$/,
    label: 'IPC, FLOPS or live claim',
    pattern: new RegExp(`${IPC_FLOPS.source}|${LIVE.source}`, 'i')
  },
  {
    // The report's first section is one synthetic run, not a live stream.
    key: /^rptBmPerfSection$/,
    label: 'real-time claim in the benchmark section',
    pattern: LIVE
  },
  {
    // The privacy button opens a panel and the scan reads the installed lists;
    // neither audits hardware nor inspects a bus.
    key: /^(title_privacy_btn|manualScanDesc|manualScanHwidTitle|manualScanPlatformAudited)$/,
    label: 'audit or direct inspection claim',
    pattern: /audit|auditor|prüf|inspecc|inspect|ispezion|検査|buses? de datos|datenbus|bus de données|bus dati|データ バス/i
  },
  {
    // The conclusion prints the score band; it gives no recommendation.
    key: /^rptBmConclusion$/,
    label: 'technical recommendation claim',
    pattern: /recomend|recommend|empfehl|recommand|raccomand|推奨/i
  },
  {
    // The tier only bands this test's own score. It names no hardware class,
    // no use case and no rank above anything the user did not buy.
    key: /^hwBenchTier/,
    label: 'hardware class in a score band',
    pattern: /gamer|gaming|ultra|enterprise|workstation|high performance|alto rendimiento|hohe leistung|hautes performances|\bhigh\b|basic|básic|basique|basis|standard|estándar|oficina|office|büro|bureau|multitarea|multitasking|premium|extreme|ahorro|power saving|energiespar|économie|\btier\b/i
  },
  {
    // Each band has to state the numeric range the code applies.
    key: /^hwBenchTier/,
    label: 'score band without a numeric range',
    pattern: /^[^\d]*$/i
  },
  {
    // The value is a band of this test's score, so the row names a band and
    // not a category of hardware.
    key: /^rptBmTier$/,
    label: 'hardware category in the score band row',
    pattern: /categor|kategorie|catégorie|カテゴリ|\btier\b|ティア/i
  },
];

/** The uninstaller runs the app's own uninstaller; it deletes no leftovers. */
const LEFTOVER_WORD = /(restos?|leftover|leftovers|reste|restes|résidu|residu|sobras?|resíduos?|残存|残留)/i;
const LEFTOVER_PATH = /AppData|ProgramData/i;

/** Words that turn a claim into a true statement, e.g. "no borra restos en AppData". */
const NEGATIONS = [
  'not ',
  'nunca',
  'never',
  'nicht',
  'keine',
  'kein',
  'ohne',
  'aucun',
  'sans ',
  'pas ',
  'nessun',
  'non ',
  'senza',
  'não',
  'nem ',
  'sem ',
  'しません',
  'ありません',
  // General polite negative: covers 読み取りません, 行いません and similar.
  'ません',
  'nenhum',
  'nenhuma'
];

/**
 * Lowercase "no" denies a claim in Spanish and English, but in Portuguese it
 * is the preposition "em + o": "TCP Fast Open otimizado no kernel". It only
 * counts before the claim, where a Portuguese text puts "não" instead.
 */
const NO_BEFORE = 'no ';

/** A capitalised "No" opens a denial after a full stop: "… del programa. No borra". */
const NO_ANYWHERE = 'No ';

/** True when a denial covers the claim. */
function isNegated(value: string, index: number, length: number): boolean {
  const before = value.slice(Math.max(0, index - 50), index).toLowerCase();
  const around = value.slice(Math.max(0, index - 50), index + length + 50);
  const lower = around.toLowerCase();
  return (
    NEGATIONS.some((word) => lower.includes(word)) ||
    before.includes(NO_BEFORE) ||
    around.includes(NO_ANYWHERE)
  );
}

function walk(entry: string, out: string[] = []): string[] {
  let entries;
  try {
    entries = readdirSync(join(process.cwd(), entry), { withFileTypes: true });
  } catch {
    if (entry.endsWith('.tsx') || entry.endsWith('.ts')) out.push(entry);
    return out;
  }

  for (const item of entries) {
    walk(join(entry, item.name), out);
  }
  return out;
}

const FILES = ROOTS.flatMap((root) => walk(root)).filter(
  (file) => !SKIPPED.some((prefix) => file.startsWith(prefix))
);

/**
 * Text that sits between `>` and `<` with no braces or tag in between is a
 * literal JSX text node: it renders as is, with no i18n key. Code comparisons
 * such as `a > b && c < d` are dropped because they carry operators.
 */
function jsxTextWithoutKey(source: string): string[] {
  const hits: string[] = [];
  const pattern = />([^<>{}]*)</g;

  for (const match of source.matchAll(pattern)) {
    const text = match[1].replace(/\s+/g, ' ').trim();
    if (text.length === 0) continue;
    if ((text.match(/[A-Za-zÀ-ÿ]/g) ?? []).length < 3) continue;
    if (/[()=;?|&!]/.test(text)) continue;
    hits.push(text);
  }

  return hits;
}

describe('promesas en translations.ts', () => {
  const source = readFileSync(join(process.cwd(), 'src/i18n/translations.ts'), 'utf8');
  const lines = source.split(/\r?\n/);

  it('no hay textos que prometan de más', () => {
    const found: string[] = [];

    lines.forEach((line, index) => {
      const entry = line.match(/^\s+(\w+): "(.*)",?$/);
      if (!entry) return;
      const key = entry[1];
      const value = entry[2];
      const where = `line ${index + 1} ${key}`;

      for (const { label, pattern } of PROMISE_PATTERNS) {
        if (pattern.test(value)) found.push(`${where}: ${label}`);
      }
      for (const phrase of NATIVE_PROMISES) {
        if (value.toLowerCase().includes(phrase)) found.push(`${where}: ${phrase}`);
      }

      // The install button must not promise offline use.
      if (key.startsWith('pwa') && PWA_OFFLINE.test(value)) {
        found.push(`${where}: offline promise`);
      }

      // "Aplicando parches" and similar, unless the text says it does not.
      for (const match of value.matchAll(PATCH_CLAIM)) {
        if (!isNegated(value, match.index ?? 0, match[0].length)) {
          found.push(`${where}: patch claim`);
        }
      }

      // The MTU note must not claim a measurement, and no text promises jitter.
      if (MTU_CLAIM.test(value)) found.push(`${where}: MTU detected`);
      if (JITTER_PROMISE.test(value)) found.push(`${where}: jitter guarantee`);

      // "Elimina restos en AppData" and similar, unless the text denies it.
      const leftover = value.match(LEFTOVER_WORD);
      const leftoverPath = value.match(LEFTOVER_PATH);
      if (leftover && leftoverPath) {
        const start = Math.min(leftover.index ?? 0, leftoverPath.index ?? 0);
        const end = Math.max(
          (leftover.index ?? 0) + leftover[0].length,
          (leftoverPath.index ?? 0) + leftoverPath[0].length
        );
        if (!isNegated(value, start, end - start)) {
          found.push(`${where}: leftover claim in AppData`);
        }
      }

      // Broad claims tied to a key, unless the text denies them.
      for (const claim of KEY_CLAIMS) {
        if (!claim.key.test(key)) continue;
        for (const match of value.matchAll(new RegExp(claim.pattern.source, 'gi'))) {
          if (!isNegated(value, match.index ?? 0, match[0].length)) {
            found.push(`${where}: ${claim.label}`);
          }
        }
      }
    });

    expect(found).toEqual([]);
  });

  it('cada regla apunta a una clave existente', () => {
    const keys = new Set<string>();
    for (const line of lines) {
      const entry = line.match(/^\s+(\w+): ".*",?$/);
      if (entry) keys.add(entry[1]);
    }

    const missing = KEY_CLAIMS.filter((claim) => {
      const pattern = new RegExp(claim.key.source);
      return ![...keys].some((key) => pattern.test(key));
    }).map((claim) => claim.label);

    expect(missing).toEqual([]);
  });
});

describe('etiquetas inventadas', () => {

  it('la grilla no muestra cero cuando la sonda no corrió', () => {
    const source = readFileSync(join(process.cwd(), 'src/components/dashboard/SmartCareDashboard.tsx'), 'utf8');
    const ready = source.split(/\r?\n/).find((line) => line.includes("t('items_ready_label')"));

    expect(ready).toContain('measured');
    expect(ready).toContain("t('scan_category_not_measured')");
    expect(source).toContain('unmeasuredSelectedCount');
    expect(source).toContain("t('scanFoundPartial')");
  });
  it('el escáner de Linux no inventa una versión de módulo', () => {
    const source = readFileSync(join(process.cwd(), 'src/shared/systemScanner.js'), 'utf8');

    expect(source).not.toContain('Kernel Module');
  });

  it('no hay literales prohibidos en la interfaz', () => {
    const found: string[] = [];

    for (const file of FILES) {
      const source = readFileSync(join(process.cwd(), file), 'utf8');
      for (const literal of FORBIDDEN) {
        if (source.includes(literal)) found.push(`${file}: ${literal}`);
      }
    }

    expect(found).toEqual([]);
  });

  it('todo el texto visible pasa por una clave de i18n', () => {
    const found = FILES.flatMap((file) =>
      jsxTextWithoutKey(readFileSync(join(process.cwd(), file), 'utf8'))
        .filter((text) => !KNOWN_HARDCODED.includes(text))
        .map((text) => `${file}: ${text}`)
    );

    expect(found).toEqual([]);
  });
});

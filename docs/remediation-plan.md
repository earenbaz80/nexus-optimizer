# Nexus Optimizer — Plan de remediación (P1 + P2)

> Generado tras P0 (seguridad cerrada, commit `7b3e0e0`).
> Convención: cada item tiene **Archivo**, **Cambio**, **Criterio de aceptación** (verificable).

---

## P1 — Honestidad del producto (la app deja de mentir)

### P1.1 Endpoint `/api/system/processes` real (Windows + Linux)
- **Archivo**: `server.ts` (handler), `src/server/systemScanner.ts` (`getRealProcesses`), `electron/systemEngine.js` (duplicado → extraer a shared).
- **Cambio**: leer `Win32_Process` con `Get-CimInstance`, calcular CPU% por delta de `UserTime+KernelTime` entre dos muestras separadas por ~1s, memoria real (`WorkingSetSize`), threads (`ThreadCount`), usuario (`GetOwner`), status. Linux: `/proc/*/stat` + `/proc/*/status` (VmRSS).
- **Aceptación**: los procesos muestran valores distintos entre sí; matar uno con `/process/kill` reduce la lista; CPU total ≈ suma ponderada.

### P1.2 Hardware info sin fallbacks inventados
- **Archivos**: `server.ts` (`getRealCpuDetails`, `getRealRamDetails`, `getRealGpuDetails`, `getWindowsHardwareCached`, `getLiveCpuMetrics`), `electron/systemEngine.js` (duplicados).
- **Cambio**:
  - CPU: vendor/family/model/flags reales de `Win32_Processor` (o `/proc/cpuinfo`); eliminar lista `keyInstructions` inventada y `allFlagsCount: 64`. Si no se puede leer, devolver `null` y la UI muestra "no disponible".
  - RAM: tipo real (`Win32_PhysicalMemory.SMBIOSMemoryType` → DDR3/DDR4/DDR5), arquitectura real (`Win32_ComputerSystem`), canales reales.
  - GPU: nombre/driver/VRAM reales de `Win32_VideoController`; sin fallback "Intel HD 620".
  - Temperatura: si no hay sensor WMI disponible, mostrar "no disponible" (no inventar 29°C ni `cpuTemp+1`).
  - `getLiveCpuMetrics`: primera muestra devuelve `null` (no 8%), la UI muestra "—" hasta la segunda.
- **Aceptación**: ningún campo del panel de hardware contiene un literal hardcodeado; si falta dato, la UI dice "no disponible".

### P1.3 Purga de RAM honesta
- **Archivo**: `src/utils/realSystemEngine.ts` (`executeRealHostMemoryPurge`), `SystemContext.tsx` (`purgeRamNow`).
- **Cambio**: el resultado refleja bytes realmente liberados (delta de `performance.memory` o del endpoint). Si la plataforma no permite liberar, devolver `{ success: false, reason }`. Quitar `Math.abs(delta) + 12.0` y el mínimo de 8MB. `purgeRamNow` deja de restar MB ficticios de la telemetría.
- **Aceptación**: el número mostrado coincide con la medición posterior; si falla, toast de error, no de éxito.

### P1.4 Acciones que hoy no hacen nada
- **Archivo**: `src/context/SystemContext.tsx`.
- **Cambio por acción**:
  - `updateSingleDriver`/`updateAllDrivers`: si no hay un instalador real, deshabilitar el botón y mostrar "requiere instalador del fabricante" (no copiar versión).
  - `verifySingleDriver`/`verifySingleSoftware`: eliminar el `setTimeout(400ms)` falso; verificar contra una fuente real o quitar la verificación.
  - `defragRegistry`: renombrar a lo que realmente hace (limpiar caché web) o eliminar; no llamarlo "desfragmentar registro".
  - `autoOptimizeStartup`/`setStartupDelay`: implementar via `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` (deshabilitar con prefijo) o marcar como "no soportado".
  - `createRestorePoint`/`rollbackRestorePoint`: implementar con `Checkpoint-Computer` (requiere admin) o eliminar la feature y la UI asociada.
  - `startSystemScan`: quitar la animación falsa; escanear de verdad o mostrar el progreso real del endpoint.
- **Aceptación**: cada botón visible o bien ejecuta una acción real verificable, o bien está deshabilitado con tooltip explicativo. No hay `setTimeout` que simule éxito.

### P1.5 Terminal integrada honesta
- **Archivo**: `src/components/terminal/CliTerminalModal.tsx`.
- **Cambio**: los comandos propios (`chkdsk`, `sfc`, `ping`, `flushdns`) o bien se ejecutan via el catálogo real (y muestran salida real), o bien se eliminan y se lista solo `COMMAND_IDS`. Quitar la respuesta fabricada `dns.nexusoptimizer.net [127.0.0.1]` y "0 errores".
- **Aceptación**: ningún output del terminal contiene texto inventado; comandos desconocidos devuelven error real.

### P1.6 Health score y métricas de dashboard
- **Archivo**: `src/context/SystemContext.tsx` (`healthScore`, `totalIssuesRepaired`, `estimatedBootTimeSec`), `src/utils/realSystemEngine.ts`.
- **Cambio**: health score calculado a partir de métricas reales (CPU sustained, RAM, disco, issues de registro reales). Si no hay datos, mostrar "—". `estimatedBootTimeSec` viene de `Win32_OperatingSystem.LastBootUpTime` (delta real) o se elimina.
- **Aceptación**: el score cambia si se cambia el estado real del sistema; no hay constantes 98/85/12.

### P1.7 Deep clean ya honesto (hecho en P0)
- Verificar que `executeDeepSystemClean` reporta bytes reales en Windows/Linux y que la UI muestra 0 cuando no se liberó nada.

---

## P2 — Arquitectura y mantenibilidad

### P2.1 Unificar motor server ↔ Electron (eliminar ~1000 líneas duplicadas)
- **Archivos**: `src/server/systemScanner.ts`, `electron/systemEngine.js`, nuevo `src/shared/systemEngine.js` (o `.ts`).
- **Cambio**: mover `getRealInstalledApps`, `getRealDrivers`, `getRealRegistryIssues`, `getRealStartupItems`, `getRealCpuDetails`, `getRealRamDetails`, `getRealGpuDetails`, `getWindowsHardwareCached`, `getLiveCpuMetrics` a un módulo compartido. Ambos entry points importan de ahí. `systemScanner.ts` y `systemEngine.js` quedan como thin adapters (uno para Express, uno para Electron IPC).
- **Aceptación**: `grep -rn "Win32_PnPSignedDriver" src/ electron/` aparece una sola vez; tsc + node --check pasan.

### P2.2 Completar IPC para features rotas en el .exe
- **Archivos**: `electron/main.js`, `electron/preload.cjs`, `src/utils/realSystemEngine.ts`.
- **Cambio**: agregar canales `system:disks`, `system:memory-purge`, `system:ping`, `system:speed-test` (o reusar `run-command` con ids del catálogo). `fetchRealHostDisks` y `executeRealHostMemoryPurge` deben tener rama `electronAPI`. `measureRealPing`/`measureRealSpeedMbps` deben usar IPC o devolver `null` en Electron (no spam de 21 fetches/seg).
- **Aceptación**: en la app empaquetada, el analizador de disco y la purga de RAM funcionan; el profiler de red no genera requests fallidos.

### P2.3 Telemetría sin spam
- **Archivo**: `src/context/SystemContext.tsx` (loop de 1s).
- **Cambio**: intervalo a 5s; pausar cuando la pestaña no está visible (`document.visibilityState`); abortar fetches anteriores. Eliminar `measureRealPing` del loop (moverlo a acción manual).
- **Aceptación**: DevTools Network muestra ≤1 request cada 5s y 0 cuando la pestaña está en background.

### P2.4 Build / empaquetado
- **Archivos**: `package.json`, `electron-builder.json`, `electron-main.cjs`.
- **Cambio**: eliminar `electron-main.cjs` (muerto) y `electron-builder.json` (letra muerta, confirmado por `builder-effective-config.yaml`); mover toda la config a `package.json` con `arch: [x64]`, `buildResources: build`, `files: [dist/**, electron/**, src/shared/**, package.json]`. Corregir `clean` para Windows (`rimraf` o script node) y `electron:dev` para levantar el server.
- **Aceptación**: `npm run electron:build` produce un instalador que arranca y muestra datos reales.

### P2.5 Dependencias y lockfiles
- **Archivo**: `package.json`, `.npmrc`, `bun.lock`.
- **Cambio**: remover `@google/genai`, `react-is`, `dotenv` (no usados); eliminar `bun.lock` (o `package-lock.json`, elegir uno); quitar `legacy-peer-deps=true` y resolver el peer conflict real. Actualizar `metadata.json` y `README.md` (quitar referencia a `GEMINI_API_KEY`).
- **Aceptación**: `npm ci` limpio sin warnings de peer; `npm run lint && npm run build` verdes.

### P2.6 TypeScript estricto
- **Archivo**: `tsconfig.json`.
- **Cambio**: habilitar `strict: true` (al menos `strictNullChecks`, `noImplicitAny`), agregar `include: ["src", "server.ts", "vite.config.ts"]`, `exclude: ["dist", "node_modules"]`. Corregir los 110 `any` que bloqueen (los demás con `unknown` + narrowing).
- **Aceptación**: `npm run lint` pasa con `strict: true`.

### P2.7 Bundle y carga
- **Archivos**: `src/App.tsx`, `vite.config.ts`.
- **Cambio**: `React.lazy` + `Suspense` por pestaña; `manualChunks` para `recharts`, `motion`, `lucide-react`. Objetivo: chunk principal < 300KB.
- **Aceptación**: `vite build` produce ≥2 chunks; el mayor < 300KB gzip.

### P2.8 i18n completo
- **Archivos**: `src/i18n/translations.ts`, 8 componentes sin `t()` (HelpSystemModal, ManualDriverScanner, DriverFileInspector, WindowsNativeDriverTools, HardwareBenchmarkModal, PrivacySecurityModal, PWAInstallButton, CliTerminalModal) y `App.tsx`.
- **Cambio**: envolver todos los strings visibles con `t()`; agregar claves faltantes en los 7 idiomas; tipar `t` con `keyof typeof TRANSLATIONS.es` para autocompletado y detección de claves faltantes en compile time.
- **Aceptación**: `grep -rn "t(" ...` cubre todos los componentes; cambiar idioma cambia toda la UI.

### P2.9 Accesibilidad mínima
- **Archivos**: todos los componentes con `<button>`.
- **Cambio**: `aria-label` en botones solo-icono, `role` donde corresponda, focus visible (`:focus-visible` en `index.css`), error boundary en `App.tsx`, quitar `select-none` global (o limitarlo a zonas específicas).
- **Aceptación**: Lighthouse a11y ≥ 90; navegación por teclado completa.

### P2.10 Control de versiones y tests (base)
- **Cambio**: mantener el repo git (ya inicializado). Agregar Vitest + al menos tests para `commandCatalog.resolveCommandId`, `systemClean.resolveCleanTargets`, y el handler de `/process/kill` (mock de execFile). CI con GitHub Actions: `npm ci && npm run lint && npm run build && npm test`.
- **Aceptación**: `npm test` corre y pasa; PR no mergeable si falla CI.

---

## Orden de ejecución sugerido

1. P1.1 → P1.2 (datos reales primero; es la base del resto).
2. P1.3 → P1.4 → P1.5 → P1.6 (honestidad de acciones y UI).
3. P2.1 (unificación) — hacerlo **antes** de P2.2/P2.3 para no duplicar otra vez.
4. P2.2 → P2.3 → P2.4 → P2.5.
5. P2.6 → P2.7 → P2.8 → P2.9 → P2.10.

## Fuera de alcance (decisión explícita)

- No se agregan features nuevas. Solo se corrige lo existente.
- No se cambia el stack (Vite/React/Express/Electron). Se corrige el uso.
- No se toca la UI visual más allá de a11y y textos.

---

**Siguiente paso propuesto**: P1.1 — endpoint de procesos real. ¿Arranco?

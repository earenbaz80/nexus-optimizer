# Nexus Optimizer — Plan de remediación (P1 + P2)

> Generado tras P0 (seguridad cerrada, commit `7b3e0e0`).
> Convención: cada item tiene **Archivo**, **Cambio**, **Criterio de aceptación** (verificable).

---

## P1 — Honestidad del producto (la app deja de mentir)

### P1.1 Endpoint `/api/system/processes` real (Windows + Linux) — hecho
- **Estado**: hecho en `dc63514`. Verificado en Windows: `/api/system/processes` devolvió procesos reales con CPU y memoria distintos; matar un PID de prueba por `/process/kill` bajó la lista de 261 a 260; la suma de CPU de procesos rondó el total del host.
- **Archivo**: `server.ts` (handler), `src/server/systemScanner.ts` (`getRealProcesses`), `electron/systemEngine.js` (duplicado → extraer a shared).
- **Cambio**: leer `Win32_Process` con `Get-CimInstance`, calcular CPU% por delta de `UserTime+KernelTime` entre dos muestras separadas por ~1s, memoria real (`WorkingSetSize`), threads (`ThreadCount`), usuario (`GetOwner`), status. Linux: `/proc/*/stat` + `/proc/*/status` (VmRSS).
- **Aceptación**: los procesos muestran valores distintos entre sí; matar uno con `/process/kill` reduce la lista; CPU total ≈ suma ponderada.

### P1.2 Hardware info sin fallbacks inventados — hecho
- **Estado**: hecho en `dc63514`. Verificado en Windows: CPU, RAM DDR4 3200 MHz con 2 canales y arquitectura `x64-based PC`, GPU NVIDIA con driver real y temperatura de 28°C; sin placeholders, y lo ausente queda en `null`/“no disponible”.
- **Archivos**: `server.ts` (`getRealCpuDetails`, `getRealRamDetails`, `getRealGpuDetails`, `getWindowsHardwareCached`, `getLiveCpuMetrics`), `electron/systemEngine.js` (duplicados).
- **Cambio**:
  - CPU: vendor/family/model/flags reales de `Win32_Processor` (o `/proc/cpuinfo`); eliminar lista `keyInstructions` inventada y `allFlagsCount: 64`. Si no se puede leer, devolver `null` y la UI muestra "no disponible".
  - RAM: tipo real (`Win32_PhysicalMemory.SMBIOSMemoryType` → DDR3/DDR4/DDR5), arquitectura real (`Win32_ComputerSystem`), canales reales.
  - GPU: nombre/driver/VRAM reales de `Win32_VideoController`; sin fallback "Intel HD 620".
  - Temperatura: si no hay sensor WMI disponible, mostrar "no disponible" (no inventar 29°C ni `cpuTemp+1`).
  - `getLiveCpuMetrics`: primera muestra devuelve `null` (no 8%), la UI muestra "—" hasta la segunda.
- **Aceptación**: ningún campo del panel de hardware contiene un literal hardcodeado; si falta dato, la UI dice "no disponible".

### P1.3 Purga de RAM honesta — hecho
- **Estado**: hecho en `dc63514`. Verificado con tests y endpoint: la purga mide el delta real del heap, falla con motivo si no hay lectura y no resta MB de la telemetría; `POST /api/system/ram/purge` responde `measured: false` y la RAM se relee del host.
- **Archivo**: `src/utils/realSystemEngine.ts` (`executeRealHostMemoryPurge`), `SystemContext.tsx` (`purgeRamNow`).
- **Cambio**: el resultado refleja bytes realmente liberados (delta de `performance.memory` o del endpoint). Si la plataforma no permite liberar, devolver `{ success: false, reason }`. Quitar `Math.abs(delta) + 12.0` y el mínimo de 8MB. `purgeRamNow` deja de restar MB ficticios de la telemetría.
- **Aceptación**: el número mostrado coincide con la medición posterior; si falla, toast de error, no de éxito.

### P1.4 Acciones que hoy no hacen nada — hecho
- **Estado**: hecho. Verificado por código y tests: drivers abren Windows Update o avisan que no hay instalador, las verificaciones muestran la firma real o que no está disponible, `defragRegistry`/restore points/`setStartupDelay` se eliminaron y `startSystemScan` usa sondas reales sin `setTimeout` de éxito.
- **Archivo**: `src/context/SystemContext.tsx`.
- **Cambio por acción**:
  - `updateSingleDriver`/`updateAllDrivers`: si no hay un instalador real, deshabilitar el botón y mostrar "requiere instalador del fabricante" (no copiar versión).
  - `verifySingleDriver`/`verifySingleSoftware`: eliminar el `setTimeout(400ms)` falso; verificar contra una fuente real o quitar la verificación.
  - `defragRegistry`: renombrar a lo que realmente hace (limpiar caché web) o eliminar; no llamarlo "desfragmentar registro".
  - `autoOptimizeStartup`/`setStartupDelay`: implementar via `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` (deshabilitar con prefijo) o marcar como "no soportado".
  - `createRestorePoint`/`rollbackRestorePoint`: implementar con `Checkpoint-Computer` (requiere admin) o eliminar la feature y la UI asociada.
  - `startSystemScan`: quitar la animación falsa; escanear de verdad o mostrar el progreso real del endpoint.
- **Aceptación**: cada botón visible o bien ejecuta una acción real verificable, o bien está deshabilitado con tooltip explicativo. No hay `setTimeout` que simule éxito.

### P1.5 Terminal integrada honesta — hecho
- **Estado**: hecho. Verificado por código: `chkdsk`/`sfc` avisan que no se ejecutan desde el terminal, `ping` mide el servicio local, `flushdns` llama a la ruta real y los comandos desconocidos devuelven error del catálogo.
- **Archivo**: `src/components/terminal/CliTerminalModal.tsx`.
- **Cambio**: los comandos propios (`chkdsk`, `sfc`, `ping`, `flushdns`) o bien se ejecutan via el catálogo real (y muestran salida real), o bien se eliminan y se lista solo `COMMAND_IDS`. Quitar la respuesta fabricada `dns.nexusoptimizer.net [127.0.0.1]` y "0 errores".
- **Aceptación**: ningún output del terminal contiene texto inventado; comandos desconocidos devuelven error real.

### P1.6 Health score y métricas de dashboard — hecho
- **Estado**: hecho en esta sesión. `computeHealthScore` usa registro, arranque, CPU sostenida, RAM, disco y temperatura reales; lo no medido no resta y sin lecturas el score queda en “—”. `totalIssuesRepaired` cuenta acciones aplicadas y `estimatedBootTimeSec` está eliminado.
- **Archivo**: `src/context/SystemContext.tsx` (`healthScore`, `totalIssuesRepaired`, `estimatedBootTimeSec`), `src/utils/realSystemEngine.ts`.
- **Cambio**: health score calculado a partir de métricas reales (CPU sustained, RAM, disco, issues de registro reales). Si no hay datos, mostrar "—". `estimatedBootTimeSec` viene de `Win32_OperatingSystem.LastBootUpTime` (delta real) o se elimina.
- **Aceptación**: el score cambia si se cambia el estado real del sistema; no hay constantes 98/85/12.

### P1.7 Deep clean ya honesto (hecho en P0)
- Verificar que `executeDeepSystemClean` reporta bytes reales en Windows/Linux y que la UI muestra 0 cuando no se liberó nada.

---

## P2 — Arquitectura y mantenibilidad

### P2.1 Unificar motor server ↔ Electron (eliminar ~1000 líneas duplicadas) — hecho
- **Estado**: hecho. La consulta a `Win32_PnPSignedDriver` vive solo en `src/shared/systemScanner.js`; server y Electron importan los módulos compartidos y `tsc` pasa.
- **Archivos**: `src/server/systemScanner.ts`, `electron/systemEngine.js`, nuevo `src/shared/systemEngine.js` (o `.ts`).
- **Cambio**: mover `getRealInstalledApps`, `getRealDrivers`, `getRealRegistryIssues`, `getRealStartupItems`, `getRealCpuDetails`, `getRealRamDetails`, `getRealGpuDetails`, `getWindowsHardwareCached`, `getLiveCpuMetrics` a un módulo compartido. Ambos entry points importan de ahí. `systemScanner.ts` y `systemEngine.js` quedan como thin adapters (uno para Express, uno para Electron IPC).
- **Aceptación**: `grep -rn "Win32_PnPSignedDriver" src/ electron/` aparece una sola vez; tsc + node --check pasan.

### P2.2 Completar IPC para features rotas en el .exe — hecho
- **Estado**: hecho. Verificado en la app empaquetada 1.2.1 (`win-unpacked` reconstruido con el cambio): `getDisks()` devolvió 5 particiones reales (C:, D:, E:, F:, G:) con total/usado/disponible/porcentaje, y `/api/system/disk` respondió 200 con las mismas 5; `purgeRam()` devolvió `{ success: false, measured: false, scope: null, freedMb: 0, messageKey: 'hostPurgeNotMeasured' }` (fallo honesto, sin MB ficticios); `/api/system/ping` respondió 200 con `timestamp`. El test de red de la UI ya no hace fetch externos: usa `measureRealPing()` y una segunda sonda local en paralelo, con textos que describen la variación de latencia local. En la prueba empaquetada generó 15 requests, todos `/api/system/ping` al API local, 0 externos, 0 `loadingFailed` y 0 respuestas ≥400; mostró `Idle Ping 3 ms`, `Loaded Ping 4 ms` y `Packet Loss 0% (0% packet loss)`. `npm run smoke:packaged` pasó OK; `tsc`, `check:i18n` y `build` pasaron.
- **Archivos**: `electron/main.js`, `electron/preload.cjs`, `src/utils/realSystemEngine.ts`.
- **Cambio**: agregar canales `system:disks`, `system:memory-purge`, `system:ping`, `system:speed-test` (o reusar `run-command` con ids del catálogo). `fetchRealHostDisks` y `executeRealHostMemoryPurge` deben tener rama `electronAPI`. `measureRealPing`/`measureRealSpeedMbps` deben usar IPC o devolver `null` en Electron (no spam de 21 fetches/seg).
- **Aceptación**: en la app empaquetada, el analizador de disco y la purga de RAM funcionan; el profiler de red no genera requests fallidos.

### P2.3 Telemetría sin spam — hecho
- **Estado**: hecho. Medido con el protocolo de DevTools Network en la app empaquetada 1.2.1: con la ventana visible, 26,0 s dejaron 5 requests, todos `/api/system/ping`, con separaciones de 4,995–5,006 s (≤1 request cada 5 s); con la ventana minimizada (`visibilityState=hidden`) durante 12,0 s hubo 0 requests. Se corrigió el doble ping al restaurar: el intervalo se re-ancla al volver a visible y se detiene mientras la ventana está oculta. Sonda Electron sobre el server de dev (`:3000`): visible 11 s → 2 pings separados 4,999 s; minimizada (`visibilityState=hidden`) 6 s → 0 pings; al restaurar hubo 1 ping a los 58 ms y los siguientes a +5.004 y +5.002 ms (≤1 cada 5 s). `telemetry.test.ts` pasa (9 tests).
- **Archivo**: `src/context/SystemContext.tsx` (loop de 1s).
- **Cambio**: intervalo a 5s; pausar cuando la pestaña no está visible (`document.visibilityState`); abortar fetches anteriores. Eliminar `measureRealPing` del loop (moverlo a acción manual).
- **Aceptación**: DevTools Network muestra ≤1 request cada 5s y 0 cuando la pestaña está en background.

### P2.4 Build / empaquetado — hecho
- **Estado**: hecho. `npm run electron:build -- --publish never` terminó con código 0 (Vite + electron-builder 26.18.1, Electron 44.12.2) y generó `Nexus Optimizer Setup 1.2.1.exe` (136 MB) y `Nexus Optimizer 1.2.1.exe` portable (121 MB), ambos `NotSigned`; `npm run smoke:packaged` pasó OK sobre `win-unpacked`. Setup NSIS reconstruido con el build final e instalado en silencio (`/S /D=G:\Temp\nexus-nsis-install`, código 0): `npm run smoke:packaged -- --exe "G:/Temp/nexus-nsis-install/Nexus Optimizer.exe"` pasó OK (isPackaged, API `http://127.0.0.1:41837`, 12 comandos, actualizador 200 con versión 1.2.1 y `supported=true`, UI montada). La sonda del ejecutable instalado mostró datos reales: host `G4minPc3d3L`, CPU i7-11700F con 16 núcleos y 25–38% de uso, 65.414 MB de RAM con 97% usado, 5 discos (C: 306.045 MB); la UI mostró `CPU: 38%`, `RAM: 97%` y score 84%. El desinstalador silencioso quitó la carpeta y la entrada de registro de la prueba. El portable también arrancó y montó UI/API, pero el smoke falló solo en el actualizador porque `supported=false` en portable (por diseño).
- **Archivos**: `package.json`, `electron-builder.json`, `electron-main.cjs`.
- **Cambio**: eliminar `electron-main.cjs` (muerto) y `electron-builder.json` (letra muerta, confirmado por `builder-effective-config.yaml`); mover toda la config a `package.json` con `arch: [x64]`, `buildResources: build`, `files: [dist/**, electron/**, src/shared/**, package.json]`. Corregir `clean` para Windows (`rimraf` o script node) y `electron:dev` para levantar el server.
- **Aceptación**: `npm run electron:build` produce un instalador que arranca y muestra datos reales.

### P2.5 Dependencias y lockfiles — hecho
- **Estado**: hecho. Se eliminaron `bun.lock`, `.npmrc` (`legacy-peer-deps=true`) y la capacidad Gemini de `metadata.json`; queda solo `package-lock.json` y la resolución de peers no genera conflictos.
- **Archivo**: `package.json`, `.npmrc`, `bun.lock`.
- **Cambio**: remover `@google/genai`, `react-is`, `dotenv` (no usados); eliminar `bun.lock` (o `package-lock.json`, elegir uno); quitar `legacy-peer-deps=true` y resolver el peer conflict real. Actualizar `metadata.json` y `README.md` (quitar referencia a `GEMINI_API_KEY`).
- **Aceptación**: `npm ci` limpio sin warnings de peer; `npm run lint && npm run build` verdes.

### P2.6 TypeScript estricto — hecho
- **Estado**: hecho. `strict: true` está activo y `npx tsc --noEmit` pasa; los `any` restantes no bloquean la compilación.
- **Archivo**: `tsconfig.json`.
- **Cambio**: habilitar `strict: true` (al menos `strictNullChecks`, `noImplicitAny`), agregar `include: ["src", "server.ts", "vite.config.ts"]`, `exclude: ["dist", "node_modules"]`. Corregir los 110 `any` que bloqueen (los demás con `unknown` + narrowing).
- **Aceptación**: `npm run lint` pasa con `strict: true`.

### P2.7 Bundle y carga — hecho
- **Estado**: hecho en esta sesión. `manualChunks` separa charts, motion, React e iconos; build verificado: `index` 252,4 KB gzip, `vendor-charts` 103 KB, `vendor-react` 63,9 KB, `vendor-motion` 40,4 KB; todos los chunks quedan bajo 300 KB.
- **Archivos**: `src/App.tsx`, `vite.config.ts`.
- **Cambio**: `React.lazy` + `Suspense` por pestaña; `manualChunks` para `recharts`, `motion`, `lucide-react`. Objetivo: chunk principal < 300KB.
- **Aceptación**: `vite build` produce ≥2 chunks; el mayor < 300KB gzip.

### P2.8 i18n completo — hecho
- **Estado**: hecho. `npm run check:i18n` pasa con 7 idiomas y 1514 claves; todos los componentes usan `t()` y `noInventedLabels.test.ts` pasa.
- **Archivos**: `src/i18n/translations.ts`, 8 componentes sin `t()` (HelpSystemModal, ManualDriverScanner, DriverFileInspector, WindowsNativeDriverTools, HardwareBenchmarkModal, PrivacySecurityModal, PWAInstallButton, CliTerminalModal) y `App.tsx`.
- **Cambio**: envolver todos los strings visibles con `t()`; agregar claves faltantes en los 7 idiomas; tipar `t` con `keyof typeof TRANSLATIONS.es` para autocompletado y detección de claves faltantes en compile time.
- **Aceptación**: `grep -rn "t(" ...` cubre todos los componentes; cambiar idioma cambia toda la UI.

### P2.9 Accesibilidad mínima — hecho
- **Estado**: hecho. Lighthouse 13.9.1 sobre `http://127.0.0.1:3000` (build de producción, tras agregar `<main>` al armazón y a las cuatro pantallas de aviso): preset móvil (default, pantalla de aviso de dispositivo) **100** sin audits fallidos; preset escritorio (app completa) **95** (≥ 90), con `landmark-one-main` en 1. Quedan fallando en escritorio `target-size` (botones de ventana de 16×16) y `label-content-name-mismatch` (botón de purga de RAM y botones de la barra lateral con texto visible distinto del `aria-label`). `npm run audit:focus`: 8/8 puntos pasan en oscuro y claro (foco visible ≥3,65:1 en oscuro y ≥4,34:1 en claro, sin recortes). Sonda de teclado en la app empaquetada: 57/57 controles visibles alcanzados con Tab en 58 pulsaciones, el ciclo vuelve al primero sin trampas; Enter activa la pestaña Telemetría y abre el modal CLI; Escape lo cierra. Se corrigió `useModalA11y`: el efecto depende solo de `isOpen` (antes un `onClose` nuevo en cada render re-ejecutaba la limpieza, restauraba el foco a mitad del modal y lo devolvía a `BODY` al cerrar), enfoca `[data-autofocus]` y restaura el foco al botón que abrió si sigue en el DOM. El input del modal CLI lleva `data-autofocus`. Sonda Electron sobre el server de dev: al abrir el modal CLI el foco queda en el `<input data-autofocus>` y sigue ahí tras escribir y esperar 1,5 s; Escape y el botón de cerrar devuelven el foco al botón Terminal CLI. Con la página enfocada, los 17 botones visibles del header marcaron `:focus-visible` con Tab, incluido el de batería; las corridas donde el botón no lo marcó coincidieron con `document.hasFocus() === false` (la ventana de la sonda perdió el foco del sistema), no con un fallo de la app.
- **Archivos**: todos los componentes con `<button>`.
- **Cambio**: `aria-label` en botones solo-icono, `role` donde corresponda, focus visible (`:focus-visible` en `index.css`), error boundary en `App.tsx`, quitar `select-none` global (o limitarlo a zonas específicas).
- **Aceptación**: Lighthouse a11y ≥ 90; navegación por teclado completa.

### P2.10 Control de versiones y tests (base) — hecho
- **Estado**: hecho. CI en `.github/workflows/ci.yml` corre instalación, typecheck, i18n, tests con cobertura, build y smoke empaquetado; la suite Vitest completa pasa en local (98 archivos, 658 tests) y `npm run smoke:packaged` pasó sobre el paquete `win-unpacked`. Los tests que fallaban en el runner (`spaceScan.test.ts` por la ruta corta 8.3 `RUNNER~1` frente al nombre largo de PowerShell y `headerTokenGate.integration.test.ts` por correr antes del build, sin `dist/index.html`) se corrigieron y se pasaron al PR #1. CI en GitHub sobre `d767164` (`run 52281335488`): `Typecheck, i18n, tests and build` (typecheck, i18n, tests con cobertura y build), `Packaged smoke test` y `Release bodies` pasaron. El PR #1 se mergeó en `main` (merge commit `cb4b311cfd54635444b6a5565fe62e652a285004`). La rama `main` tiene protección activa (verificada con la API): `protected:true`, `protection.enabled:true`, checks obligatorios de GitHub Actions `Typecheck, i18n, tests and build`, `Packaged smoke test` y `Release bodies`, `enforcement_level:"everyone"` (incluye administradores), sin force push ni borrado; un push directo a `main` fue rechazado por la protección y el PR con checks en verde quedó `mergeable_state:"clean"`.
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

**Pendientes para cerrar ítems parciales**: roadmap #5 (limpieza del registro de eventos) y roadmap #13 (gráfico de temperatura GPU). Opcional en P2.9: `target-size` de los botones de ventana y `label-content-name-mismatch` en la barra lateral y el botón de purga de RAM.

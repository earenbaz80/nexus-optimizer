# Roadmap: Nexus Optimizer → 100% Functionality

## Phase 1: Quick Wins (High Impact, Low Effort)
1. ✅ More privacy tweaks (telemetry, Cortana, location, ads, etc.) — add JSON entries
2. ✅ Service management UI (individual service control)
3. ✅ Scheduled tasks management (disable telemetry tasks)
4. ✅ Presets visible (show what each preset includes)

## Phase 2: Core Features (High Impact, Medium Effort)
5. ✅ Real system optimization (disk cleanup, event log cleanup, thumbnail cache): temp/system temp and thumbnail cache cleanup report real bytes; disk cleanup runs through the `cleanmgr` tweak; the `event-log` clean target clears Application, System, Security and Setup with `wevtutil cl` behind a UAC prompt when needed and reports the megabytes released by the `.evtx` files.
6. ✅ Windows Update management UI (dedicated panel)
7. ✅ Batch app install (checkboxes + install all selected)

## Phase 3: Quality (High Impact, High Effort)
8. ✅ Tests of integration (endpoints, IPC) — API gate, rate limit, token gate and IPC tests exist and pass.
9. ✅ Backup/restore of configuration — export/import controls added to Settings and covered by `configBackup.test.tsx`.
10. ✅ i18n complete (4 components remaining) — 7 languages, 1514 keys, `npm run check:i18n` passes.

## Phase 4: Polish (Low Impact, High Effort)
11. ✅ Dark/light mode UI (CSS for light theme)
12. ✅ Strict migration complete (reduce remaining `any`) — `strict: true`, `tsc --noEmit` passes.
13. ✅ Monitoreo en tiempo real robusto (network, disk, GPU temp charts): CPU/RAM y disco/red mantienen muestras reales y huecos; el monitor muestra un gráfico de temperatura GPU con la lectura real del host (`nvidia-smi` o sensores de LibreHardwareMonitor/OpenHardwareMonitor por WMI) y "no disponible" cuando no hay sensor.

## Current Progress
- Phase 1: Complete
- Phase 2: Complete
- Phase 3: Complete
- Phase 4: Complete

Last verified: 2026-12-28.

# Nexus Optimizer

Aplicación de escritorio para Windows y Linux que muestra el estado real del equipo y ejecuta acciones de mantenimiento sobre él. Mide hardware y telemetría (CPU, RAM, discos, red), lee el inventario de programas del registro de Windows y de la Microsoft Store, y ofrece desinstalador, procesos, drivers, servicios, ajustes, herramientas de Windows, registro y espacio en disco.

La app muestra solo lecturas reales del host: una lista no aparece hasta que su lectura responde, y lo que Windows rechaza o no se puede leer se muestra como "no disponible" o "no se pudo leer", nunca como un cero o un dato inventado.

## Capturas

| Diagnóstico | Servicios |
|---|---|
| ![Diagnóstico e inspección del sistema](docs/screenshots/dashboard.png) | ![Administrador de servicios de Windows](docs/screenshots/services.png) |
| **Configuración y actualizaciones** | **Desinstalador** |
| ![Configuración y actualizaciones](docs/screenshots/settings-updates.png) | ![Desinstalador de aplicaciones](docs/screenshots/uninstaller.png) |

## Arquitectura

- **Interfaz**: React + Vite + TypeScript en `src/`.
- **Servidor local**: Express en `server.ts`; se compila a `dist-server/server.mjs`. Expone la API `/api/*`, que en Windows/Linux ejecuta las lecturas y acciones reales sobre el sistema.
- **Shell de escritorio**: Electron en `electron/main.js` y `electron/preload.cjs`. En la app empaquetada arranca el servidor local en `127.0.0.1` (con puerto fijo o uno libre), carga la interfaz desde ese mismo origen y expone al renderer un puente acotado de IPC mediante `preload`.
- **Lógica compartida**: escaneo del sistema, hardware, Store, seguridad y utilidades en `src/shared/`, usada tanto por Electron como por el servidor.
- **Modo web/servidor**: `npm run dev` levanta la UI con Vite y la API en el mismo servidor, sin electronAPI. El cliente usa las rutas HTTP separadas del servidor (incluida la lectura de la Store) para el mismo comportamiento.

## Requisitos

- **Node.js 22** y npm (es la versión que usa el CI).
- **Windows 10/11 x64** para todas las funciones. Linux está soportado para las funciones comunes; las acciones exclusivas de Windows responden como no soportadas o no disponibles.
- Permisos: la app corre como usuario estándar. Las acciones que necesitan administrador piden elevación a Windows cuando se ejecutan.
- Para desarrollar con Electron: `npm install`. Si `node_modules/electron/dist` queda vacío (Electron 44 ya no trae postinstall), ejecutar una vez `node node_modules/electron/install.js`.

## Cómo correrla

```bash
npm install
```

Si faltan los binarios de Electron:

```bash
node node_modules/electron/install.js
```

### Modo web/servidor (desarrollo)

```bash
npm run dev
```

Abre `http://127.0.0.1:3000`. El puerto se puede cambiar con la variable `PORT` (por ejemplo, `PORT=3177 npm run dev` en Bash o `$env:PORT=3177; npm run dev` en PowerShell).

### App de escritorio en desarrollo

```bash
npm run electron:dev
```

Levanta el servidor en el puerto 3000 y abre la ventana de Electron apuntando a `http://localhost:3000`. Conviene usar el puerto por defecto: la ventana de desarrollo carga esa URL fija.

### Build y empaquetado

```bash
npm run build            # compila frontend (dist/) y servidor (dist-server/server.mjs)
npm run electron:build   # build + electron-builder
npm run electron:build:win
npm run dist             # limpia, compila y empaqueta; reintenta una vez si falla 7za
```

Los artefactos de Windows (instalador NSIS y versión portable) quedan en `dist-electron-build/`.

### Checks

```bash
npx tsc --noEmit          # tipos (también npm run lint)
npm test                  # Vitest
npm run test:coverage     # Vitest con cobertura (texto, HTML y lcov en coverage/)
npm run check:i18n        # claves de idioma en los 7 idiomas
npm run check:releases    # controla los releases publicados (necesita gh o GH_TOKEN)
npm run check:focus       # mide el anillo de foco y corre las pruebas de recorte
npm run audit:focus       # auditoría de foco en una ventana Electron
npm run audit:contrast    # auditoría de contraste
npm run smoke:packaged    # abre el paquete, comprueba que no tenga firma y que la API responda
```

`npm run audit:focus` y `npm run audit:contrast` necesitan el servidor de desarrollo en `http://127.0.0.1:3000`. `npm run check:focus` hace el build, levanta el servidor si hace falta, corre las tres pruebas de recorte y la auditoría normal.

## Seguridad

- **Solo local**: la API escucha únicamente en `127.0.0.1` y rechaza pedidos cuyo `Host` no sea loopback.
- **Sesión obligatoria**: cada llamada a `/api/*` necesita un token aleatorio por proceso. Hay dos modos:
  - **App empaquetada (Electron)**: Electron genera el token y se lo pasa al servidor local por código, nunca por `process.env`. El preload se lo entrega al renderer por IPC (`app:get-api-token`) y `apiFetch` lo envía en el header `X-Nexus-Token`, solo al origen de la API de Electron (no a otros puertos locales). En este modo el servidor exige ese header en `/api/*`, no emite cookie de sesión y una cookie sola no autoriza la llamada. El renderer no puede abrir URLs remotas ni protocolos que no sean `http`/`https`, y todo IPC valida que el pedido venga del frame principal de la app.
  - **Modo web/servidor**: el servidor genera el token en memoria y lo entrega en la cookie `nexus_session` (`HttpOnly`, `SameSite=Strict`), solo en una navegación de nivel superior de la app (`Sec-Fetch-Mode: navigate` y `Sec-Fetch-Site: none` o `same-origin`). No se entrega a `fetch`, subrecursos, otros puertos locales ni pedidos que no prueben ser una navegación. Cada llamada a `/api/*` exige esa cookie.
- **Protección de acciones**: los pedidos que modifican el sistema se aceptan solo si vienen del mismo origen de la app; también se validan `Origin` y `Sec-Fetch-Site`.
- **Electron endurecido**: `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webSecurity: true`. El renderer solo accede a las funciones expuestas por `preload.cjs`. Los enlaces externos se abren en el navegador y las ventanas nuevas se bloquean.
- **CSP**: la app aplica `Content-Security-Policy` (en `index.html` y en las respuestas de Electron); en producción los scripts son solo del propio origen. Las DevTools quedan deshabilitadas en el build empaquetado.
- **Privilegios**: la app no corre elevada por defecto. Las acciones que requieren administrador usan la elevación de Windows y, si el usuario cancela, la app informa que la acción no se aplicó. No toda acción muestra un aviso de UAC: `POST /api/system/drivers/backup/export` intenta exportar primero como usuario estándar y, si Windows lo permite, completa la exportación sin pedir elevación; solo muestra UAC si Windows deniega la exportación.
- **Scripts temporales**: los `.ps1` que crea la app en `%TEMP%` se limpian al arrancar si una corrida anterior se cortó.

## Verificación de descargas

Cada release de GitHub se construye desde su tag en `windows-latest`, no desde una máquina de desarrollo. El workflow comprueba que el tag coincida con la versión de `package.json`, empaqueta y publica tres archivos:

- `Nexus.Optimizer.X.Y.Z.exe` (portable),
- `Nexus.Optimizer.Setup.X.Y.Z.exe` (instalador),
- `SHA256SUMS.txt`.

Los ejecutables de CI se publican sin firma Authenticode: el build no usa certificado ni servicio de firma. Windows puede mostrar un aviso de SmartScreen al ejecutarlos. Verificar el hash contra `SHA256SUMS.txt` es la forma de comprobar que la descarga llegó completa.

### Actualizador integrado (Windows instalado)

La app empaquetada para Windows con el instalador NSIS incluye un actualizador sin firma Authenticode. Al iniciar consulta el último release público de GitHub. Si hay una versión nueva, el botón de **Configuración** muestra un punto discreto y, al abrir **Configuración**, aparece el aviso con la versión disponible. Si no hay conexión o el release no se puede leer, lo informa y no afirma que la versión esté al día.

El flujo es:

1. La etiqueta del release (`vX.Y.Z`) se compara como versión numérica contra la versión de la app. Solo continúa si es más nueva y el asset del instalador tiene el nombre exacto `Nexus.Optimizer.Setup.X.Y.Z.exe`.
2. Al pulsar **Descargar e instalar**, descarga el instalador y `SHA256SUMS.txt` del mismo release, siempre por HTTPS desde `github.com`. Calcula el SHA-256 del archivo descargado y lo compara con la línea de `SHA256SUMS.txt`. Si falta el hash o no coincide, borra la descarga y no instala nada.
3. Antes de ejecutar el instalador vuelve a calcular el SHA-256 del archivo guardado. Si cambió, lo descarta.
4. Lanza el instalador NSIS en modo silencioso (`/S`) y cierra la app para que se reemplacen los archivos.

Como el build no está firmado con Authenticode, el hash demuestra que el archivo coincide con el asset publicado en el release, no quién lo construyó. La confianza depende de HTTPS y de que el repositorio y sus releases de GitHub no estén comprometidos. Windows puede mostrar un aviso de SmartScreen al ejecutar el instalador.

La descarga y la instalación no arrancan solas: al iniciar solo se consulta el estado del release y la instalación necesita que la persona pulse **Descargar e instalar**. Abrir Configuración reutiliza el resultado de esa comprobación; el botón **Buscar actualización** fuerza una consulta nueva. No se consulta GitHub en segundo plano ni se descarga nada sin confirmación.

### Portable y Linux

- **Windows portable**: el ejecutable portable no puede reemplazarse a sí mismo mientras está en ejecución. El actualizador integrado lo detecta (variable `PORTABLE_EXECUTABLE_FILE`), no descarga nada y muestra que la actualización es manual: hay que descargar el portable nuevo del release y verificar su hash con `SHA256SUMS.txt`.
- **Linux**: el workflow de release publica solo archivos de Windows, así que no hay actualización automática. La app informa que la actualización es manual y enlaza al release.
- **Desarrollo o modo web** (`npm run dev`, `npm start`): no hay build empaquetado que actualizar; el actualizador responde que no está disponible.

El servidor local expone `GET /api/system/app-update`, `POST /api/system/app-update/download` y `POST /api/system/app-update/install`. El renderer hace un solo `GET` al iniciar (reutiliza la respuesta al abrir Configuración y solo repite la consulta con **Buscar actualización**) y nunca llama a las rutas `POST` sin que la persona pulse el botón. La ruta de instalación no acepta una ruta de archivo del cliente: solo ejecuta el instalador que el propio servidor descargó y verificó en `%TEMP%`.

### Cómo verificar un archivo descargado

Poné `SHA256SUMS.txt` en la misma carpeta que el `.exe` descargado y ejecutá:

```powershell
Get-FileHash -Algorithm SHA256 '.\Nexus.Optimizer.Setup.X.Y.Z.exe'
```

o, en Bash/Linux:

```bash
sha256sum -c SHA256SUMS.txt
```

El valor debe coincidir con la línea del archivo en `SHA256SUMS.txt` (el nombre debe ser idéntico). `SHA256SUMS.txt` usa saltos de línea LF para que `sha256sum -c` funcione en Linux y macOS sin convertirlo.

### Cómo se escriben las notas del release

El workflow arma las notas con una tabla de archivos, tamaño y SHA-256 de cada uno; incluye los commits desde el tag anterior. Dos reglas aplican a la lista de cambios:

- **El commit de versión no aparece**: un commit cuyo asunto empieza con `Sube la version a ` (con o sin tilde) solo cambia la versión y se omite. Si es el único commit desde el tag anterior, la lista dice `Solo el cambio de versión.`.
- **Un asunto en inglés aparece en español solo si está en la tabla**: `.github/release-notes-es.json` mapea asunto en inglés a texto en español. Si falta una entrada, el asunto queda en inglés para que el faltante se vea.

`npm run check:releases` lee los releases publicados y falla con código 1 si uno no cumple el formato: título `Nexus Optimizer X.Y.Z`, las cuatro secciones, una fila completa por archivo en el orden que escribe el workflow (los `.exe`, luego `SHA256SUMS.txt`, luego otros), sin líneas que el filtro de versión descartaría, y con tamaño y hash que coincidan con los archivos del release. `src/tests/releaseBodyCheck.test.ts` prueba esas reglas con releases simulados, sin red. El script necesita `gh` logueado o `GH_TOKEN`/`GITHUB_TOKEN`.

### Releases viejos sin tabla o sin checksums

Los releases anteriores al workflow tienen solo el link al changelog y algunos no tienen `SHA256SUMS.txt`. Se corrigen con los datos que ya tiene GitHub, no con una copia local:

1. Leer tamaño y hash de cada archivo del release:
   ```bash
   gh release view v1.0.4 --json body,assets \
     -q '.assets[] | "\(.name) \(.size) \(.digest)"'
   ```
   GitHub calcula el `digest` al recibir el archivo; conservar la parte posterior a `sha256:` como hash sin prefijo.
2. Escribir las notas con las mismas cuatro secciones de los releases actuales (`Archivos adjuntos`, `Cambios`, `Cómo verificar los checksums`, `Requisitos`) y aplicarlas:
   ```bash
   gh release edit v1.0.4 --notes-file notes.md
   ```
3. Si falta `SHA256SUMS.txt`, crear una línea por archivo publicado con el formato `<hash>  <nombre>` (dos espacios, hash sin prefijo, nombre exacto del asset), con saltos LF, y subirlo:
   ```bash
   gh release upload v1.0.4 SHA256SUMS.txt --clobber
   ```
   `--clobber` borra el asset anterior antes de subir el nuevo; conservar una copia hasta que el comando termine con 0.
4. Verificar el resultado desde el release: descargar los archivos a una carpeta vacía, correr `sha256sum -c SHA256SUMS.txt` y leer el cuerpo con `gh release view v1.0.4 --json body`. La URL pública puede servir una copia vieja un tiempo; el asset que devuelve la API es el vigente.

## Integración continua

`.github/workflows/ci.yml` corre en cuatro disparadores:

- **Push y pull request**: typecheck (`npx tsc --noEmit`), claves i18n (`npm run check:i18n`), tests con cobertura (`npm run test:coverage`, con el informe como artefacto) y build (`npm run build`); además, un trabajo `packaged` empaqueta sin firma y corre `npm run smoke:packaged`. Todo en `windows-latest` con Node 22.
- **Botón "Run workflow"** en la pestaña Actions (`workflow_dispatch`): solo `npm run check:releases`.
- **Una vez por día a las 06:00 UTC** (`schedule`): solo `npm run check:releases`, para detectar notas editadas a mano.
- **Un tag** (`v*`): además del CI completo, dispara `.github/workflows/release.yml`, que publica el release.

## Auditoría de foco y contraste

`npm run audit:focus` mide el anillo de foco en píxeles reales, en tema oscuro y claro. Abre una ventana oculta y lee una línea de píxeles en los cuatro bordes de cada control:

- el botón CLI del encabezado;
- el botón "Desinstalar" del desinstalador;
- el campo del modal CLI;
- un botón de la consola.

Informa el anillo de cada borde, su ancho y su contraste contra ambos vecinos. Escribe `verification/focus-audit.json` y `verification/focus-audit-light.json`. Falla si un borde no tiene anillo, si el contraste es menor a 3:1 contra un vecino, o si el control enfocado no es el esperado. Por defecto usa una ventana de 1400x900; se puede cambiar con `--size=900x800` o `AUDIT_SIZE`. Con `--app` mide dentro de la ventana real de Electron (`electron/main.js`, build de `dist/`).

Las pruebas de recorte verifican que la auditoría detecta anillos cortados:

- `npm run audit:focus:clip`: recorta derecha e inferior; espera `clipped: ["right","bottom"]`.
- `npm run audit:focus:clip:right`: recorta solo la derecha; espera `clipped: ["right"]`.
- `npm run audit:focus:clip:header`: usa `clip-path` en el botón del encabezado; espera `clipped: ["right"]`.

Cada prueba sale con 0 solo si ve exactamente lo esperado. `npm run check:focus` agrupa build, pruebas de recorte y auditoría normal.

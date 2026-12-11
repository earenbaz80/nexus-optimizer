# Working set en reposo

Cuánta memoria ocupa la app empaquetada cuando ya terminó de arrancar. Lo mide
`scripts/measure-working-set.mjs` y lo controla el job `Working set` de GitHub
Actions.

## Cómo se mide

```
node scripts/measure-working-set.mjs \
  --exe "dist-electron-build/win-unpacked/Nexus Optimizer.exe" \
  --runs 3 --samples 8 --interval 5 --json working-set.json
```

- `--runs 3`: tres lanzamientos independientes; se informa la mediana de las
  medianas de cada corrida.
- Sin warmup fijo: el arnés lanza la app con `--remote-debugging-port` y espera
  a que el DOM del renderer deje de contener `NEXUS BIOS` y muestre el índice
  del encabezado (`ÍNDICE`). Ese es el momento en que el dashboard está montado, dure
  el POST 50 s o 90 s. Si DevTools no abre en 20 s, cae a un fallback: espera al
  menos 60 s y seis muestras consecutivas con el mismo número de procesos y una
  dispersión menor a 10 MB. El método y el tiempo de cada corrida quedan en
  `readiness` del JSON.
- `--settle 5`: cinco segundos entre la señal de dashboard y la primera muestra.
- `--samples 8 --interval 5`: ocho muestras separadas 5 s por corrida.
- La cantidad medida es la suma de `WorkingSet64` de todos los procesos
  `Nexus Optimizer`, incluyendo sus procesos hijo (GPU, utility, renderer).

El job falla si la mediana supera `WORKING_SET_BUDGET_MB` (hoy 550 MB) mediante
`scripts/check-working-set-budget.mjs`, que lee el mismo `working-set.json` que
se sube como artifact.

## Qué lleva el JSON

El archivo se sube como artefacto del repo, así que lleva solo lo necesario
para comparar mediciones:

| Campo | Contenido |
| --- | --- |
| `exe` | Solo el nombre del ejecutable (`Nexus Optimizer.exe`), sin la ruta |
| `processName` | Nombre del proceso que se suma |
| `runs` | Mediana de cada corrida, en MB |
| `medianMb` | Mediana de las medianas |
| `readiness` | Una entrada por corrida con `mode` (`renderer` o `stabilized`) y `afterSec` |
| `samplesPerRun`, `intervalSec`, `settleSec` | Parámetros usados |
| `startedAt`, `finishedAt` | Fechas en ISO 8601 |

Quedan afuera la ruta completa del ejecutable y el avance del arranque
(`preview`, los primeros 120 caracteres del texto del dashboard). La ruta
puede mostrar el nombre de usuario de quien corre el arnés fuera de CI, y el
texto puede mostrar el hardware de esa máquina. El `preview` sigue saliendo en
la consola, pero no se guarda en el JSON.

El artefacto `working-set` se guarda 7 días (`retention-days: 7` en
`.github/workflows/working-set.yml`): después de esa fecha el enlace de
descarga deja de servir.

## Resultados

Medición del 8 de diciembre de 2026, ejecutable
`dist-electron-build/win-unpacked/Nexus Optimizer.exe` (build 12:39), con la
señal del renderer:

| Corrida | Procesos | Señal | Mediana |
| --- | --- | --- | --- |
| 1 | 4 | renderer@10,3 s | 410,4 MB |
| 2 | 4 | renderer@10,1 s | 407,6 MB |
| 3 | 4 | renderer@10,1 s | 407,2 MB |
| **Global** | | | **407,6 MB** |

La dispersión con esta señal fue de 3,2 MB entre corridas; la corrida anterior
del mismo arnés, sobre el build 12:34, había dado una mediana de 411,6 MB. La
tanda con warmup fijo de 90 s había dado 466,5 / 512,1 / 411,5 MB (mediana
466,5). No se hizo una comparación con el ejecutable viejo y el arnés nuevo, así
que no se puede atribuir la diferencia solo a la señal: el build también cambió.

## Comparación con la medición anterior y causa de la diferencia

Una medición previa daba 585,3 MB de línea base y 437,9 MB “actuales” (pooled),
con una diferencia que se documentó como ~105 MB fijos. Esa cifra fija no es
correcta:

- El proceso que falta en la medición baja es **`VideoCaptureService`**, el
  utility de Chromium para captura de video, que pesa **~116 MB**. Cuando ese
  proceso está vivo (por ejemplo, si algo enumeró dispositivos de media), la
  suma sube; cuando no, baja.
- La diferencia observada entre una corrida con y sin ese proceso **varía entre
  ~100 y ~190 MB**, porque también cambian la cantidad de procesos utility
  vivos y el estado de las cachés del renderer. En la tanda nueva, una corrida
  midió 4 procesos y otra 5.
- Por eso la comparación válida es contra la mediana de varias corridas con el
  misma señal de arranque, no contra un delta fijo atribuido a un solo proceso.

## Qué no mide

- No distingue memoria compartida entre procesos: sumar `WorkingSet64` cuenta
  páginas compartidas más de una vez, igual que `Get-Process | Measure-Object`.
- No mide memoria privada ni commit; para eso habría que cambiar la métrica en
  el script y en el presupuesto.
- La señal de arranque sale del DOM vía DevTools, no de un marcador propio de
  la app; si un cambio de UI deja de mostrar el índice del encabezado (`ÍNDICE`,
  que antes decía `SALUD DEL SISTEMA`), el arnés cae al fallback de muestras
  estabilizadas y lo registra como `stabilized`.

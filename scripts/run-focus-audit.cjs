/**
 * Auditor del anillo de foco: mide en píxeles reales el borde que dibujan las
 * reglas `:focus-visible`, para comprobarlo después de cada cambio de CSS.
 *
 *   npm run audit:focus                (requiere el server de dev en :3000)
 *   FOCUS_THEME=light npm run audit:focus
 *   ... --size=900x800                 (ventana más angosta)
 *   ... --app                          (ventana real de la app Electron)
 *   ... --theme=light --clip-test=uninstaller --clip-side=right
 *                                      (prueba de recorte, ver más abajo)
 *
 * Sale con código 1 si algún punto falla o si el server no lista programas
 * instalados; con 0 sólo cuando los puntos medidos pasan.
 *
 * Recorre los cuatro puntos que importan: el botón del header, el botón
 * "Desinstalar" del Desinstalador, el campo del modal CLI y un botón dentro de
 * la superficie de consola. En cada uno:
 *  - enfoca con foco de teclado (anterior + Tab) o directo si es un campo;
 *  - comprueba que `:focus-visible` coincida;
 *  - captura un frame de la ventana offscreen y lee los píxeles que cruzan los
 *    cuatro bordes: columna en el superior y el inferior, fila en el izquierdo
 *    y el derecho;
 *  - agrupa píxeles iguales en bandas y elige como indicador la banda que
 *    contrasta más contra sus dos vecinas;
 *  - da veredicto AA 1.4.11: los cuatro indicadores necesitan 3:1 contra cada
 *    vecina. Un lado sin banda de borde marca el anillo como recortado por el
 *    `overflow` del contenedor.
 *
 * Escribe verification/focus-audit.json (oscuro) y focus-audit-light.json.
 */
const { app, BrowserWindow, session } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE = process.env.AUDIT_URL || 'http://127.0.0.1:3000/';
// Prueba del recorte: recorta el control indicado y comprueba que sus lados
// salen en `clipped`. Un anillo por fuera se recorta con un contenedor con
// `overflow: hidden`; uno por dentro, con `clip-path` sobre el control.
//   electron scripts/run-focus-audit.cjs --clip-test=uninstaller --clip-side=right
const CLIP_TEST =
  process.env.FOCUS_CLIP_TEST ||
  (process.argv.find((arg) => arg.startsWith('--clip-test=')) || '').slice('--clip-test='.length);
// Lados que se recortan en la prueba: "right" deja aire arriba y abajo, "right,bottom"
// no deja aire ni a la derecha ni abajo.
const CLIP_SIDES = (
  process.env.FOCUS_CLIP_SIDES ||
  (process.argv.find((arg) => arg.startsWith('--clip-side=')) || '').slice('--clip-side='.length) ||
  'right,bottom'
).split(',').map((side) => side.trim()).filter(Boolean);
const THEME_ARG = (process.argv.find((arg) => arg.startsWith('--theme=')) || '').slice('--theme='.length);
const THEME_REQUEST = THEME_ARG || process.env.FOCUS_THEME;
const THEMES = THEME_REQUEST ? [THEME_REQUEST === 'light' ? 'light' : 'dark'] : ['dark', 'light'];
const MIN_RATIO = Number(process.env.FOCUS_MIN_RATIO || 3);
// Tamaño de la ventana de medición: --size=900x800 o AUDIT_SIZE. Sirve para
// ver si el layout angosto recorta algún anillo.
const SIZE_ARG = (process.argv.find((arg) => arg.startsWith('--size=')) || '').slice('--size='.length);
// `--app` mide la ventana de la app Electron real (main.js), con su preload,
// su CSP y su tamaño, en lugar de una ventana offscreen sobre el server.
const APP_MODE = process.argv.includes('--app');
const SIZE = (SIZE_ARG || process.env.AUDIT_SIZE || '1400x900').split('x').map(Number);
const WINDOW_WIDTH = SIZE[0] > 0 ? SIZE[0] : 1400;
const WINDOW_HEIGHT = SIZE[1] > 0 ? SIZE[1] : 900;

const SIDES = ['top', 'left', 'right', 'bottom'];
const capSide = (side) => side[0].toUpperCase() + side.slice(1);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getSessionCookie() {
  return new Promise((resolve, reject) => {
    const req = http.get(BASE, { headers: { Accept: 'text/html' } }, (res) => {
      const raw = res.headers['set-cookie'] || [];
      res.resume();
      const hit = raw.map((c) => c.split(';')[0]).find((c) => c.startsWith('nexus_session='));
      if (hit) resolve(hit.split('=')[1]);
      else reject(new Error('el server no entregó cookie de sesión'));
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('timeout pidiendo la cookie')));
  });
}

/**
 * Sin programas instalados no hay botón "Desinstalar" que medir y el chequeo
 * pasaría sin haber mirado ese punto. Se lee el inventario antes de abrir la
 * ventana y, si viene vacío, el script termina con error.
 */
function readInventory(cookie) {
  return new Promise((resolve) => {
    const url = new URL('api/system/software', BASE).toString();
    const req = http.get(url, { headers: { Accept: 'application/json', Cookie: `nexus_session=${cookie}` } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          const data = JSON.parse(body);
          resolve({ status: res.statusCode, count: Array.isArray(data.software) ? data.software.length : -1 });
        } catch (err) {
          resolve({ status: res.statusCode, count: -1, error: err.message });
        }
      });
    });
    req.on('error', (err) => resolve({ count: -1, error: err.message }));
    req.setTimeout(90000, () => req.destroy(new Error('timeout leyendo el inventario')));
  });
}

const channel = (v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};
const luminance = (c) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
const ratio = (a, b) => {
  const la = luminance(a);
  const lb = luminance(b);
  return Number(((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)).toFixed(2));
};
const css = (c) => `rgb(${c.r}, ${c.g}, ${c.b})`;
const same = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b;

/** Agrupa píxeles contiguos del mismo color en bandas con su ancho. */
function toBands(pixels) {
  const bands = [];
  for (const pixel of pixels) {
    const last = bands[bands.length - 1];
    if (last && same(last.color, pixel.c)) {
      last.pixels += 1;
      last.to = pixel.d;
    } else {
      bands.push({ from: pixel.d, to: pixel.d, pixels: 1, color: pixel.c });
    }
  }
  return bands;
}

/**
 * El indicador es la banda del borde que más contrasta contra sus dos vecinas.
 * Una hairline interior no gana: su vecina de adentro es el propio elemento.
 */
function pickIndicator(bands) {
  let best = null;
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i];
    if (i === 0 || i === bands.length - 1) continue;
    const before = bands[i - 1];
    const after = bands[i + 1];
    const contrastBefore = ratio(band.color, before.color);
    const contrastAfter = ratio(band.color, after.color);
    const min = Math.min(contrastBefore, contrastAfter);
    if (!best || min > best.min) {
      best = {
        index: i,
        color: css(band.color),
        width: band.pixels,
        from: band.from,
        to: band.to,
        contrastBefore,
        contrastAfter,
        beforeColor: css(before.color),
        afterColor: css(after.color),
        min,
        passes: min >= MIN_RATIO
      };
    }
  }
  return best;
}

/**
 * Hairline: banda angosta y clara junto al borde. Si la banda elegida como
 * indicador ya es clara y de 1-2px (p. ej. la línea blanca de la consola en
 * tema claro), esa misma banda cuenta como hairline: se informa con
 * `sameAsIndicator: true` en vez de decir que no hay hairline.
 */
function describeBand(bands, index, sameAsIndicator) {
  const band = bands[index];
  const before = bands[index - 1];
  const after = bands[index + 1];
  return {
    color: css(band.color),
    width: band.pixels,
    from: band.from,
    to: band.to,
    contrastBefore: ratio(band.color, before.color),
    contrastAfter: ratio(band.color, after.color),
    beforeColor: css(before.color),
    afterColor: css(after.color),
    sameAsIndicator,
    visible: true
  };
}

const isHairline = (band) => band.pixels <= 2 && luminance(band.color) >= 0.6;

/** El fondo de la página no es una hairline: es el hueco entre anillo y borde. */
const isPageBackground = (bands, index) =>
  same(bands[index].color, bands[0].color) || same(bands[index].color, bands[bands.length - 1].color);

function findHairline(bands, indicator) {
  if (indicator) {
    const own = bands[indicator.index];
    if (own && isHairline(own)) return describeBand(bands, indicator.index, true);
  }
  for (let i = 1; i < bands.length - 1; i += 1) {
    if (indicator && indicator.index === i) continue;
    if (!isHairline(bands[i]) || isPageBackground(bands, i)) continue;
    return describeBand(bands, i, false);
  }
  return {
    color: null,
    width: 0,
    sameAsIndicator: false,
    visible: false,
    reason: 'ninguna banda clara de 1-2px sobre el borde: el box-shadow interior queda bajo el outline'
  };
}

const TARGETS = [
  {
    id: 'header',
    label: 'Botón del header (CLI)',
    openTab: null,
    byTab: true,
    expr: "[...document.querySelectorAll('header button')].find((b) => /Terminal|CLI/i.test(b.getAttribute('title') || ''))"
  },
  {
    id: 'uninstaller',
    label: 'Botón "Desinstalar"',
    openTab: '6. Desinstalador',
    waitAfterTab: 5500,
    byTab: true,
    expr: "[...document.querySelectorAll('main button')].find((b) => /Desinstalar/i.test(b.innerText || ''))"
  },
  {
    id: 'console-input',
    label: 'Campo del modal CLI',
    openTab: null,
    openModal: true,
    byTab: false,
    expr: "[...document.querySelectorAll('[class*=\"fixed inset-0\"] input, [class*=\"fixed inset-0\"] textarea')].find((i) => i.getClientRects().length)"
  },
  {
    id: 'console-surface',
    label: 'Botón dentro de la consola',
    openTab: null,
    openModal: true,
    byTab: false,
    // El botón de cerrar es el único `button.console-surface` y siempre existe
    // cuando el modal está abierto: así no se mide un control de otro panel.
    expr: "[...document.querySelectorAll('button.console-surface')].find((b) => b.getClientRects().length)"
  }
];

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  if (!APP_MODE) {
    const cookie = await getSessionCookie();
    const inventory = await readInventory(cookie);
    if (inventory.count <= 0) {
      console.log('FOCUS_ERROR inventario vacío en ' + BASE + ': ' + JSON.stringify(inventory));
      console.log('FOCUS_ERROR se necesita al menos un programa instalado para medir el botón "Desinstalar"');
      app.exit(1);
      return;
    }
    console.log('FOCUS_INVENTORY programas=' + inventory.count);
    await session.defaultSession.cookies.set({ url: BASE, name: 'nexus_session', value: cookie, httpOnly: true });
  }

  /**
   * Bitmap BGRA a lector de píxeles sRGB, con límites de la imagen. `scaleX` y
   * `scaleY` pasan de píxeles CSS (los de getBoundingClientRect) a píxeles de la
   * captura, que en la app real pueden no coincidir por zoom o escala de pantalla.
   */
  const reader = (bitmap, width, height, scaleX = 1, scaleY = 1) => ({
    scaleX,
    scaleY,
    /** Lee un píxel del bitmap por coordenadas de la imagen (device px). */
    atDevice: (px, py) => {
      // Los bordes del control pueden caer fuera del bitmap si la ventana es chica.
      const x = Math.min(Math.max(Math.round(px), 0), width - 1);
      const y = Math.min(Math.max(Math.round(py), 0), height - 1);
      const i = (y * width + x) * 4;
      return { r: bitmap[i + 2], g: bitmap[i + 1], b: bitmap[i] };
    }
  });

  let win;
  let snapshot;

  if (APP_MODE) {
    // Arranca la app real: main.js crea su ventana, registra el preload y el CSP.
    // La sesión lleva la cookie del server para que la app cargue como siempre.
    const appCookie = await getSessionCookie().catch(() => null);
    if (appCookie) {
      await session.defaultSession.cookies.set({ url: BASE, name: 'nexus_session', value: appCookie, httpOnly: true });
    }
    const url = require('url');
    // En modo app se carga el HTML empaquetado de `dist` desde disco: es el CSS
    // que se entrega, con el preload y el CSP reales de la app.
    if (!process.env.VITE_DEV_SERVER_URL) {
      process.env.VITE_DEV_SERVER_URL = url.pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href;
    }
    await import(url.pathToFileURL(path.join(__dirname, '..', 'electron', 'main.js')).href);
    for (let i = 0; i < 120 && !BrowserWindow.getAllWindows().length; i += 1) await sleep(250);
    win = BrowserWindow.getAllWindows()[0];
    if (!win) {
      console.log('FOCUS_ERROR la app no abrió ninguna ventana');
      app.exit(1);
      return;
    }
    // La ventana nace en about:blank y main.js la carga después: hay que esperar
    // a que tenga URL real y a que la barra lateral exista.
    win.webContents.on('did-fail-load', (_e, code, desc, failedUrl) => {
      console.log('APP_FAIL_LOAD ' + code + ' ' + desc + ' ' + failedUrl);
    });
    let ready = false;
    for (let i = 0; i < 240 && !ready; i += 1) {
      const url = win.webContents.getURL();
      // La app puede cargar http (server) o file (HTML empaquetado).
      if (url && url !== 'about:blank') {
        try {
          ready = await win.webContents.executeJavaScript('!!document.querySelector("aside button")', true);
        } catch {
          ready = false;
        }
      }
      if (!ready) await sleep(500);
    }
    console.log('FOCUS_MODE app url=' + win.webContents.getURL() + ' lista=' + ready);
    if (!ready) {
      const start = await win.webContents.executeJavaScript(
        'JSON.stringify({ text: (document.body ? document.body.innerText : "").slice(0, 160), asides: document.querySelectorAll("aside").length, buttons: document.querySelectorAll("button").length })',
        true
      ).catch((err) => 'error: ' + err.message);
      console.log('FOCUS_ERROR la app no terminó de cargar: ' + JSON.stringify(start));
      app.exit(1);
      return;
    }
    snapshot = async () => {
      const image = await win.webContents.capturePage();
      const { width, height } = image.getSize();
      const view = await win.webContents.executeJavaScript('({ w: innerWidth, h: innerHeight })', true);
      const scaleX = view.w > 0 ? width / view.w : 1;
      const scaleY = view.h > 0 ? height / view.h : 1;
      return reader(image.toBitmap(), width, height, scaleX, scaleY);
    };
  } else {
    console.log('FOCUS_SIZE ' + WINDOW_WIDTH + 'x' + WINDOW_HEIGHT);
    win = new BrowserWindow({
      width: WINDOW_WIDTH,
      height: WINDOW_HEIGHT,
      show: false,
      webPreferences: { offscreen: true, backgroundThrottling: false }
    });
    win.webContents.setFrameRate(30);

    let lastPaint = null;
    win.webContents.on('paint', (_event, _dirty, image) => { lastPaint = image; });

    /** Fuerza un frame y devuelve una función para leer píxeles en sRGB (bitmap BGRA). */
    snapshot = async () => {
      lastPaint = null;
      win.webContents.invalidate();
      for (let i = 0; i < 40 && !lastPaint; i++) await sleep(50);
      if (!lastPaint) throw new Error('la ventana no pintó ningún frame');
      const { width, height } = lastPaint.getSize();
      return reader(lastPaint.toBitmap(), width, height);
    };
  }

  const js = (code) => win.webContents.executeJavaScript(code, true);

  const activeState = () => js(`(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { tag: 'BODY' };
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName,
      text: (el.textContent || '').trim().slice(0, 24),
      focusVisible: el.matches(':focus-visible'),
      outline: cs.outlineColor + ' / ' + cs.outlineWidth + ' / offset ' + cs.outlineOffset,
      outlineColor: cs.outlineColor,
      outlineWidthPx: Number.parseFloat(cs.outlineWidth) || 0,
      outlineOffsetPx: Number.parseFloat(cs.outlineOffset) || 0,
      boxShadow: cs.boxShadow.slice(0, 70),
      consoleSurface: !!el.closest('.console-surface'),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
    };
  })()`);

  const focusTarget = async (target) => {
    const prep = await js(`(() => {
      const el = ${target.expr};
      if (!el) return { error: 'elemento no encontrado' };
      ${target.byTab
        ? `const focusables = [...document.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')]
             .filter((e) => e.getClientRects().length && !e.disabled);
           const index = focusables.indexOf(el);
           if (index <= 0) return { error: 'sin elemento anterior para llegar con Tab' };
           focusables[index - 1].focus();`
        : 'el.focus();'}
      window.__focusTargetEl = el;
      return { tag: el.tagName };
    })()`);
    if (prep.error) return { error: prep.error };
    if (target.byTab) {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
      await sleep(350);
    } else {
      await sleep(250);
    }
    const state = await activeState();
    if (!state.rect) return { error: 'no hay elemento activo' };

    // Un modal que se está animando mueve el control entre frames: se espera a
    // que el rectángulo del elemento enfocado quede quieto antes de capturar, o
    // la muestra cae en un borde que todavía no existe. Se mide siempre el
    // mismo elemento (`__focusTargetEl`), no el activo del momento, para no
    // medir otro control si el modal mueve el foco.
    const settled = await js(`(async () => {
      const el = window.__focusTargetEl;
      if (!el || !document.contains(el)) return { error: 'el elemento enfocado salió del DOM' };
      const rect = () => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      };
      const same = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
      let prev = rect();
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 150));
        const next = rect();
        if (same(prev, next)) return { stable: true, active: document.activeElement === el };
        prev = next;
      }
      return { stable: false, active: document.activeElement === el };
    })()`);
    if (settled.error) return { error: settled.error };
    if (!settled.active) {
      await js('window.__focusTargetEl && window.__focusTargetEl.focus()');
      await sleep(200);
    }
    const final = await activeState();
    return final.rect ? { state: final } : { error: 'no hay elemento activo' };
  };

  /**
   * Lee los cuatro bordes del control. `d` es la distancia al borde exterior, en
   * píxeles de la captura: de -6 (afuera) a +6 (adentro del elemento), más si
   * hay zoom. Si un contenedor recorta el anillo, el borde recortado muestra el
   * fondo del contenedor en lugar del anillo.
   */
  const measureEdge = async (rect, ring) => {
    const cap = await snapshot();
    // Todo se mide en píxeles de la captura. Con zoom o escala de pantalla, un
    // píxel CSS no es un píxel de imagen y la muestra saltearía el anillo.
    const scaleX = cap.scaleX || 1;
    const scaleY = cap.scaleY || 1;
    const ringWidth = Math.max(1, Math.round(ring.width * Math.max(scaleX, scaleY)));
    const x0 = Math.round(rect.x * scaleX);
    const y0 = Math.round(rect.y * scaleY);
    const width = Math.round(rect.w * scaleX);
    const height = Math.round(rect.h * scaleY);
    const centerX = x0 + Math.floor(width / 2);
    const centerY = y0 + Math.floor(height / 2);
    const rightX = x0 + width - 1;
    const bottomY = y0 + height - 1;
    const reach = Math.max(6, Math.round(6 * Math.max(scaleX, scaleY)));
    // Un lado tiene anillo si aparece una banda con el color y el ancho que el
    // navegador declara para el outline, y en el lado correcto del borde: por
    // fuera con offset positivo, por dentro con offset negativo. Sin eso, el
    // relleno del mismo color que el anillo daría un falso positivo.
    const hasRing = (bands) =>
      ring.width > 0 && bands.some((b) => {
        if (css(b.color) !== ring.color) return false;
        if (b.pixels < Math.max(1, ringWidth - 1)) return false;
        // Un píxel de tolerancia: con zoom o escala de pantalla el borde cae
        // entre dos píxeles de la captura.
        return ring.offset > 0 ? b.to <= 0 : b.from >= -1;
      });
    const scan = (at) => {
      const pixels = [];
      for (let d = -reach; d <= reach; d += 1) pixels.push({ d, c: at(d) });
      const bands = toBands(pixels);
      const indicator = pickIndicator(bands);
      return { bands, indicator, hairline: findHairline(bands, indicator), ring: hasRing(bands) };
    };
    const format = (bands) => bands.map((b) => `${b.from >= 0 ? '+' : ''}${b.from}: ${css(b.color)} x${b.pixels}`);
    const topEdge = scan((d) => cap.atDevice(centerX, y0 + d));
    const leftEdge = scan((d) => cap.atDevice(x0 + d, centerY));
    // En el borde derecho e inferior la distancia se mide hacia adentro, para
    // que `d` negativo sea siempre afuera y `d` positivo siempre adentro.
    const rightEdge = scan((d) => cap.atDevice(rightX - d, centerY));
    const bottomEdge = scan((d) => cap.atDevice(centerX, bottomY - d));
    return {
      exterior: css(topEdge.bands[0].color),
      interior: css(topEdge.bands[topEdge.bands.length - 1].color),
      bands: format(topEdge.bands),
      leftBands: format(leftEdge.bands),
      rightBands: format(rightEdge.bands),
      bottomBands: format(bottomEdge.bands),
      top: topEdge.indicator,
      left: leftEdge.indicator,
      right: rightEdge.indicator,
      bottom: bottomEdge.indicator,
      ringAt: { top: topEdge.ring, left: leftEdge.ring, right: rightEdge.ring, bottom: bottomEdge.ring },
      hairlineTop: topEdge.hairline,
      hairlineLeft: leftEdge.hairline,
      hairlineRight: rightEdge.hairline,
      hairlineBottom: bottomEdge.hairline
    };
  };

  const out = { generatedAt: new Date().toISOString(), minRatio: MIN_RATIO, themes: {} };

  for (const theme of THEMES) {
    if (!APP_MODE) await win.loadURL(BASE);
    await js(`localStorage.setItem('nexus_theme', ${JSON.stringify(theme)})`);
    await win.webContents.reload();
    await sleep(APP_MODE ? 3000 : 1800);
    for (let i = 0; i < 120; i++) {
      if (await js("!!document.querySelector('aside button')")) break;
      await sleep(500);
    }
    win.focus();
    try {
      win.webContents.debugger.attach('1.3');
    } catch (err) {
      // Ya estaba enganchado: las vueltas siguientes del bucle lo reutilizan.
    }
    await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });

    const results = [];
    let currentTab = null;

    for (const target of TARGETS) {
      if (target.openTab && currentTab !== target.openTab) {
        const clicked = await js(`(() => {
          const b = [...document.querySelectorAll('aside button')].find((x) => (x.innerText || '').replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(target.openTab)}));
          if (!b) return false;
          b.click();
          return true;
        })()`);
        if (!clicked) {
          results.push({ id: target.id, label: target.label, error: 'no se encontró la pestaña' });
          continue;
        }
        currentTab = target.openTab;
        await sleep(target.waitAfterTab || 2500);
      }
      if (target.openModal) {
        // Cierra el modal si quedó abierto, lo abre y espera a que la consola
        // exista: un clic a ciegas podía cerrar el modal de la vuelta anterior.
        const opened = await js(`(async () => {
          const hasConsole = () => !!document.querySelector('.console-surface');
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          if (hasConsole()) {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            for (let i = 0; i < 20 && hasConsole(); i++) await wait(100);
          }
          const b = [...document.querySelectorAll('header button')].find((x) => /Terminal|CLI/i.test(x.getAttribute('title') || ''));
          if (!b) return { error: 'no hay botón CLI en el header' };
          b.click();
          for (let i = 0; i < 40; i++) {
            if (hasConsole()) { await wait(300); return { ok: true }; }
            await wait(100);
          }
          return { error: 'el modal CLI no abrió la consola' };
        })()`);
        if (opened.error) {
          results.push({ id: target.id, label: target.label, error: opened.error });
          continue;
        }
      }

      // El modal puede devolver el foco a su campo después de abrirse; en el
      // botón de la consola se reintenta hasta que el activo sea el correcto.
      let focused = await focusTarget(target);
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const wrong = focused.error || (target.id === 'console-surface' && !focused.state.consoleSurface);
        if (!wrong) break;
        await sleep(300);
        focused = await focusTarget(target);
      }
      if (focused.error) {
        results.push({ id: target.id, label: target.label, error: focused.error });
        continue;
      }

      // Prueba opcional de recorte. Para un anillo por fuera (offset >= 0), el
      // control se mete en un contenedor con `overflow: hidden` un poco más
      // chico que el botón más su anillo: se corre 4px, el contenedor deja ver
      // el anillo arriba y a la izquierda, y lo recorta a la derecha y abajo.
      // Para un anillo por dentro (offset < 0), un contenedor no lo alcanza: el
      // recorte se hace con `clip-path` sobre el propio control.
      if (CLIP_TEST && target.id === CLIP_TEST) {
        const insetRing = focused.state.outlineOffsetPx < 0;
        const wrapped = await js(`(() => {
          const el = document.activeElement;
          if (!el || !el.parentNode) return { error: 'sin elemento activo para recortar' };
          const r = el.getBoundingClientRect();
          if (${JSON.stringify(insetRing)}) {
            el.setAttribute('data-clip-test', '1');
            el.style.clipPath = 'inset(0 ' + ${JSON.stringify(CLIP_SIDES.includes('right') ? 8 : 0)} + 'px 0 0)';
            el.focus();
            return { ok: true, method: 'clip-path' };
          }
          const wrap = document.createElement('div');
          wrap.setAttribute('data-clip-test', '1');
          // 4px de aire arriba y a la izquierda; 4px más en un eje si ese lado
          // NO se recorta, para que el anillo entre completo.
          const extraX = ${JSON.stringify(CLIP_SIDES.includes('right'))} ? 4 : 8;
          const extraY = ${JSON.stringify(CLIP_SIDES.includes('bottom'))} ? 4 : 8;
          wrap.style.cssText = 'position:relative;overflow:hidden;display:inline-block;vertical-align:top;width:' +
            (Math.round(r.width) + extraX) + 'px;height:' + (Math.round(r.height) + extraY) + 'px;';
          el.parentNode.insertBefore(wrap, el);
          wrap.appendChild(el);
          el.style.position = 'relative';
          el.style.left = '4px';
          el.style.top = '4px';
          el.focus();
          return { ok: true, method: 'overflow' };
        })()`);
        if (wrapped.error) {
          results.push({ id: target.id, label: target.label, error: wrapped.error });
          continue;
        }
        await sleep(300);
        const wrapState = await js(`(() => {
          const wrap = document.querySelector('[data-clip-test]');
          const el = document.activeElement;
          if (!wrap) return { error: 'el contenedor de prueba desapareció del DOM' };
          if (!el || !wrap.contains(el)) return { error: 'el foco quedó fuera del contenedor de prueba' };
          const w = wrap.getBoundingClientRect();
          const e = el.getBoundingClientRect();
          return {
            wrap: { x: Math.round(w.x), y: Math.round(w.y), w: Math.round(w.width), h: Math.round(w.height) },
            el: { x: Math.round(e.x), y: Math.round(e.y), w: Math.round(e.width), h: Math.round(e.height) }
          };
        })()`);
        if (wrapState.error) {
          results.push({ id: target.id, label: target.label, error: wrapState.error });
          continue;
        }
        console.log('FOCUS_CLIP_BOX ' + JSON.stringify(wrapState));
        const clippedState = await activeState();
        if (clippedState.rect) focused = { state: clippedState };
        if (wrapped.method === 'clip-path') {
          console.log('FOCUS_CLIP_TEST ' + target.id + ': anillo interior recortado con clip-path' +
            '; lados que no caben: ' + CLIP_SIDES.join(','));
        } else {
          console.log('FOCUS_CLIP_TEST ' + target.id + ': control corrido 4px dentro de un contenedor con overflow:hidden de ' +
            (focused.state.rect.w + (CLIP_SIDES.includes('right') ? 4 : 8)) + 'x' +
            (focused.state.rect.h + (CLIP_SIDES.includes('bottom') ? 4 : 8)) +
            '; lados que no caben: ' + CLIP_SIDES.join(','));
        }
      }

      if (target.id === 'console-surface' && !focused.state.consoleSurface) {
        results.push({ id: target.id, label: target.label, error: 'el elemento activo quedó fuera de la consola' });
        continue;
      }

      const edge = await measureEdge(focused.state.rect, {
        color: focused.state.outlineColor,
        width: focused.state.outlineWidthPx,
        offset: focused.state.outlineOffsetPx
      });
      const { top, left, right, bottom } = edge;
      const edges = [top, left, right, bottom];
      const clipped = SIDES.filter((side) => !edge.ringAt[side]);
      const passes = edges.every((band) => band && band.passes) && clipped.length === 0 && focused.state.focusVisible;
      results.push({
        id: target.id,
        label: target.label,
        outline: focused.state.outline,
        boxShadow: focused.state.boxShadow,
        focusVisible: focused.state.focusVisible,
        consoleSurface: focused.state.consoleSurface,
        pixels: edge.bands,
        pixelsLeft: edge.leftBands,
        pixelsRight: edge.rightBands,
        pixelsBottom: edge.bottomBands,
        exterior: edge.exterior,
        interior: edge.interior,
        indicatorTop: top,
        indicatorLeft: left,
        indicatorRight: right,
        indicatorBottom: bottom,
        hairlineTop: edge.hairlineTop,
        hairlineLeft: edge.hairlineLeft,
        hairlineRight: edge.hairlineRight,
        hairlineBottom: edge.hairlineBottom,
        // Lados sin banda de borde: ahí el contenedor recortó el anillo.
        clipped,
        clipTest: CLIP_TEST === target.id,
        passes
      });

      // El modal CLI se cierra antes de medir el siguiente punto.
      if (target.openModal) {
        await js(`(async () => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          for (let i = 0; i < 20 && document.querySelector('.console-surface'); i++) await new Promise((r) => setTimeout(r, 100));
        })()`);
      }
    }

    out.themes[theme] = { results, failures: results.filter((r) => !r.passes).length };
    const file = path.join(__dirname, '..', 'verification', theme === 'light' ? 'focus-audit-light.json' : 'focus-audit.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ theme, ...out.themes[theme] }, null, 2));
    out.themes[theme].file = file;
  }

  for (const [theme, data] of Object.entries(out.themes)) {
    for (const result of data.results) {
      if (result.error) {
        console.log(`FOCUS ${theme} | ${result.label}: ${result.error}`);
        continue;
      }
      const top = result.indicatorTop;
      const detail = top
        ? `${top.color} x${top.width}px, ${top.contrastBefore}:1 antes, ${top.contrastAfter}:1 después`
        : 'sin banda de borde';
      const hair = result.hairlineTop;
      const hairDetail = hair && hair.visible
        ? `hairline ${hair.color} x${hair.width}px, ${hair.contrastBefore}:1 / ${hair.contrastAfter}:1${hair.sameAsIndicator ? ' (misma banda que el indicador)' : ''}`
        : 'hairline no visible';
      const edgeDetail = SIDES
        .map((side) => {
          const band = result['indicator' + capSide(side)];
          return band ? `${side[0]} ${band.min}:1` : `${side[0]} sin banda`;
        })
        .join(', ');
      const clippedDetail = result.clipped.length ? ` | recortado: ${result.clipped.join(',')}` : '';
      console.log(`FOCUS ${theme} | ${result.label}: ${result.passes ? 'PASA' : 'FALLA'} | ${result.outline} | ${detail} | bordes ${edgeDetail}${clippedDetail} | ${hairDetail} | ${result.pixels.join(' ')}`);
    }
  }
  console.log('FOCUS_RESULT ' + JSON.stringify({
    themes: Object.fromEntries(Object.entries(out.themes).map(([theme, data]) => [theme, {
      file: data.file,
      failures: data.failures,
      results: data.results.map((r) => ({
        id: r.id,
        passes: r.passes,
        error: r.error,
        min: SIDES.reduce((min, side) => {
          const band = r['indicator' + capSide(side)];
          if (!band) return min;
          return min === null || band.min < min ? band.min : min;
        }, null),
        clipped: r.clipped,
        hairline: r.hairlineTop ? { visible: r.hairlineTop.visible, sameAsIndicator: r.hairlineTop.sameAsIndicator, color: r.hairlineTop.color } : null
      }))
    }]))
  }));

  // Código de salida para usarlo como chequeo: 1 si algún punto falla, 0 si pasa.
  const failures = Object.values(out.themes).reduce((total, data) => total + data.failures, 0);
  let code = failures > 0 ? 1 : 0;
  let clipDetected = null;

  // En modo prueba el código se invierte: 0 cuando el recorte aparece con los
  // lados esperados, 1 cuando no aparece. Así un fallo de la prueba no pasa
  // por éxito.
  if (CLIP_TEST) {
    const expected = [...CLIP_SIDES].sort().join(',');
    const checks = Object.entries(out.themes).map(([theme, data]) => {
      const result = data.results.find((r) => r.id === CLIP_TEST);
      if (!result) return { theme, ok: false, error: 'el punto de prueba no se midió' };
      if (result.error) return { theme, ok: false, error: result.error };
      const got = [...(result.clipped || [])].sort().join(',');
      const ok = got === expected && result.passes === false;
      return { theme, expected, clipped: got, failed: result.passes === false, ok };
    });
    const ok = checks.length > 0 && checks.every((c) => c.ok);
    clipDetected = ok;
    code = ok ? 0 : 1;
    console.log('FOCUS_CLIP_RESULT ' + JSON.stringify({ expected: CLIP_SIDES, ok, checks, code }));
  }

  // En modo prueba `failures` cuenta el punto que debe fallar, y `code` es el
  // resultado de la prueba: 0 si el recorte apareció con los lados esperados.
  console.log('FOCUS_EXIT ' + JSON.stringify({
    failures,
    code,
    ...(CLIP_TEST ? { mode: 'clip', detected: clipDetected, expected: CLIP_SIDES } : {})
  }));
  await sleep(150);
  app.exit(code);
}).catch((err) => {
  console.log('FOCUS_ERROR ' + String((err && err.message) || err));
  app.exit(1);
});

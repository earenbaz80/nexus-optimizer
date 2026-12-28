/**
 * Runner del auditor de contraste: recorre las 14 pestañas del menú, la vista
 * de escaneo que abre la acción "9. ESCANEAR" y los 6 modales del header,
 * ejecutando scripts/audit-contrast.js en la app real. Son 15 vistas.
 *
 *   npm run audit:contrast        (requiere el server de dev corriendo en :3000)
 *
 * Cada vista se audita en varias pasadas, para no dejar zonas afuera:
 *  - imágenes de fondo (`background-image: url()`) resueltas antes de medir;
 *  - desplegables cerrados abiertos y vueltos a cerrar;
 *  - contenedores con scroll al 50 % y al 100 %;
 *  - los modales, además, con su propio subárbol.
 * Los resultados de todas las pasadas se juntan sin duplicados.
 *
 * Usa una ventana Electron offscreen: compone y calcula estilos de verdad, sin
 * abrir nada en pantalla, y escribe verification/contrast-audit.json.
 */
const { app, BrowserWindow, session } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE = process.env.AUDIT_URL || 'http://127.0.0.1:3000/';
const THEME = process.env.AUDIT_THEME === 'light' ? 'light' : 'dark';
const OUT = path.join(__dirname, '..', 'verification', THEME === 'light' ? 'contrast-audit-light.json' : 'contrast-audit.json');

function getSessionCookie() {
  return new Promise((resolve, reject) => {
    const req = http.get(BASE, { headers: { Accept: 'text/html', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Site': 'none' } }, (res) => {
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

const TABS = [
  ['dashboard', '1. Diagnóstico'], ['drivers', '2. Drivers & Soft'], ['registry', '3. Registro SYS'],
  ['monitor', '4. Telemetría'], ['startup', '5. Arranque OS'], ['uninstaller', '6. Desinstalador'],
  ['toolkit', '7. Herramientas'], ['settings', '8. Ajustes SYS'], ['tweaks', '11. Tweaks WIN'],
  ['wintools', '12. Win Tools'], ['appinstaller', '13. App Installer'], ['presets', '14. Presets'],
  ['services', '15. Services'], ['winupdate', '16. Win Update'], ['advanced', '17. Herramientas avanzadas']
];

const MODALS = [
  ['CLI', /CLI|Terminal/i], ['Benchmark', /Benchmark|Rendimiento/i], ['Red', /Ping|Jitter|Red|Network|Velocidad/i],
  ['Privacidad', /Privacidad|Privacy/i], ['Batería', /Bater|Power/i], ['Configuración', /Configuración|Settings/i],
  ['Ayuda', /Ayuda|Help/i]
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const cookie = await getSessionCookie();
  await session.defaultSession.cookies.set({ url: BASE, name: 'nexus_session', value: cookie, httpOnly: true });

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    show: false,
    webPreferences: { offscreen: true, backgroundThrottling: false }
  });
  win.webContents.setFrameRate(30);
  await win.loadURL(BASE);

  const js = async (code) => win.webContents.executeJavaScript(code, true);

  // El tema claro cambia los fondos por gradientes (body, superficies), así que
  // se audita dos veces: con el tema por defecto y con `AUDIT_THEME=light`.
  await js(`localStorage.setItem('nexus_theme', ${JSON.stringify(THEME)}); localStorage.setItem('nexus_lang', 'es')`);
  await win.webContents.reload();
  await sleep(1500);
  const inject = () => js(fs.readFileSync(path.join(__dirname, 'audit-contrast.js'), 'utf8') + ';true');

  // Espera a que el árbol de la app esté montado.
  for (let i = 0; i < 120; i++) {
    const ok = await js("!!document.querySelector('aside button')");
    if (ok) break;
    await sleep(500);
  }
  await inject();

  const settle = async (maxMs = 20000) => {
    let last = '';
    let stableFor = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const now = await js("(document.querySelector('main')?.innerText || '').length");
      if (now === last && now > 200) {
        stableFor += 200;
        if (stableFor >= 1000) return;
      } else {
        stableFor = 0;
        last = now;
      }
      await sleep(200);
    }
  };

  const resolveImages = (rootExpr) => js(`window.auditContrast.resolveImages(${rootExpr})`);
  const auditOnce = (rootExpr) => js(`window.auditContrast({ root: ${rootExpr} })`);

  /** Abre <details> cerrados y desplegables con aria-expanded="false". */
  const openDisclosures = (rootExpr) => js(`(() => {
    const root = ${rootExpr};
    if (!root) return { details: 0, expandable: 0 };
    let details = 0;
    for (const d of [...root.querySelectorAll('details:not([open])')].slice(0, 40)) {
      d.open = true;
      d.dataset.auditOpened = '1';
      details += 1;
    }
    const buttons = [...root.querySelectorAll('[aria-expanded="false"]')].filter((b) => b.getClientRects().length).slice(0, 8);
    let expandable = 0;
    for (const b of buttons) {
      b.dataset.auditExpanded = '1';
      b.click();
      expandable += 1;
    }
    return { details, expandable };
  })()`);

  const closeDisclosures = (rootExpr) => js(`(() => {
    const root = ${rootExpr};
    if (!root) return 0;
    let closed = 0;
    for (const d of root.querySelectorAll('details[data-audit-opened="1"]')) {
      d.open = false;
      delete d.dataset.auditOpened;
      closed += 1;
    }
    for (const b of root.querySelectorAll('[data-audit-expanded="1"]')) {
      if (b.getAttribute('aria-expanded') === 'true') b.click();
      delete b.dataset.auditExpanded;
    }
    return closed;
  })()`);

  /** Lleva cada contenedor con scroll a la fracción pedida de su recorrido. */
  const scrollTo = (rootExpr, fraction) => js(`(() => {
    const root = ${rootExpr};
    if (!root) return 0;
    const containers = [root, ...root.querySelectorAll('div, section, aside, ul, ol, table')]
      .filter((el) => el.scrollHeight > el.clientHeight + 24);
    for (const el of containers.slice(0, 12)) el.scrollTop = (el.scrollHeight - el.clientHeight) * ${fraction};
    return containers.length;
  })()`);

  /** Junta las pasadas de una vista sin repetir el mismo texto con el mismo par de colores. */
  const newBucket = () => ({ checked: 0, unresolved: 0, passes: [], issues: new Map() });

  const mergePass = (bucket, res, pass) => {
    bucket.checked += res.checked;
    bucket.unresolved += res.unresolvedCount || 0;
    bucket.passes.push({ pass, checked: res.checked, failures: res.failures });
    for (const issue of res.issues) {
      const key = `${issue.selector}|${issue.text}|${issue.fg}|${issue.bg}`;
      const previous = bucket.issues.get(key);
      if (!previous || issue.ratio < previous.ratio) bucket.issues.set(key, { ...issue, pass });
    }
  };

  const finalize = (bucket, extra) => {
    const merged = [...bucket.issues.values()].sort((a, b) => a.ratio - b.ratio);
    return {
      ...extra,
      checked: bucket.checked,
      failures: merged.length,
      worst: merged.length ? merged[0].ratio : null,
      unresolved: bucket.unresolved,
      passes: bucket.passes,
      issues: merged.slice(0, 12)
    };
  };

  /** Una vista completa: imágenes, desplegables y scroll, todo en una sola pasada mezclada. */
  const auditView = async (rootExpr) => {
    const bucket = newBucket();
    const images = await resolveImages(rootExpr);
    mergePass(bucket, await auditOnce(rootExpr), 'inicial');

    const disclosures = await openDisclosures(rootExpr);
    if (disclosures.details || disclosures.expandable) {
      await sleep(400);
      mergePass(bucket, await auditOnce(rootExpr), 'desplegables abiertos');
      await closeDisclosures(rootExpr);
      await sleep(200);
    }

    let scrollContainers = 0;
    for (const [label, fraction] of [['scroll 50%', 0.5], ['scroll 100%', 1]]) {
      scrollContainers = await scrollTo(rootExpr, fraction);
      if (!scrollContainers) break;
      await sleep(250);
      mergePass(bucket, await auditOnce(rootExpr), label);
    }
    if (scrollContainers) await scrollTo(rootExpr, 0);

    const imageBackgrounds = await js(`window.auditContrast.imageBackgrounds(${rootExpr})`);
    return finalize(bucket, { disclosures, images, scrollContainers, imageBackgrounds });
  };

  const report = {
    generatedAt: new Date().toISOString(),
    theme: THEME,
    passes: ['inicial', 'desplegables abiertos', 'scroll 50%', 'scroll 100%'],
    tabs: [],
    scanView: null,
    modals: [],
    equilibrado: null
  };

  for (const [id, label] of TABS) {
    const clicked = await js(`(() => {
      const b = [...document.querySelectorAll('aside button')].find((x) => (x.innerText || '').replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(label)}));
      if (!b) return false;
      b.click();
      return true;
    })()`);
    if (!clicked) {
      report.tabs.push({ id, label, error: 'no se encontró el botón de la pestaña' });
      continue;
    }
    await settle();
    const view = await auditView('document.querySelector("main")');
    report.tabs.push({ id, label, ...view });

    // Tarjeta Equilibrado Inteligente: se audita su propia raíz y se reporta el
    // peor contraste del título y la descripción, resolviendo el gradiente.
    const cardInfo = await js(`(() => {
      const el = [...document.querySelectorAll('main h4, main span, main p')]
        .find((n) => /Equilibrado Inteligente/.test(n.textContent || ''));
      if (!el) return null;
      const card = el.closest('[class*="commander-panel"]') || el.parentElement.parentElement;
      const res = window.auditContrast({ root: card, includeAll: true });
      const cs = getComputedStyle(card);
      return {
        cardClass: (card.className || '').toString().slice(0, 90),
        backgroundImage: cs.backgroundImage.slice(0, 90),
        backgroundColor: cs.backgroundColor,
        checked: res.checked,
        failures: res.failures,
        textos: res.details,
        issues: res.issues
      };
    })()`);
    if (cardInfo) report.equilibrado = { tab: id, ...cardInfo };
  }

  // Vista 15: "9. ESCANEAR" no es una pestaña, pero cambia el dashboard a la
  // pantalla de escaneo (scanState !== 'idle'), que ninguna pestaña muestra.
  const scanClicked = await js(`(() => {
    const b = [...document.querySelectorAll('aside button')].find((x) => (x.innerText || '').replace(/\\s+/g, ' ').trim().startsWith('9.'));
    if (!b) return false;
    b.click();
    return true;
  })()`);
  if (scanClicked) {
    // El escaneo hace sondas reales y pasa por varios estados; se audita la
    // pantalla que muestra mientras corre.
    await sleep(1500);
    const viewState = await js(`(() => {
      const main = document.querySelector('main');
      const heading = main ? [...main.querySelectorAll('h2, h3')].map((n) => (n.textContent || '').trim()).filter(Boolean)[0] || null : null;
      return { heading, text: (main?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 90) };
    })()`);
    const view = await auditView('document.querySelector("main")');
    report.scanView = { id: 'scan', label: '9. Escanear', ...viewState, ...view };
  } else {
    report.scanView = { id: 'scan', label: '9. Escanear', error: 'no se encontró la acción en el menú' };
  }

  for (const [name, re] of MODALS) {
    let opened;
    if (name === 'Ayuda') {
      const settingsOpened = await js(`(() => {
        const header = document.querySelector('header');
        const btn = [...header.querySelectorAll('button')].find((b) => /Configuración|Settings/i.test(b.getAttribute('title') || ''));
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
      await sleep(700);
      opened = settingsOpened && await js(`(() => {
        const modal = document.querySelector('[class*="fixed inset-0"]');
        if (!modal) return false;
        const btn = [...modal.querySelectorAll('button')].find((b) => /Guía de uso|User guide|Guide/i.test((b.innerText || '').trim()));
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
    } else {
      opened = await js(`(() => {
        const header = document.querySelector('header');
        const btn = [...header.querySelectorAll('button')].find((b) => ${re}.test(b.getAttribute('title') || ''));
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
    }
    if (!opened) {
      report.modals.push({ name, error: 'no se encontró el disparador en el header' });
      continue;
    }
    await sleep(1200);
    const rootExpr = `document.querySelector('[class*="fixed inset-0"]') || document.body`;
    const hasModal = await js(`!!document.querySelector('[class*="fixed inset-0"]')`);
    if (!hasModal) {
      report.modals.push({ name, opened: false, checked: 0, failures: 0, missing: true });
    } else {
      const view = await auditView(rootExpr);
      report.modals.push({ name, opened: true, ...view });
    }

    // Escape lo maneja useModalA11y; si sigue abierto se clickea el cierre.
    await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(500);
  }

  // Prueba de que el camino de gradientes se ejecutó: se busca un texto cuyo
  // fondo provenga de un background-image con gradiente y se muestran los
  // fondos candidatos que resolvió el auditor.
  report.gradientProbe = await js(`(() => {
    const bod = getComputedStyle(document.body);
    const stops = window.auditContrast.gradientStops(bod.backgroundImage);
    const ejemplos = [];
    for (const n of document.querySelectorAll('span, p, h1, h2, h3, h4, td, th, label')) {
      if (ejemplos.length >= 3) break;
      if (!(n.textContent || '').trim() || !n.getClientRects().length) continue;
      const res = window.auditContrast.backgroundsFor(n);
      if (res.hasGradient) ejemplos.push({ texto: n.textContent.trim().replace(/\\s+/g, ' ').slice(0, 40), fondos: res.backgrounds, gradiente: true });
    }
    return { bodyStops: stops, ejemplosSobreGradiente: ejemplos };
  })()`);

  // Prueba del resolvedor de imágenes: un texto temporal sobre una imagen real
  // del propio sitio. Se audita, se informa y se quita; no queda en la página.
  report.imageProbe = await js(`(async () => {
    const host = document.createElement('div');
    host.id = '__contrast_image_probe';
    host.style.cssText = 'position:fixed;left:-2000px;top:0;width:140px;height:48px;background-image:url("/pwa-192x192.png");background-size:cover;';
    const label = document.createElement('span');
    label.textContent = 'probe';
    label.style.cssText = 'color:#ffffff;font-size:12px;';
    host.appendChild(label);
    document.body.appendChild(host);
    const loaded = await window.auditContrast.resolveImages(host);
    const res = window.auditContrast({ root: host, includeAll: true });
    const diag = window.auditContrast.backgroundsFor(label);
    host.remove();
    return {
      loaded,
      backgrounds: diag.backgrounds,
      unresolved: res.unresolvedCount,
      checked: res.checked,
      details: res.details
    };
  })()`, true);

  // Totales: cada vista aporta sus fallas ya mezcladas, y las no resolubles.
  const totals = {
    views: report.tabs.length + (report.scanView && !report.scanView.error ? 1 : 0) + report.modals.length,
    checked: 0,
    failures: 0,
    unresolved: 0,
    images: 0
  };
  for (const view of [...report.tabs, report.scanView, ...report.modals]) {
    if (!view || view.error) continue;
    totals.checked += view.checked || 0;
    totals.failures += view.failures || 0;
    totals.unresolved += view.unresolved || 0;
    totals.images += (view.images && view.images.found) || 0;
  }
  report.totals = totals;

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log('AUDIT_RESULT ' + JSON.stringify({
    file: OUT,
    theme: THEME,
    totals,
    tabs: report.tabs.map((t) => ({ id: t.id, checked: t.checked, failures: t.failures, worst: t.worst, unresolved: t.unresolved, error: t.error, passes: t.passes })),
    scanView: report.scanView && { id: report.scanView.id, failures: report.scanView.failures, worst: report.scanView.worst, checked: report.scanView.checked, unresolved: report.scanView.unresolved, error: report.scanView.error, heading: report.scanView.heading },
    modals: report.modals.map((m) => ({ name: m.name, opened: m.opened, checked: m.checked, failures: m.failures, worst: m.worst, unresolved: m.unresolved, error: m.error })),
    equilibrado: report.equilibrado,
    gradientProbe: report.gradientProbe,
    imageProbe: report.imageProbe
  }));
  app.quit();
}).catch((err) => {
  console.log('AUDIT_ERROR ' + String(err && err.message ? err.message : err));
  app.quit();
});

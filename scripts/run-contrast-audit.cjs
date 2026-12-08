/**
 * Runner del auditor de contraste: recorre las 14 pestañas del menú, la vista
 * de escaneo que abre la acción "9. ESCANEAR" y los 6 modales del header,
 * ejecutando scripts/audit-contrast.js en la app real. Son 15 vistas.
 *
 *   npm run audit:contrast        (requiere el server de dev corriendo en :3000)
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

const TABS = [
  ['dashboard', '1. Diagnóstico'], ['drivers', '2. Drivers & Soft'], ['registry', '3. Registro SYS'],
  ['monitor', '4. Telemetría'], ['startup', '5. Arranque OS'], ['uninstaller', '6. Desinstalador'],
  ['toolkit', '7. Herramientas'], ['settings', '8. Ajustes SYS'], ['tweaks', '11. Tweaks WIN'],
  ['wintools', '12. Win Tools'], ['appinstaller', '13. App Installer'], ['presets', '14. Presets'],
  ['services', '15. Services'], ['winupdate', '16. Win Update']
];

const MODALS = [
  ['CLI', /CLI|Terminal/i], ['Benchmark', /Benchmark|Rendimiento/i], ['Red', /Red|Network|Velocidad/i],
  ['Privacidad', /Privacidad|Privacy/i], ['Batería', /Bater|Power/i], ['Ayuda', /Ayuda|Help/i]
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
  await js(`localStorage.setItem('nexus_theme', ${JSON.stringify(THEME)})`);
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

  const audit = (rootExpr) =>
    js(`window.auditContrast({ root: ${rootExpr} })`);

  const report = { generatedAt: new Date().toISOString(), theme: THEME, tabs: [], scanView: null, modals: [], equilibrado: null };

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
    const res = await audit('document.querySelector("main")');
    const worst = res.issues.length ? Math.min(...res.issues.map((i) => i.ratio)) : null;
    report.tabs.push({ id, label, checked: res.checked, failures: res.failures, worst, unresolved: res.unresolvedCount, issues: res.issues.slice(0, 12) });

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
    const res = await audit('document.querySelector("main")');
    const worst = res.issues.length ? Math.min(...res.issues.map((i) => i.ratio)) : null;
    report.scanView = {
      id: 'scan',
      label: '9. Escanear',
      ...viewState,
      checked: res.checked,
      failures: res.failures,
      worst,
      unresolved: res.unresolvedCount,
      issues: res.issues.slice(0, 12)
    };
  } else {
    report.scanView = { id: 'scan', label: '9. Escanear', error: 'no se encontró la acción en el menú' };
  }

  for (const [name, re] of MODALS) {
    const opened = await js(`(() => {
      const header = document.querySelector('header');
      const btn = [...header.querySelectorAll('button')].find((b) => ${re}.test(b.getAttribute('title') || ''));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    if (!opened) {
      report.modals.push({ name, error: 'no se encontró el disparador en el header' });
      continue;
    }
    await sleep(1200);
    const rootExpr = `document.querySelector('[class*="fixed inset-0"]') || document.body`;
    const hasModal = await js(`!!document.querySelector('[class*="fixed inset-0"]')`);
    const res = hasModal ? await audit(rootExpr) : { checked: 0, failures: 0, issues: [], unresolvedCount: 0, missing: true };
    const worst = res.issues.length ? Math.min(...res.issues.map((i) => i.ratio)) : null;
    report.modals.push({ name, opened: hasModal, checked: res.checked, failures: res.failures, worst, unresolved: res.unresolvedCount, issues: res.issues.slice(0, 12) });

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
    // Cualquier texto cuyo fondo efectivo provenga de un gradiente (sin una capa
    // opaca en el medio): esos son los que antes quedaban sin resolver.
    const ejemplos = [];
    for (const n of document.querySelectorAll('span, p, h1, h2, h3, h4, td, th, label')) {
      if (ejemplos.length >= 3) break;
      if (!(n.textContent || '').trim() || !n.getClientRects().length) continue;
      const res = window.auditContrast.backgroundsFor(n);
      if (res.hasGradient) ejemplos.push({ texto: n.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), fondos: res.backgrounds, gradiente: true });
    }
    return { bodyStops: stops, ejemplosSobreGradiente: ejemplos };
  })()`);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log('AUDIT_RESULT ' + JSON.stringify({
    file: OUT,
    tabs: report.tabs.map((t) => ({ id: t.id, checked: t.checked, failures: t.failures, worst: t.worst, error: t.error })),
    scanView: report.scanView && { id: report.scanView.id, failures: report.scanView.failures, worst: report.scanView.worst, checked: report.scanView.checked, error: report.scanView.error, heading: report.scanView.heading },
    modals: report.modals.map((m) => ({ name: m.name, opened: m.opened, checked: m.checked, failures: m.failures, worst: m.worst, error: m.error })),
    equilibrado: report.equilibrado,
    gradientProbe: report.gradientProbe
  }));
  app.quit();
}).catch((err) => {
  console.log('AUDIT_ERROR ' + String(err && err.message ? err.message : err));
  app.quit();
});

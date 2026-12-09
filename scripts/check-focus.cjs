/**
 * Chequeo del anillo de foco en un solo comando:
 *
 *   npm run check:focus
 *
 * 1. Corre el build (el server sirve `dist`, así se mide el CSS que se entrega).
 * 2. Arranca `npm run dev` en 127.0.0.1:3000 si el puerto está libre.
 * 3. Corre `npm run audit:focus` y hereda su código de salida.
 * 4. Cierra el server que arrancó este script.
 *
 * Si el :3000 ya está arriba, se usa ese server y no se cierra: no es nuestro.
 * Sale con 1 si el build falla, si el server no llega a responder o si el
 * auditor falla.
 */
const { spawn, spawnSync } = require('child_process');
const http = require('http');
const path = require('path');

const HOST = '127.0.0.1';
const PORT = 3000;
const BASE = `http://${HOST}:${PORT}/`;
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isUp() {
  return new Promise((resolve) => {
    const req = http.get(BASE, { headers: { Accept: 'text/html' } }, (res) => {
      res.resume();
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(2000, () => req.destroy(new Error('timeout')));
  });
}

async function waitForServer(ms) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await isUp()) return true;
    await sleep(500);
  }
  return false;
}

function stopTree(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
  }
}

async function main() {
  console.log('[check:focus] build');
  const build = spawnSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit', shell: true });
  if (build.status !== 0) {
    console.log('[check:focus] el build falló, no se mide el foco');
    return build.status || 1;
  }

  let dev = null;
  let started = false;
  if (await isUp()) {
    console.log('[check:focus] el :3000 ya estaba arriba; se usa ese server y no se cierra');
  } else {
    console.log('[check:focus] arrancando el server de dev en ' + BASE);
    dev = spawn('npm', ['run', 'dev'], {
      cwd: ROOT,
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32'
    });
    dev.stdout.on('data', (chunk) => process.stdout.write('[dev] ' + chunk));
    dev.stderr.on('data', (chunk) => process.stderr.write('[dev] ' + chunk));
    started = true;
    if (!(await waitForServer(90000))) {
      console.log('[check:focus] el server no respondió en ' + BASE);
      return 1;
    }
    console.log('[check:focus] server listo');
  }

  try {
    const electron = require('electron');
    const run = spawnSync(electron, [path.join('scripts', 'run-focus-audit.cjs')], { cwd: ROOT, stdio: 'inherit' });
    const code = run.status === null ? 1 : run.status;
    console.log('[check:focus] auditor terminó con código ' + code);
    return code;
  } finally {
    if (started) {
      console.log('[check:focus] cerrando el server de dev');
      stopTree(dev);
      for (let i = 0; i < 20 && (await isUp()); i += 1) await sleep(250);
    }
  }
}

main().then((code) => {
  process.exit(code);
}).catch((err) => {
  console.log('[check:focus] error: ' + String((err && err.message) || err));
  process.exit(1);
});

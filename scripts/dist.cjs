// Packages the app: clean, build, then electron-builder.
//
// The portable target failed once with `7za.exe process failed` (exit
// 3221225794: the archived helper could not start). The packed files were
// fine, so a second attempt with no orphan helper is enough. This script
// closes a leftover 7za before packing, and retries the packing step once when
// that helper is the reason it failed.
const { spawn, spawnSync } = require('child_process');

const isWindows = process.platform === 'win32';

function run(command) {
  const child = spawn(command, { shell: true, windowsHide: true });
  let tail = '';
  const keep = (chunk) => {
    process.stdout.write(chunk);
    tail = (tail + chunk.toString()).slice(-4000);
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  return new Promise((resolve) => {
    child.on('close', (code) => resolve({ code: code ?? 1, tail }));
  });
}

/** Orphan helpers from a killed build hold the archive and break the next one. */
function closeOrphan7za() {
  if (!isWindows) return 0;
  const list = spawnSync('tasklist', ['/FI', 'IMAGENAME eq 7za.exe', '/FO', 'CSV', '/NH'], {
    encoding: 'utf8',
    windowsHide: true
  });
  const count = (list.stdout || '').split('\n').filter((line) => line.includes('7za.exe')).length;
  if (!count) return 0;
  spawnSync('taskkill', ['/IM', '7za.exe', '/F'], { windowsHide: true, stdio: 'ignore' });
  console.log(`[dist] cerrados ${count} 7za huérfanos`);
  return count;
}

const is7zaFailure = (text) => /7za\.exe process failed|3221225794/.test(text);

async function main() {
  const clean = await run('npm run clean:dist');
  if (clean.code !== 0) process.exit(clean.code);

  const build = await run('npm run build');
  if (build.code !== 0) process.exit(build.code);

  closeOrphan7za();

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const pack = await run('npx electron-builder');
    if (pack.code === 0) process.exit(0);
    if (attempt === 2 || !is7zaFailure(pack.tail)) {
      console.error(`[dist] electron-builder falló (código ${pack.code})`);
      process.exit(pack.code);
    }
    console.log('[dist] falló en 7za: cierro los huérfanos y reintento una vez');
    closeOrphan7za();
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

module.exports = { closeOrphan7za, is7zaFailure };

if (require.main === module) main();

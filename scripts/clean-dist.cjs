// Removes the packaging output before a build. Without it, installers from an
// older version stay next to the new ones, and a build that failed halfway
// leaves a win-unpacked with mixed files.
const fs = require('fs');
const path = require('path');

// The argument exists so the script can be tried on a folder of its own.
const target = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(__dirname, '..', 'dist-electron-build');

try {
  fs.rmSync(target, { recursive: true, force: true });
} catch (err) {
  if (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES') {
    console.error('Cerrá Nexus Optimizer antes de empaquetar: el ejecutable está en uso.');
    console.error(`No se pudo borrar: ${target}`);
    process.exit(1);
  }
  throw err;
}

console.log(`[clean-dist] borrado: ${target}`);

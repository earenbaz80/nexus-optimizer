const { spawn } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const server = spawn('npx', ['tsx', 'server.ts'], {
  cwd: root,
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, NEXUS_API_TOKEN: process.env.NEXUS_API_TOKEN || '' },
});

// Give the server a moment to bind before launching Electron.
setTimeout(() => {
  const electron = spawn('npx', ['electron', '.'], {
    cwd: root,
    stdio: 'inherit',
    shell: true,
  });
  electron.on('exit', (code) => {
    server.kill();
    process.exit(code ?? 0);
  });
}, 1500);

server.on('exit', (code) => {
  // If the server dies, stop everything.
  process.exit(code ?? 1);
});

process.on('SIGINT', () => {
  server.kill();
  process.exit(0);
});
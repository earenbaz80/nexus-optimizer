import { defineConfig } from 'vite';

/**
 * Second build: the API the packaged app runs inside Electron.
 *
 * The shell loads dist-server/server.mjs and starts it on an ephemeral port, so
 * this bundle has to be self-contained (`noExternal`) except for Vite itself,
 * which only the dev branch imports and is therefore left out on purpose.
 */
export default defineConfig({
  // The web build already ships public/ into dist/; copying it again here would
  // only duplicate assets inside the package.
  publicDir: false,
  build: {
    ssr: 'server.ts',
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    sourcemap: false,
    rollupOptions: {
      external: ['vite'],
      output: {
        entryFileNames: 'server.mjs',
      },
    },
  },
  ssr: {
    noExternal: true,
    external: ['vite'],
  },
});

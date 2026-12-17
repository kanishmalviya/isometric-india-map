import { statSync } from 'node:fs';
import { defineConfig } from 'vite';
import { serviceWorker } from './scripts/sw-plugin.mjs';

// Lets the app load inside the in-app preview sandbox.
const headers = { 'Allow-Connection-Allowlist-From': '*' };

export default defineConfig({
  base: './',
  // Size of the map data, so the loading screen can show download progress even when the server compresses it.
  define: { 'import.meta.env.MAP_BYTES': JSON.stringify(statSync('public/data/map.topo.json').size) },
  build: {
    // The Three.js chunk alone is ~610 kB minified; warn if anything grows past it.
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      // Three.js changes far less often than the app, so a separate chunk stays cached across releases.
      output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] } },
    },
  },
  plugins: [serviceWorker()],
  // bench-out/ can hold old source snapshots from benchmark comparisons; only test the live code.
  test: { exclude: ['**/node_modules/**', '**/.git/**', 'bench-out/**', 'dist/**'] },
  server: { headers },
  preview: { headers },
});

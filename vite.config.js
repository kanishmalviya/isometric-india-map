import { defineConfig } from 'vite';

// Lets the app load inside the in-app preview sandbox.
const headers = { 'Allow-Connection-Allowlist-From': '*' };

export default defineConfig({
  base: './',
  build: {
    // The Three.js chunk alone is ~610 kB minified; warn if anything grows past it.
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      // Three.js changes far less often than the app, so a separate chunk stays cached across releases.
      output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] } },
    },
  },
  server: { headers },
  preview: { headers },
});

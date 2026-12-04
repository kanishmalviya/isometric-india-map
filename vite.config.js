import { defineConfig } from 'vite';

// Lets the app load inside the in-app preview sandbox.
const headers = { 'Allow-Connection-Allowlist-From': '*' };

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
  server: { headers },
  preview: { headers },
});

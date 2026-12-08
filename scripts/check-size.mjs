// Fails when the production build grows past the budgets in size-budget.json (gzip sizes, KB).
// Run after `npm run build`: `npm run size`.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const budget = JSON.parse(fs.readFileSync(path.join(root, 'size-budget.json'), 'utf8'));

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : [p];
  });
}

if (!fs.existsSync(dist)) {
  console.error('No dist/ build found. Run `npm run build` first.');
  process.exit(1);
}

const kb = (n) => n / 1024;
const sizes = files(dist).map((f) => ({
  file: path.relative(dist, f).replaceAll('\\', '/'),
  gz: kb(gzipSync(fs.readFileSync(f), { level: 9 }).length),
}));
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
// Scripts and styles the page loads before it can start: the entry plus its static imports.
const critical = new Set(
  [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="\.\/([^"]+\.(?:js|css))"/g)].map((m) => m[1]),
);
const sum = (pred) => sizes.filter(pred).reduce((a, s) => a + s.gz, 0);
const totals = {
  criticalJs: sum((s) => critical.has(s.file) && s.file.endsWith('.js')),
  allJs: sum((s) => s.file.endsWith('.js') && s.file !== 'sw.js'),
  css: sum((s) => s.file.endsWith('.css')),
  data: sum((s) => s.file.startsWith('data/')),
  fonts: sum((s) => s.file.startsWith('fonts/') && !s.file.endsWith('.txt')),
};

let failed = false;
for (const [key, limit] of Object.entries(budget)) {
  const value = totals[key];
  if (value == null) continue;
  const ok = value <= limit;
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${key.padEnd(11)} ${value.toFixed(1).padStart(7)} KB gz  (budget ${limit} KB)`);
}
if (failed) {
  console.error('\nThe build is over its size budget. Shrink it, or raise size-budget.json if the growth is intended.');
  process.exit(1);
}

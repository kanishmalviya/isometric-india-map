// Vite plugin that writes dist/sw.js: src/sw.js stamped with the files to precache and a version
// derived from their contents, so every release that changes a file installs a fresh cache.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Everything the app needs to start and play offline. The policy page, licence text and the worker
// itself are left out, and so are the PNG app icons: the system copies those when the app is installed.
export function precacheList(files) {
  return files
    .filter(
      (f) =>
        f === 'index.html' ||
        f === 'manifest.webmanifest' ||
        f === 'icons/icon.svg' ||
        /^(assets|data|fonts)\//.test(f),
    )
    .filter((f) => !f.endsWith('.txt'))
    .map((f) => (f === 'index.html' ? './' : f))
    .sort();
}

// `files` maps each output path (relative, forward slashes) to its contents.
export function stampServiceWorker(source, files) {
  const list = precacheList(Object.keys(files));
  const hash = createHash('sha256');
  for (const f of list) hash.update(f).update(files[f === './' ? 'index.html' : f]);
  return source
    .replace("'__SW_VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12)))
    .replace("['__SW_PRECACHE__']", JSON.stringify(list));
}

function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p, base) : [path.relative(base, p).replaceAll('\\', '/')];
  });
}

export function serviceWorker() {
  let outDir;
  return {
    name: 'indiascape-sw',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    // Runs once dist/ is complete, public/ files included.
    closeBundle() {
      const files = Object.fromEntries(
        walk(outDir)
          .filter((f) => f !== 'sw.js')
          .map((f) => [f, fs.readFileSync(path.join(outDir, f))]),
      );
      const source = fs.readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8');
      fs.writeFileSync(path.join(outDir, 'sw.js'), stampServiceWorker(source, files));
    },
  };
}

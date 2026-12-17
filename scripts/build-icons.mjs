// Renders public/icons/icon.svg into the PNG app icons with an installed Microsoft Edge (or the browser in
// ICON_BROWSER). The PNGs are committed; rerun `npm run icons` after editing the SVG.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'public', 'icons');
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');

// full: square edge-to-edge tile (the platform rounds or masks it); art: scale of the drawing about the centre.
const ICONS = [
  { file: 'icon-192.png', size: 192, full: false, art: 1 },
  { file: 'icon-512.png', size: 512, full: false, art: 1 },
  // Android may crop maskable icons to a circle of 80% width, so the drawing shrinks into that safe zone.
  { file: 'maskable-512.png', size: 512, full: true, art: 0.78 },
  { file: 'apple-touch-icon.png', size: 180, full: true, art: 0.9 },
];

export function variant(source, { full, art }) {
  let out = source;
  if (full) out = out.replace(/(<rect id="tile"[^>]*?) rx="\d+"/, '$1');
  if (art !== 1) {
    const o = (256 * (1 - art)).toFixed(1);
    out = out
      .replace('<!--art-->', `<g transform="translate(${o} ${o}) scale(${art})">`)
      .replace('<!--/art-->', '</g>');
  }
  return out;
}

function findBrowser() {
  if (process.env.ICON_BROWSER) return process.env.ICON_BROWSER;
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
        : ['/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable'];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Microsoft Edge not found; set ICON_BROWSER to a Chromium-based browser.');
  return found;
}

const pngSize = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)];

function render() {
  const browser = findBrowser();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'indiascape-icons-'));
  try {
    for (const icon of ICONS) {
      const page = path.join(tmp, `${icon.file}.html`);
      fs.writeFileSync(
        page,
        `<!doctype html><style>html,body{margin:0;overflow:hidden;background:transparent}svg{display:block;width:${icon.size}px;height:${icon.size}px}</style>${variant(svg, icon)}`,
      );
      const out = path.join(dir, icon.file);
      execFileSync(
        browser,
        [
          '--headless=new',
          '--hide-scrollbars',
          '--force-device-scale-factor=1',
          '--default-background-color=00000000',
          `--user-data-dir=${path.join(tmp, `profile-${icon.size}-${icon.full}`)}`,
          `--window-size=${icon.size},${icon.size}`,
          `--screenshot=${out}`,
          pathToFileURL(page).href,
        ],
        { stdio: 'ignore', timeout: 60000 },
      );
      const [w, h] = pngSize(fs.readFileSync(out));
      if (w !== icon.size || h !== icon.size) throw new Error(`${icon.file} came out ${w}x${h}`);
      console.log(`wrote public/icons/${icon.file} (${w}x${h})`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) render();

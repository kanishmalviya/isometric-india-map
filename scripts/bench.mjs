// Performance benchmark for the production build. No dependencies: it serves dist/ itself and drives an
// installed Microsoft Edge (or the browser in BENCH_BROWSER) over the DevTools protocol.
//
//   npm run build && npm run bench                      # writes bench-out/<label>.json and screenshots
//   npm run bench -- --label after --compare bench-out/before.json
//   npm run bench -- --swiftshader                      # software GL, for machines without a GPU
//   npm run bench -- --runs 9                           # cold loads per viewport (median is reported)
//   npm run bench -- --dist path/to/other-build         # benchmark another build, e.g. one made from main

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? def : (args[i + 1] ?? true);
};
const dist = path.resolve(root, opt('dist', 'dist'));
const label = opt('label', 'latest');
const outDir = path.join(root, 'bench-out');
const compareWith = opt('compare', null);
const swiftshader = args.includes('--swiftshader');
const repeat = Math.max(1, Number(opt('runs', 5)));

const VIEWPORTS = [
  { name: 'desktop', width: 1366, height: 768, mobile: false, dpr: 1 },
  { name: 'phone', width: 390, height: 844, mobile: true, dpr: 3 },
];
// Close-up views for visual comparison. Day and season are pinned so the lighting matches between runs.
const VIEWS = [
  ['home', ''],
  ['delhi', '#@28.614,77.209,9.00z,0b,t=12.0,s=summer'],
  ['kerala', '#@9.500,76.400,8.00z,0b,t=12.0,s=summer'],
  ['himalaya', '#@30.500,79.000,5.00z,0b,t=12.0,s=summer'],
];

function findBrowser() {
  if (process.env.BENCH_BROWSER) return process.env.BENCH_BROWSER;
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
  if (!found) throw new Error('Microsoft Edge not found; set BENCH_BROWSER to a Chromium-based browser.');
  return found;
}

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.bin': 'application/octet-stream',
};
function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(dist, url);
    if (!file.startsWith(dist)) return res.writeHead(403).end();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'indiascape-bench-'));
  const flags = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--enable-precise-memory-info',
    'about:blank',
  ];
  if (swiftshader) flags.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  const proc = spawn(findBrowser(), flags, { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  // The browser writes this file once it listens; it can be missing, locked or half-written for a moment.
  let port, wsPath;
  for (let i = 0; i < 200 && !wsPath; i++) {
    try {
      [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
    } catch {}
    if (!wsPath) await new Promise((r) => setTimeout(r, 50));
  }
  if (!wsPath) throw new Error('The browser did not open its DevTools port.');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  const handlers = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else for (const h of handlers) h(msg);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const msgId = ++id;
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params, sessionId }));
    });
  const close = async () => {
    ws.close();
    const exited = new Promise((r) => proc.once('exit', r));
    proc.kill();
    await exited;
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      // The browser can hold the profile briefly after exit; a leftover temp folder is harmless.
    }
  };
  return { send, close, on: (fn) => handlers.push(fn) };
}

// Runs before any page script: records when the loader hides, long tasks, and the frame time right after it.
const PROBE = `
  window.__bench = { longTasks: [], frames: [] };
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) __bench.longTasks.push([Math.round(e.startTime), Math.round(e.duration)]); })
      .observe({ type: 'longtask', buffered: true });
  } catch {}
  new MutationObserver((_, obs) => {
    const el = document.getElementById('loading');
    if (el && el.classList.contains('done')) {
      __bench.ready = performance.now();
      obs.disconnect();
      let last = performance.now(), n = 0;
      // performance.now(), not the rAF timestamp: that one is taken before the loading task ends.
      const step = () => { const t = performance.now(); __bench.frames.push(Math.round(t - last)); last = t; if (++n < 30) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
`;

// A fingerprint of everything the world generator places, independent of draw order or mesh layout.
const WORLD_HASH = `(async () => {
  const m = window.__map, rows = [];
  // Mountains and trees are generated after the loader hides.
  await m.worldReady;
  const r = (v) => Math.round(v * 1e4);
  const take = (obj, tag) => obj.traverse((o) => {
    if (!o.isInstancedMesh) return;
    const id = tag + o.geometry.attributes.position.count;
    for (let i = 0; i < o.count; i++) {
      const e = o.instanceMatrix.array.subarray(i * 16, i * 16 + 16);
      rows.push(id + ':' + [e[0], e[2], e[5], e[12], e[13], e[14]].map(r).join(','));
    }
  });
  take(m.props.mountains, 'm');
  take(m.props.trees, 't');
  for (const e of m.entries) if (e.holder) rows.push(e.kind + e.data.name + ':' + ['x','y','z'].map((k) => r(e.holder.position[k])).join(','));
  for (const s of m.terrain.states) rows.push('s' + s.name + s.height);
  for (const rv of m.terrain.riverLabels) rows.push('r' + rv.name + [rv.x, rv.y, rv.z].map(r).join(','));
  rows.sort();
  let h = 2166136261;
  for (const row of rows) for (let i = 0; i < row.length; i++) h = Math.imul(h ^ row.charCodeAt(i), 16777619);
  return { worldHash: (h >>> 0).toString(16), placed: rows.length };
})()`;

const STATS = `(() => {
  const m = window.__map, info = m.renderer.info;
  let meshes = 0, shadowCasters = 0;
  m.scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine) { meshes++; if (o.castShadow) shadowCasters++; } });
  const gl = m.renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown',
    drawCalls: info.render.calls,
    triangles: info.render.triangles,
    programs: info.programs?.length ?? 0,
    meshes,
    shadowCasters,
    labels: document.querySelectorAll('#labels .label').length,
    lite: m.perf.state.lite,
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
  };
})()`;

const FPS = `new Promise((resolve) => {
  const info = window.__map.renderer.info;
  const start = performance.now(); let n = 0, worst = 0, last = start, calls = 0;
  // Draw calls of the previous frame, averaged: some passes (shadows) do not run every frame.
  const step = (t) => { n++; calls += info.render.calls; worst = Math.max(worst, t - last); last = t;
    if (t - start < 3000) requestAnimationFrame(step); else resolve({ fps: +(n / ((t - start) / 1000)).toFixed(1), worstFrameMs: Math.round(worst), avgDrawCalls: Math.round(calls / n) }); };
  requestAnimationFrame(step);
})`;

async function runViewport(browser, base, vp, { shots: takeShots }) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => {
    let timer;
    return Promise.race([
      browser.send(method, params, sessionId),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${vp.name}: ${method} got no reply`)), 150000);
      }),
    ]).finally(() => clearTimeout(timer));
  };
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'evaluate failed');
    return r.result.value;
  };
  const bytes = { total: 0, byType: {} };
  browser.on((msg) => {
    if (msg.sessionId !== sessionId || msg.method !== 'Network.loadingFinished') return;
    bytes.total += msg.params.encodedDataLength;
  });
  await s('Network.enable');
  await s('Network.setCacheDisabled', { cacheDisabled: true });
  // Every load measures a first visit: a service worker from an earlier load must not answer from its cache.
  await s('Network.setBypassServiceWorker', { bypass: true });
  await s('Page.enable');
  // A tab that is not in front may stop getting animation frames.
  await s('Page.bringToFront');
  await s('Emulation.setFocusEmulationEnabled', { enabled: true });
  await s('Emulation.setDeviceMetricsOverride', {
    width: vp.width,
    height: vp.height,
    deviceScaleFactor: vp.dpr,
    mobile: vp.mobile,
  });
  if (vp.mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await s('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
  // Lite mode is a saved choice; keep it off so every run measures the same full-quality path.
  await s('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('indiascape-lite','0');" });
  await s('Page.navigate', { url: base });
  await evaluate(`new Promise((resolve, reject) => {
    const t0 = performance.now();
    const poll = () => window.__bench?.frames?.length >= 30 ? resolve()
      : performance.now() - t0 > 120000 ? reject(new Error('timeout: ready=' + window.__bench?.ready + ' frames=' + window.__bench?.frames?.length + ' hidden=' + document.hidden))
      : setTimeout(poll, 100);
    poll();
  })`);
  const startup = await evaluate(`(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return {
      readyMs: Math.round(__bench.ready),
      firstContentfulPaintMs: fcp ? Math.round(fcp.startTime) : null,
      domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
      firstFrameAfterReadyMs: __bench.frames[0] ?? null,
      worstFrameAfterReadyMs: Math.max(...__bench.frames),
      longTasksTotalMs: __bench.longTasks.reduce((a, t) => a + t[1], 0),
      longestTaskMs: Math.max(0, ...__bench.longTasks.map((t) => t[1])),
    };
  })()`);
  if (!takeShots) {
    await browser.send('Target.closeTarget', { targetId });
    return startup;
  }
  const world = await evaluate(WORLD_HASH);
  await new Promise((r) => setTimeout(r, 1500));
  const stats = await evaluate(STATS);
  const fps = await evaluate(FPS);
  const shots = {};
  fs.mkdirSync(path.join(outDir, label), { recursive: true });
  for (const [name, hash] of VIEWS) {
    await evaluate(`(location.hash = ${JSON.stringify(hash || '#@22.000,80.000,0.80z,0b,t=12.0,s=summer')}, 0)`);
    await new Promise((r) => setTimeout(r, 2500));
    const { data } = await s('Page.captureScreenshot', { format: 'png' });
    const file = path.join(outDir, label, `${vp.name}-${name}.png`);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    shots[name] = path.relative(root, file);
  }
  await browser.send('Target.closeTarget', { targetId });
  return {
    viewport: vp.name,
    transferKB: Math.round(bytes.total / 1024),
    ...startup,
    ...world,
    ...stats,
    ...fps,
    shots,
  };
}

// Pixel difference between two screenshots, decoded by the browser: share of pixels whose colour moved by more
// than `tol` (0-255) on any channel. Water, clouds and wildlife animate, so a little noise is expected.
async function imageDiff(browser, a, b, tol = 40) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const url = (f) => `data:image/png;base64,${fs.readFileSync(path.join(root, f)).toString('base64')}`;
  const expression = `(async () => {
    const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const [a, b] = await Promise.all([load(${JSON.stringify(url(a))}), load(${JSON.stringify(url(b))})]);
    if (a.width !== b.width || a.height !== b.height) return 1;
    const px = (img) => { const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
    const da = px(a), db = px(b);
    let bad = 0;
    for (let i = 0; i < da.length; i += 4)
      if (Math.abs(da[i] - db[i]) > ${tol} || Math.abs(da[i + 1] - db[i + 1]) > ${tol} || Math.abs(da[i + 2] - db[i + 2]) > ${tol}) bad++;
    return bad / (da.length / 4);
  })()`;
  const r = await browser.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  await browser.send('Target.closeTarget', { targetId });
  return r.result.value;
}

async function compareShots(browser, before, after) {
  console.log('\nScreenshots (share of pixels that changed noticeably):');
  for (const a of after.runs) {
    const b = before.runs.find((r) => r.viewport === a.viewport);
    if (!b) continue;
    for (const [name, file] of Object.entries(a.shots)) {
      if (!b.shots[name]) continue;
      const d = await imageDiff(browser, b.shots[name], file);
      console.log(`  ${`${a.viewport}-${name}`.padEnd(20)} ${(d * 100).toFixed(2)}%`);
    }
  }
}

function compare(before, after) {
  const keys = [
    'transferKB',
    'readyMs',
    'firstContentfulPaintMs',
    'firstFrameAfterReadyMs',
    'longestTaskMs',
    'longTasksTotalMs',
    'drawCalls',
    'avgDrawCalls',
    'triangles',
    'programs',
    'shadowCasters',
    'fps',
    'worstFrameMs',
    'heapMB',
  ];
  for (const a of after.runs) {
    const b = before.runs.find((r) => r.viewport === a.viewport);
    if (!b) continue;
    console.log(`\n${a.viewport}: ${before.label} -> ${after.label}`);
    for (const k of keys) {
      if (b[k] == null || a[k] == null) continue;
      const pct = b[k] ? (((a[k] - b[k]) / b[k]) * 100).toFixed(0) : '-';
      console.log(`  ${k.padEnd(24)} ${String(b[k]).padStart(9)} -> ${String(a[k]).padStart(9)}  (${pct}%)`);
    }
    console.log(
      `  worldHash                ${b.worldHash} -> ${a.worldHash}${b.worldHash === a.worldHash ? '  (same)' : '  (CHANGED)'}`,
    );
  }
}

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('No dist/ build found. Run `npm run build` first.');
  process.exit(1);
}
const server = await serve();
const browser = await launch();
try {
  const base = `http://127.0.0.1:${server.address().port}/`;
  const runs = [];
  const median = (xs) => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)];
  for (const vp of VIEWPORTS) {
    // Startup timings vary run to run, so report the median of several cold loads.
    const loads = [];
    for (let i = 1; i < repeat; i++) {
      loads.push(await runViewport(browser, base, vp, { shots: false }));
      console.error(`${vp.name} load ${i}/${repeat}: ready ${loads.at(-1).readyMs} ms`);
    }
    const full = await runViewport(browser, base, vp, { shots: true });
    loads.push(full);
    for (const k of Object.keys(loads[0])) full[k] = median(loads.map((l) => l[k]));
    runs.push(full);
  }
  const result = { label, date: new Date().toISOString(), swiftshader, runs };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${label}.json`), `${JSON.stringify(result, null, 2)}\n`);
  if (!compareWith) console.log(JSON.stringify(result, null, 2));
  else {
    const before = JSON.parse(fs.readFileSync(compareWith, 'utf8'));
    compare(before, result);
    await compareShots(browser, before, result);
  }
} finally {
  await browser.close();
  server.close();
}

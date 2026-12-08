// Service worker. The build (scripts/sw-plugin.mjs) replaces the two placeholders below with a version
// that changes whenever any shipped file changes, and the list of files to keep for offline play.
const VERSION = '__SW_VERSION__';
const PRECACHE = ['__SW_PRECACHE__'];
const CACHE = `indiascape-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // 'reload' skips the HTTP cache, which could still hold the previous release's page or data.
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('indiascape-') && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Google sign-in and Drive sync go straight to the network.
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // File names under assets/ carry a content hash, so a cached copy is always current.
  if (url.pathname.includes('/assets/')) {
    event.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit ?? fetch(req)));
    return;
  }
  // The page, map data and font keep their names across releases: ask the network first so a new
  // release never mixes new code with old data, and fall back to the cache when offline.
  event.respondWith(
    fetch(req).catch(async () => {
      const hit = await caches.match(req, { ignoreVary: true, ignoreSearch: req.mode === 'navigate' });
      return hit ?? (req.mode === 'navigate' ? caches.match('./') : Response.error());
    }),
  );
});

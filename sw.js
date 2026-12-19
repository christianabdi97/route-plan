// Service worker for EV Trip. Cache name rp-v7.
// Precache: app shell, engine and UI modules, charger data, icons.
// Same-origin GETs: network-first (4 s timeout, then cache), caching only OK responses.
// CDN files (Leaflet, MapLibre, fonts): runtime cache, network-first; opaque responses are kept.
// Map tiles and the routing API are NOT intercepted or cached (provider terms).

const CACHE = 'rp-v7';
const NETWORK_TIMEOUT_MS = 4000;
// Hosts whose library, style and font files are cached at runtime. Tiles live on other hosts.
const CDN_HOSTS = ['cdnjs.cloudflare.com', 'unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

// fetch() that rejects after ms, so a slow network falls back to the cache.
function fetchWithTimeout(req, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(req).then(
      (r) => { clearTimeout(t); resolve(r); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

// Paths are relative to the service worker scope (/route-plan/ on GitHub Pages).
const PRECACHE = [
  './',
  'index.html',
  'app.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/geocode.js',
  'js/store.js',
  'js/car.js',
  'js/corridor.js',
  'js/energy.js',
  'js/geo.js',
  'js/esc.js',
  'js/maps.js',
  'js/planner.js',
  'js/routing.js',
  'js/ui/map.js',
  'js/ui/plan.js',
  'js/ui/routes.js',
  'js/ui/stops.js',
  'js/ui/trip.js',
  'js/ui/settings.js',
  'js/ui/charger.js',
  'js/ui/saved.js',
  'js/ui/util.js',
  'data/chargers.json',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const base = self.registration.scope;
      // Add each file on its own so one missing optional file does not fail the install.
      await Promise.all(
        PRECACHE.map(async (p) => {
          try {
            const res = await fetch(new URL(p, base), { cache: 'reload' });
            if (res.ok) await cache.put(new URL(p, base), res);
          } catch {
            /* skip; it will be fetched and cached on first use */
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === self.location.origin;
  if (!same && !CDN_HOSTS.includes(url.hostname)) return; // API and map tiles: leave alone

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetchWithTimeout(req, NETWORK_TIMEOUT_MS);
        // Same-origin: OK basic responses. CDN: OK or opaque (no-cors script/style/font loads).
        if (same ? res.ok && res.type === 'basic' : res.ok || res.type === 'opaque') await cache.put(req, res.clone());
        return res;
      } catch {
        const hit =
          (await cache.match(req)) ??
          (same && req.mode === 'navigate' ? await cache.match(new URL('index.html', self.registration.scope)) : undefined);
        return hit ?? Response.error();
      }
    })(),
  );
});

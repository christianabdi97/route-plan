// Service worker for EV Trip. Cache name rp-v5.
// Precache: app shell, engine and UI modules, charger data, icons.
// Same-origin GETs: network-first, caching only OK responses.
// Cross-origin requests (map tiles, routing API, CDN) are not intercepted.

const CACHE = 'rp-v5';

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
  if (url.origin !== self.location.origin) return; // leave API, tiles and CDN alone

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') await cache.put(req, res.clone());
        return res;
      } catch {
        const hit =
          (await cache.match(req)) ??
          (req.mode === 'navigate' ? await cache.match(new URL('index.html', self.registration.scope)) : undefined);
        return hit ?? Response.error();
      }
    })(),
  );
});

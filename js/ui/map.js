// Leaflet wrapper. Leaflet is a global (loaded from cdnjs); without it the map area shows a note.
let map = null, routeLayer = null, pinLayer = null, pinCb = null, routeCb = null;
const dark = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches); };
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

export function createMap(el) {
  map = null;
  if (!globalThis.L) { el.classList.add('nomap'); el.textContent = 'Map unavailable offline'; return null; }
  map = L.map(el, { zoomControl: false, attributionControl: true }).setView([-6.9, 108.5], 7);
  L.tileLayer(`https://{s}.basemaps.cartocdn.com/${dark() ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`, {
    maxZoom: 19, subdomains: 'abcd',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
  }).addTo(map);
  routeLayer = L.layerGroup().addTo(map);
  pinLayer = L.layerGroup().addTo(map);
  setTimeout(() => map && map.invalidateSize(), 0);
  return map;
}

const dot = (p, cls) => L.marker([p[1], p[0]], { interactive: false, icon: L.divIcon({ className: 'pin-end ' + cls, iconSize: [14, 14] }) });

export function showRoutes(routes, selectedId) {
  if (!map) return;
  routeLayer.clearLayers();
  const ordered = [...routes.filter((r) => r.id !== selectedId), ...routes.filter((r) => r.id === selectedId)];
  let bounds = null;
  for (const r of ordered) {
    const sel = r.id === selectedId;
    const pl = L.polyline(r.line.map((p) => [p[1], p[0]]), sel ? { color: css('--ink') || '#111', weight: 4, opacity: 1 } : { color: '#9a9a9a', weight: 3, opacity: 0.8 });
    pl.on('click', () => routeCb && routeCb(r.id));
    pl.addTo(routeLayer);
    bounds = bounds ? bounds.extend(pl.getBounds()) : pl.getBounds();
  }
  const first = routes[0];
  if (first) { dot(first.line[0], 'start').addTo(routeLayer); dot(first.line[first.line.length - 1], 'end').addTo(routeLayer); }
  if (bounds) map.fitBounds(bounds, { padding: [24, 24] });
}

const pinSvg = (kind) => {
  const c = {
    picked: '<circle cx="11" cy="11" r="9" style="fill:var(--accent);stroke:var(--bg)" stroke-width="2"/><path d="M12 5l-4 7h3l-1 5 4-7h-3z" style="fill:var(--bg)"/>',
    ok: '<circle cx="11" cy="11" r="8" style="fill:var(--bg);stroke:var(--accent)" stroke-width="2"/>',
    bad: '<circle cx="11" cy="11" r="8" style="fill:var(--bg);stroke:var(--sub)" stroke-width="1.5" stroke-dasharray="3 2.5"/>',
  }[kind];
  return `<svg viewBox="0 0 22 22" width="26" height="26">${c}</svg>`;
};

// opts: {picked: array|Set of ids, usable: (c) => bool}
export function showChargers(list, { picked = [], usable = () => true } = {}) {
  if (!map) return;
  pinLayer.clearLayers();
  const pk = new Set(picked);
  for (const c of list) {
    const kind = pk.has(c.id) ? 'picked' : usable(c) ? 'ok' : 'bad';
    L.marker([c.lat, c.lon], { icon: L.divIcon({ className: 'pin', html: pinSvg(kind), iconSize: [26, 26], iconAnchor: [13, 13] }), title: c.name, keyboard: false })
      .on('click', () => pinCb && pinCb(c.id)).addTo(pinLayer);
  }
}
export const onPinTap = (cb) => { pinCb = cb; };
export const onRouteTap = (cb) => { routeCb = cb; };
export const resizeMap = () => map && map.invalidateSize();

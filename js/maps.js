const ll = (p) => (Array.isArray(p) ? `${p[1]},${p[0]}` : `${p.lat},${p.lon}`);

// origin/dest/stops: [lon,lat] or {lat,lon}. Max 9 waypoints (evenly thinned).
export function googleMapsUrl(origin, dest, stops = []) {
  let w = stops;
  if (w.length > 9) w = Array.from({ length: 9 }, (_, i) => w[Math.round((i * (w.length - 1)) / 8)]);
  let url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(ll(origin))}&destination=${encodeURIComponent(ll(dest))}`;
  if (w.length) url += `&waypoints=${encodeURIComponent(w.map(ll).join('|'))}`;
  return url + '&travelmode=driving';
}

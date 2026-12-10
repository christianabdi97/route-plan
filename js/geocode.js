// Place search via the HeiGIT-hosted Pelias geocoder (the /openrouteservice/geocode path 404s on api.heigit.org).
const URL_GEO = 'https://api.heigit.org/pelias/v1/autocomplete';

const num = (s) => Number.parseFloat(s);
const okLL = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

// Accepts "lat, lon" or a Google Maps URL containing @lat,lon / q=lat,lon / !3dlat!4dlon.
export function parseCoords(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const pats = [
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|query|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/,
  ];
  for (const p of pats) {
    const m = t.match(p);
    if (m) {
      const lat = num(m[1]), lon = num(m[2]);
      if (okLL(lat, lon)) return { lat, lon, label: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, coord: true };
    }
  }
  return null;
}

export async function searchPlaces(text, key, { signal, fetch: f = globalThis.fetch } = {}) {
  if (!key) throw new Error('Add your routing key in Settings');
  const url = `${URL_GEO}?text=${encodeURIComponent(text)}&boundary.country=ID&size=6`;
  let res;
  try { res = await f(url, { headers: { Authorization: key }, signal }); } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    throw new Error('Search failed, check your connection');
  }
  if (res.status === 401 || res.status === 403) throw new Error('Routing key rejected');
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const j = await res.json();
  return (j.features || []).map((f2) => {
    const p = f2.properties || {};
    const [lon, lat] = f2.geometry.coordinates;
    const sub = [p.county || p.localadmin || p.locality, p.region].filter((x, i, a) => x && a.indexOf(x) === i && x !== p.name).join(', ');
    return { lat, lon, label: p.name || p.label, sub };
  });
}

export function debounce(fn, ms = 300) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

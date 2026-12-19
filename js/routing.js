import { haversineKm } from './geo.js';

const URL_ORS = 'https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson';

// Replace the key in a message; an empty key must not split every character.
const scrub = (s, key) => (key ? String(s).split(key).join('***') : String(s));

async function one({ coords, avoidToll, key, fetchFn, id, label }) {
  const body = { coordinates: coords, elevation: true, extra_info: ['tollways'], instructions: true };
  if (avoidToll) body.options = { avoid_features: ['tollways'] };
  let res, text;
  try {
    res = await fetchFn(URL_ORS, {
      method: 'POST',
      headers: { Authorization: key, 'Content-Type': 'application/json', Accept: 'application/json, application/geo+json' },
      body: JSON.stringify(body),
    });
    text = await res.text();
  } catch (e) {
    throw new Error(`ORS request failed: ${scrub(e.message || e, key)}`);
  }
  if (!res.ok) throw new Error(`ORS ${res.status}: ${scrub(text, key).slice(0, 200)}`);
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('ORS returned invalid JSON'); }
  const f = j.features && j.features[0];
  if (!f) throw new Error('ORS returned no route');
  const line = f.geometry.coordinates;
  const sum = f.properties.summary;
  let tollKm = 0;
  const tollSegs = [];
  const tv = f.properties.extras?.tollways?.values || [];
  for (const [a, b, v] of tv) {
    if (v !== 1) continue;
    tollSegs.push([a, b]);
    for (let i = a; i < b && i < line.length - 1; i++) tollKm += haversineKm(line[i], line[i + 1]);
  }
  const steps = [];
  for (const s of f.properties.segments || []) for (const st of s.steps || []) steps.push({ distance: st.distance, duration: st.duration, way_points: st.way_points });
  return { id, label, line, km: sum.distance / 1000, driveMin: sum.duration / 60, tollKm, tollSegs, steps };
}

export async function fetchRoutes({ from, to, via, key, fetch: fetchFn = globalThis.fetch }) {
  const coords = via ? [from, via, to] : [from, to];
  const fast = await one({ coords, avoidToll: false, key, fetchFn, id: 'fastest', label: 'Toll roads' });
  const routes = [fast];
  try {
    const nt = await one({ coords, avoidToll: true, key, fetchFn, id: 'noToll', label: 'No toll' });
    if (Math.abs(nt.km - fast.km) / fast.km > 0.03) routes.push(nt);
  } catch { /* no-toll route is optional */ }
  return routes;
}

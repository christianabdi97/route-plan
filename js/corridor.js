import { pointToPolylineKm, cumulativeKm } from './geo.js';

export function chargersAlong(route, chargers, { maxOffKm = 3, dcOnly = true, minKw = 0 } = {}) {
  const line = route.line;
  if (!line || line.length < 2) return [];
  const total = cumulativeKm(line)[line.length - 1];
  const scale = route.km && total > 0 ? route.km / total : 1;
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const p of line) {
    if (p[0] < minLon) minLon = p[0]; if (p[0] > maxLon) maxLon = p[0];
    if (p[1] < minLat) minLat = p[1]; if (p[1] > maxLat) maxLat = p[1];
  }
  const pad = maxOffKm / 100 + 0.01; // ~1 deg = 111 km, generous
  const out = [];
  for (const c of chargers) {
    if (c.lon < minLon - pad || c.lon > maxLon + pad || c.lat < minLat - pad || c.lat > maxLat + pad) continue;
    if (dcOnly && !c.dcCcs2) continue;
    if (minKw > 0 && (c.maxDcKw ?? 0) < minKw) continue;
    const { distKm, alongKm } = pointToPolylineKm([c.lon, c.lat], line);
    if (distKm > maxOffKm) continue;
    // Out and back at ~30 km/h local speed.
    out.push({ ...c, alongKm: alongKm * scale, offKm: distKm, detourMin: ((2 * distKm) / 30) * 60 });
  }
  return out.sort((a, b) => a.alongKm - b.alongKm);
}

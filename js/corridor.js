import { pointToPolylineKm, cumulativeKm } from './geo.js';

const SIDE_MIN_KM = 0.04;   // below 40 m the sign of the offset is unreliable
const SIDE_MAX_KM = 0.5;    // beyond this the charger is reached via an exit, side is meaningless
const NAME_RE = /\bKM\s*(\d+(?:\.\d+)?)\s*([AB])\b/i;
const isRest = (c) => !!c.restArea || /rest\s*area/i.test(c.name || '');

const tollCache = new WeakMap();
function tollSegFlags(route) {
  let f = tollCache.get(route);
  if (f) return f;
  f = new Uint8Array(route.line.length);
  for (const [a, b] of route.tollSegs || []) for (let i = a; i < b && i < f.length; i++) f[i] = 1;
  tollCache.set(route, f);
  return f;
}

export function parseKmName(name) {
  const m = NAME_RE.exec(name || '');
  return m ? { km: parseFloat(m[1]), letter: m[2].toUpperCase() } : null;
}

// Local direction of travel in terms of KM numbers: +1 increasing, -1 decreasing, 0 unknown.
function kmDirection(c, named, windowKm = 60) {
  let s = 0;
  for (const o of named) {
    if (o === c || o.parsed.km === c.parsed.km || Math.abs(o.alongKm - c.alongKm) > windowKm) continue;
    s += Math.sign(o.parsed.km - c.parsed.km) * Math.sign(o.alongKm - c.alongKm);
  }
  return Math.sign(s);
}

export function chargersAlong(route, chargers, { maxOffKm = 3, dcOnly = true, minKw = 0 } = {}) {
  const line = route.line;
  if (!line || line.length < 2) return [];
  const total = cumulativeKm(line)[line.length - 1];
  const scale = route.km && total > 0 ? route.km / total : 1;
  const toll = tollSegFlags(route);
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const p of line) {
    if (p[0] < minLon) minLon = p[0]; if (p[0] > maxLon) maxLon = p[0];
    if (p[1] < minLat) minLat = p[1]; if (p[1] > maxLat) maxLat = p[1];
  }
  const pad = maxOffKm / 100 + 0.01;
  const found = [];
  for (const c of chargers) {
    if (c.lon < minLon - pad || c.lon > maxLon + pad || c.lat < minLat - pad || c.lat > maxLat + pad) continue;
    if (dcOnly && !c.dcCcs2) continue;
    if (minKw > 0 && (c.maxDcKw ?? 0) < minKw) continue;
    const { distKm, alongKm, seg, signedKm } = pointToPolylineKm([c.lon, c.lat], line);
    if (distKm > maxOffKm) continue;
    const onToll = toll[seg] === 1;
    const rest = isRest(c);
    let detourMin = ((2 * distKm) / 30) * 60; // out and back at ~30 km/h local
    const offToll = onToll && !rest;
    if (offToll) detourMin = Math.max(15, detourMin); // exit + re-entry
    found.push({ ...c, alongKm: alongKm * scale, offKm: distKm, detourMin, onToll, offToll, side: 'same', signedKm, parsed: parseKmName(c.name) });
  }
  found.sort((a, b) => a.alongKm - b.alongKm);
  const named = found.filter((c) => c.parsed && isRest(c));
  const out = [];
  for (const c of found) {
    if (isRest(c) && c.offKm > SIDE_MAX_KM) continue; // rest areas are only reachable from their own carriageway
    const sideApplies = (isRest(c) || c.onToll) && c.offKm <= SIDE_MAX_KM;
    if (sideApplies) {
      if (c.offKm >= SIDE_MIN_KM) {
        c.side = c.signedKm > 0 ? 'same' : 'opposite'; // left-hand traffic: reachable side is the LEFT
      } else {
        c.side = 'uncertain';
        if (c.parsed) {
          const dir = kmDirection(c, named);
          if (dir !== 0) c.side = (dir > 0) === (c.parsed.letter === 'A') ? 'same' : 'opposite';
        }
      }
    }
    if (c.side === 'opposite') continue;
    if (c.side === 'uncertain') c.sideUncertain = true;
    const { parsed, ...rest } = c;
    out.push(rest);
  }
  return out;
}

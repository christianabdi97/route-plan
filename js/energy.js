import { kwhPerKm } from './car.js';
import { haversineKm } from './geo.js';

const G = 9.81, J_PER_KWH = 3.6e6;

// Cumulative arrays per route vertex: km, kwh (net, can drop on descents), min.
export function routeProfile(route, car) {
  const line = route.line, n = line.length;
  const km = new Float64Array(n), kwh = new Float64Array(n), min = new Float64Array(n);
  const speed = new Float64Array(Math.max(0, n - 1)).fill(60);
  const raw = [];
  for (let i = 0; i < n - 1; i++) raw.push(haversineKm(line[i], line[i + 1]));
  const hav = raw.reduce((a, b) => a + b, 0);
  const scale = route.km && hav > 0 ? route.km / hav : 1;
  for (const s of route.steps || []) {
    const wp = s.way_points || s.wayPoints;
    if (!wp || !(s.duration > 0) || !(s.distance > 0)) continue;
    const v = Math.max(15, Math.min(110, (s.distance / s.duration) * 3.6));
    for (let i = wp[0]; i < wp[1] && i < speed.length; i++) speed[i] = v;
  }
  const m = car.massKg ?? 1550;
  for (let i = 0; i < n - 1; i++) {
    const d = raw[i] * scale;
    const v = speed[i];
    let e = d * kwhPerKm(car, v);
    const dh = (line[i + 1][2] ?? 0) - (line[i][2] ?? 0);
    if (dh > 0) e += (m * G * dh) / 0.9 / J_PER_KWH;
    else if (dh < 0) e -= 0.6 * (m * G * -dh) / J_PER_KWH;
    km[i + 1] = km[i] + d;
    kwh[i + 1] = kwh[i] + e;
    min[i + 1] = min[i] + (d / v) * 60;
  }
  return { km, kwh, min };
}

// Linear interpolation of a cumulative array at a given km.
export function at(profile, arr, k) {
  const km = profile.km, n = km.length;
  if (k <= 0) return arr[0];
  if (k >= km[n - 1]) return arr[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (km[mid] <= k) lo = mid; else hi = mid; }
  const t = km[hi] > km[lo] ? (k - km[lo]) / (km[hi] - km[lo]) : 0;
  return arr[lo] + t * (arr[hi] - arr[lo]);
}

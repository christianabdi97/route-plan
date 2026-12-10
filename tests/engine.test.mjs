import test from 'node:test';
import assert from 'node:assert/strict';
import { CHERY_Q, chargeMinutes, kwhPerKm } from '../js/car.js';
import { haversineKm, pointToPolylineKm, simplify } from '../js/geo.js';
import { chargersAlong } from '../js/corridor.js';
import { suggest, evaluate, backupFor } from '../js/planner.js';
import { fetchRoutes } from '../js/routing.js';
import { googleMapsUrl } from '../js/maps.js';

// Synthetic straight eastward route on the equator, kmTotal long, 90 km/h flat.
const KM_PER_DEG = 111.19492664455873;
function synth(kmTotal) {
  const n = 46, line = [];
  for (let i = 0; i < n; i++) line.push([(kmTotal * i / (n - 1)) / KM_PER_DEG, 0, 0]);
  const steps = [{ distance: kmTotal * 1000, duration: (kmTotal / 90) * 3600, way_points: [0, n - 1] }];
  return { id: 'x', line, km: kmTotal, driveMin: (kmTotal / 90) * 60, tollKm: 0, steps };
}
const chargerAt = (id, km, offKm = 0, extra = {}) => ({ id, name: id, lon: km / KM_PER_DEG, lat: offKm / KM_PER_DEG, dcCcs2: true, maxDcKw: 85, ...extra });

test('car: charge times and consumption', () => {
  const t100 = chargeMinutes(CHERY_Q, 0.3, 0.8, 100);
  assert.ok(t100 >= 16 && t100 <= 18, `t100=${t100}`);
  assert.ok(chargeMinutes(CHERY_Q, 0.3, 0.8, 50) > t100);
  assert.ok(Math.abs(kwhPerKm(CHERY_Q, 100) - 0.155) < 0.001);
  assert.ok(Math.abs(kwhPerKm(CHERY_Q, 30) - 0.13) < 0.001);
});

test('geo: haversine, point-to-polyline, simplify', () => {
  const d = haversineKm([106.8228, -6.2088], [110.4203, -6.9667]);
  assert.ok(d > 390 && d < 410, `d=${d}`);
  const line = [[0, 0], [0.2, 0]];
  const r = pointToPolylineKm([0.1, 0.01], line);
  assert.ok(Math.abs(r.distKm - 1.112) < 0.01);
  assert.ok(Math.abs(r.alongKm - 11.12) < 0.05);
  const s = simplify([[0, 0, 5], [0.1, 0.00001, 6], [0.2, 0, 7]], 0.1);
  assert.equal(s.length, 2);
  assert.equal(s[1][2], 7);
});

test('corridor: filter by distance and order', () => {
  const route = synth(100);
  const ch = [chargerAt('c', 60, 1), chargerAt('a', 10, 0), chargerAt('far', 30, 5), chargerAt('b', 40, 2.5), chargerAt('ac', 20, 0, { dcCcs2: false })];
  const out = chargersAlong(route, ch);
  assert.deepEqual(out.map((c) => c.id), ['a', 'b', 'c']);
  assert.ok(Math.abs(out[0].alongKm - 10) < 0.2);
  assert.ok(out[1].offKm < 3 && out[1].detourMin > 0);
});

const base = (route, cands, extra = {}) => ({ route, candidates: chargersAlong(route, cands), car: CHERY_Q, startSoc: 0.9, ...extra });

test('planner: 450 km flat suggests 1-2 stops', () => {
  const route = synth(450);
  const cands = [100, 150, 200, 250, 300, 350, 400].map((k) => chargerAt('s' + k, k));
  const p = suggest(base(route, cands));
  assert.ok(p.feasible, p.reason);
  assert.ok(p.stops.length >= 1 && p.stops.length <= 2, `stops=${p.stops.length}`);
  assert.ok(p.arriveSoc >= 0.2 - 1e-6);
  assert.ok(p.stops.every((s) => s.arriveSoc >= 0.15 - 1e-6 && s.departSoc <= 0.9 + 1e-6));
});

test('planner: infeasible without chargers', () => {
  const p = suggest({ ...base(synth(450), []), startSoc: 0.2 });
  assert.equal(p.feasible, false);
  assert.ok(p.reason && typeof p.failKm === 'number');
});

test('planner: evaluate bad pick warns and adds no stop; perCandidate flags unreachable', () => {
  const route = synth(450);
  const cands = [100, 200, 300, 400].map((k) => chargerAt('s' + k, k));
  const opts = base(route, cands);
  const e = evaluate(opts, ['s400']);
  assert.equal(e.stops.length, 1);
  assert.equal(e.feasible, false);
  assert.ok(e.warnings.length > 0);
  assert.equal(e.perCandidate.length, 4);
  const pc = Object.fromEntries(e.perCandidate.map((c) => [c.id, c]));
  assert.equal(pc.s100.reachable, true);
  assert.equal(pc.s300.reachable, false);
  const ok = evaluate(opts, ['s200', 's300']);
  assert.ok(ok.feasible);
  assert.equal(ok.stops.length, 2);
});

test('planner: backupFor finds nearby alternative', () => {
  const route = synth(450);
  const cands = [150, 160, 300, 310].map((k) => chargerAt('s' + k, k));
  const opts = base(route, cands);
  const p = suggest(opts);
  assert.ok(p.feasible);
  const b = backupFor(p.stops[0], opts.candidates, p);
  assert.ok(b === null || (b.id !== p.stops[0].id && Math.abs(b.alongKm - p.stops[0].alongKm) <= 40));
  assert.ok(b);
});

const mkRes = (km, coords) => ({ ok: true, status: 200, text: async () => JSON.stringify({ features: [{ geometry: { coordinates: coords }, properties: { summary: { distance: km * 1000, duration: km * 40 }, extras: { tollways: { values: [[0, 1, 1]] } }, segments: [{ steps: [{ distance: km * 1000, duration: km * 40, way_points: [0, 1] }] }] } }] }) });

test('routing: drops near-identical noToll, keeps different one', async () => {
  const coords = [[106, -6, 1], [107, -6, 2]];
  const mk = (kmFast, kmNo) => async (url, init) => mkRes(JSON.parse(init.body).options ? kmNo : kmFast, coords);
  const same = await fetchRoutes({ from: [106, -6], to: [107, -6], key: 'SECRET', fetch: mk(100, 102) });
  assert.equal(same.length, 1);
  assert.equal(same[0].id, 'fastest');
  assert.equal(same[0].label, 'Toll roads');
  const diff = await fetchRoutes({ from: [106, -6], to: [107, -6], key: 'SECRET', fetch: mk(100, 120) });
  assert.deepEqual(diff.map((r) => r.id), ['fastest', 'noToll']);
  assert.ok(diff[0].tollKm > 0);
});

test('routing: key never appears in errors', async () => {
  const f = async () => ({ ok: false, status: 403, text: async () => 'bad key SECRET123 here' });
  await assert.rejects(fetchRoutes({ from: [1, 1], to: [2, 2], key: 'SECRET123', fetch: f }), (e) => !e.message.includes('SECRET123'));
  const f2 = async () => { throw new Error('conn SECRET123'); };
  await assert.rejects(fetchRoutes({ from: [1, 1], to: [2, 2], key: 'SECRET123', fetch: f2 }), (e) => !e.message.includes('SECRET123'));
});

test('maps: url format', () => {
  const u = googleMapsUrl([106.8, -6.2], [110.4, -6.9], [[107, -6.5], [108, -6.6]]);
  assert.ok(u.startsWith('https://www.google.com/maps/dir/?api=1&origin=-6.2%2C106.8&destination=-6.9%2C110.4&waypoints='));
  assert.ok(u.includes(encodeURIComponent('-6.5,107|-6.6,108')));
  assert.ok(u.endsWith('&travelmode=driving'));
  const many = googleMapsUrl([0, 0], [1, 1], Array.from({ length: 15 }, (_, i) => [i, i]));
  assert.equal(decodeURIComponent(many.split('waypoints=')[1].split('&')[0]).split('|').length, 9);
});

test('planner: prefers 2 stops over 3 when the saving is under 10 min', () => {
  const route = synth(440);
  const cands = [150, 290, 432].map((k) => chargerAt('s' + k, k));
  const opts = base(route, cands);
  const p = suggest(opts);
  assert.ok(p.feasible);
  assert.equal(p.stops.length, 2);
  assert.ok(p.stops.every((s) => s.departSoc - s.arriveSoc >= 0.1 - 1e-6));
  const three = evaluate(opts, ['s150', 's290', 's432']);
  // displayed time excludes the hidden penalty
  assert.ok(Math.abs(p.totalMin - (route.driveMin + p.stops.reduce((a, s) => a + s.chargeMin, 0))) < 1);
  assert.ok(three.stops.length === 3 && p.totalMin - three.totalMin < 10);
});

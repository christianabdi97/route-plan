// Gap tests added in the 2026-12 review: duplicate picks, empty key, geocode parsing, store resilience.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHERY_Q, chargeMinutes } from '../js/car.js';
import { chargersAlong } from '../js/corridor.js';
import { suggest, evaluate } from '../js/planner.js';
import { fetchRoutes } from '../js/routing.js';
import { googleMapsUrl } from '../js/maps.js';
import { parseCoords } from '../js/geocode.js';
import * as store from '../js/store.js';

const KM = 111.19492664455873;
function synth(total) {
  const n = 46, line = [];
  for (let i = 0; i < n; i++) line.push([(total * i / (n - 1)) / KM, 0, 0]);
  return { id: 'x', line, km: total, driveMin: (total / 90) * 60, tollKm: 0, steps: [{ distance: total * 1000, duration: (total / 90) * 3600, way_points: [0, n - 1] }] };
}
const chg = (id, km) => ({ id, name: id, lon: km / KM, lat: 0, dcCcs2: true, maxDcKw: 85 });
const opts = (route, cands, startSoc = 0.9) => ({ route, candidates: chargersAlong(route, cands), car: CHERY_Q, startSoc });

test('evaluate: duplicate picked ids produce one stop', () => {
  const o = opts(synth(300), [chg('a', 150)]);
  const r = evaluate(o, ['a', 'a']);
  assert.equal(r.stops.length, 1);
});

test('evaluate: no picks on a short trip is feasible with no stops', () => {
  const r = evaluate(opts(synth(100), [chg('a', 50)]), []);
  assert.ok(r.feasible);
  assert.equal(r.stops.length, 0);
});

test('evaluate: unknown ids are ignored', () => {
  const r = evaluate(opts(synth(100), [chg('a', 50)]), ['nope']);
  assert.equal(r.stops.length, 0);
});

test('suggest: short trip needs no stops', () => {
  const r = suggest(opts(synth(100), [chg('a', 50)]));
  assert.ok(r.feasible);
  assert.equal(r.stops.length, 0);
});

test('car: chargeMinutes is 0 for non-positive range and capped by station power', () => {
  assert.equal(chargeMinutes(CHERY_Q, 0.8, 0.5, 85), 0);
  assert.ok(chargeMinutes(CHERY_Q, 0.1, 0.8, 22) > chargeMinutes(CHERY_Q, 0.1, 0.8, 85));
});

test('routing: an empty key does not garble error text', async () => {
  const f = async () => ({ ok: false, status: 500, text: async () => 'server exploded' });
  await assert.rejects(fetchRoutes({ from: [1, 1], to: [2, 2], key: '', fetch: f }), (e) => e.message === 'ORS 500: server exploded');
});

test('maps: more than 9 stops is thinned to 9 waypoints', () => {
  const stops = Array.from({ length: 15 }, (_, i) => [106 + i / 10, -6]);
  const url = googleMapsUrl([106, -6], [108, -7], stops);
  const wp = decodeURIComponent(new URL(url).searchParams.get('waypoints')).split('|');
  assert.equal(wp.length, 9);
});

test('geocode: parseCoords handles plain pairs, maps links and rejects junk', () => {
  assert.deepEqual(parseCoords('-6.2088, 106.8228').lat, -6.2088);
  assert.equal(parseCoords('https://www.google.com/maps/place/x/@-6.9667,110.4203,15z').lon, 110.4203);
  assert.equal(parseCoords('https://maps.google.com/?q=-6.9,110.4').lat, -6.9);
  assert.equal(parseCoords('95, 200'), null);
  assert.equal(parseCoords('Semarang'), null);
  assert.equal(parseCoords(''), null);
});

test('store: trips, notes and favourites round-trip without storage', () => {
  store.clearAll();
  store.saveTrip({ id: 'ok', from: null });
  assert.equal(store.listTrips().length, 1);
  store.deleteTrip('ok');
  assert.equal(store.listTrips().length, 0);
  assert.equal(store.getNote('x'), null);
  assert.equal(store.setNote('x', '  hi '). text, 'hi');
  assert.equal(store.setNote('x', '   '), null);
  assert.equal(store.toggleFav('x'), true);
  assert.equal(store.isFav('x'), true);
  store.clearAll();
  assert.equal(store.isFav('x'), false);
});

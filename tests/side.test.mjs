import test from 'node:test';
import assert from 'node:assert/strict';
import { chargersAlong, parseKmName } from '../js/corridor.js';
import { CHERY_Q } from '../js/car.js';
import { suggest } from '../js/planner.js';

const K = 111.19492664455873;
const mk = (kmTotal, rev = false) => {
  const n = 41, line = [];
  for (let i = 0; i < n; i++) line.push([(kmTotal * i / (n - 1)) / K, 0, 0]);
  if (rev) line.reverse();
  return { id: 'x', line, km: kmTotal, tollSegs: [[0, n - 1]], steps: [{ distance: kmTotal * 1000, duration: kmTotal / 90 * 3600, way_points: [0, n - 1] }] };
};
// east-west positions in km, north offset in metres (north = left when heading east)
const ch = (id, km, northM, extra = {}) => ({ id, name: id, lon: km / K, lat: northM / 1000 / K, dcCcs2: true, maxDcKw: 85, restArea: true, ...extra });

test('side: eastbound keeps the left (north) rest area only', () => {
  const cs = [ch('N', 50, 150), ch('S', 50, -150)];
  assert.deepEqual(chargersAlong(mk(100), cs).map((c) => c.id), ['N']);
  assert.equal(chargersAlong(mk(100), cs)[0].side, 'same');
});

test('side: reversed (westbound) keeps the other one', () => {
  const cs = [ch('N', 50, 150), ch('S', 50, -150)];
  assert.deepEqual(chargersAlong(mk(100, true), cs).map((c) => c.id), ['S']);
});

test('side: A/B name fallback when offset < 40 m', () => {
  assert.deepEqual(parseKmName('Rest Area KM 166 B Tol X'), { km: 166, letter: 'B' });
  // KM numbers increase eastward; A = KM increasing
  const cs = [10, 20, 30, 40].flatMap((k) => [ch(`R${k}A`, k, 5, { name: `Rest Area KM ${k} A` }), ch(`R${k}B`, k, -5, { name: `Rest Area KM ${k} B` })]);
  const east = chargersAlong(mk(100), cs).map((c) => c.id);
  assert.ok(east.every((id) => id.endsWith('A')) && east.length === 4);
  const west = chargersAlong(mk(100, true), cs).map((c) => c.id);
  assert.ok(west.every((id) => id.endsWith('B')) && west.length === 4);
  // no usable name -> kept and flagged
  const u = chargersAlong(mk(100), [ch('Q', 50, 5, { name: 'Rest Area Q' })]);
  assert.equal(u[0].sideUncertain, true);
  assert.equal(u[0].side, 'uncertain');
});

test('toll: non-rest-area charger on a toll segment is offToll with >=15 min detour; suggest avoids it', () => {
  const route = mk(450);
  const gas = ch('gas', 200, 20, { restArea: false, name: 'PLN ULP' });
  const rest = ch('rest', 205, 60, { name: 'Rest Area KM 5 A' });
  const cs = chargersAlong(route, [gas, rest]);
  const g = cs.find((c) => c.id === 'gas'), r = cs.find((c) => c.id === 'rest');
  assert.equal(g.offToll, true);
  assert.ok(g.detourMin >= 15);
  assert.equal(r.offToll, false);
  const p = suggest({ route, candidates: [{ ...g, alongKm: 150 }, { ...r, alongKm: 160 }, { ...g, id: 'g2', alongKm: 300 }, { ...r, id: 'r2', alongKm: 310 }], car: CHERY_Q, startSoc: 0.9 });
  assert.ok(p.feasible);
  assert.ok(p.stops.every((s) => !s.id.startsWith('g')));
});

test('rest area more than 0.5 km from the route is dropped', () => {
  assert.equal(chargersAlong(mk(100), [ch('far', 50, 2000)]).length, 0);
});

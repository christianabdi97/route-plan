// Run with: NODE_USE_ENV_PROXY=1 ORS_KEY_FILE=~/.ors_key node scripts/try_trip.mjs
// (NODE_USE_ENV_PROXY=1 is only needed behind an HTTPS proxy; Node's fetch ignores it otherwise.)
import { readFileSync } from 'node:fs';
import { fetchRoutes } from '../js/routing.js';
import { chargersAlong } from '../js/corridor.js';
import { suggest, evaluate } from '../js/planner.js';
import { CHERY_Q } from '../js/car.js';

const key = readFileSync(process.env.ORS_KEY_FILE, 'utf8').trim();
const raw = JSON.parse(readFileSync(new URL('../data/chargers.json', import.meta.url), 'utf8'));
const chargers = Array.isArray(raw) ? raw : raw.chargers;
const h = (m) => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}`;
const pct = (x) => `${Math.round(x * 100)}%`;
const fmt = (p) => p.feasible
  ? `  stops=${p.stops.length} total=${h(p.totalMin)} charge=${Math.round(p.chargeMin)}min arrive=${pct(p.arriveSoc)}\n` +
    p.stops.map((s) => `   km${Math.round(s.alongKm)} ${s.name.slice(0, 28)} ${s.kw}kW ${pct(s.arriveSoc)}->${pct(s.departSoc)} ${Math.round(s.chargeMin)}m`).join('\n')
  : `  INFEASIBLE: ${p.reason}`;

const routes = await fetchRoutes({ from: [106.8228, -6.2088], to: [110.4203, -6.9667], key, fetch });
for (const r of routes) {
  const cands = chargersAlong(r, chargers);
  const opts = { route: r, candidates: cands, car: CHERY_Q, startSoc: 0.9 };
  console.log(`${r.label}: ${r.km.toFixed(0)} km, drive ${h(r.driveMin)}, toll ${r.tollKm.toFixed(0)} km, candidates ${cands.length}`);
  const s = suggest(opts);
  console.log(fmt(s));
  if (s.feasible) {
    const e = evaluate(opts, s.stops.map((x) => x.id));
    console.log(` evaluate(picks): feasible=${e.feasible} total=${h(e.totalMin)} arrive=${pct(e.arriveSoc)} warnings=${e.warnings.length}`);
  }
}

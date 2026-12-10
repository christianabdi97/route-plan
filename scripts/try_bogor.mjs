// NODE_USE_ENV_PROXY=1 ORS_KEY_FILE=~/.ors_key node scripts/try_bogor.mjs
import { readFileSync } from 'node:fs';
import { fetchRoutes } from '../js/routing.js';
import { chargersAlong } from '../js/corridor.js';

const key = readFileSync(process.env.ORS_KEY_FILE, 'utf8').trim();
const raw = JSON.parse(readFileSync(new URL('../data/chargers.json', import.meta.url), 'utf8'));
const chargers = Array.isArray(raw) ? raw : raw.chargers;
const g = await fetch('https://api.heigit.org/pelias/v1/autocomplete?text=' + encodeURIComponent('Novotel Bogor') + '&boundary.country=ID&size=1', { headers: { Authorization: key } });
if (!g.ok) throw new Error('geocode ' + g.status);
const f = (await g.json()).features?.[0];
const bogor = f.geometry.coordinates;
console.log('Geocoded:', f.properties.label, bogor.map((x) => +x.toFixed(4)).join(','));
const sudirman = [106.8228, -6.2088];
for (const [a, b, name] of [[sudirman, bogor, 'Sudirman -> Bogor'], [bogor, sudirman, 'Bogor -> Sudirman']]) {
  const routes = await fetchRoutes({ from: a, to: b, key, fetch });
  const r = routes[0];
  const cs = chargersAlong(r, chargers);
  console.log(`${name}: ${r.km.toFixed(0)} km toll ${r.tollKm.toFixed(0)} km, ${cs.length} candidates`);
  for (const c of cs.filter((c) => c.restArea || c.offToll || c.sideUncertain)) console.log(`  km${c.alongKm.toFixed(0)} ${c.name.slice(0, 34)} side=${c.side} offToll=${c.offToll} off=${Math.round(c.offKm * 1000)}m`);
}

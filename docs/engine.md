# Phase 1 spec: planner engine and routing (binding)

All code is plain ES modules in `js/`, with no build step and no dependencies. It runs in the browser and in Node 22. Tests run with `node --test` (not `node --test tests/`, which fails on Node 22). No UI in this phase.

## Files and ownership
| File | Exports |
|---|---|
| `js/car.js` | `CHERY_Q`, `chargeMinutes(car, fromSoc, toSoc, stationKw)`, `kwhPerKm(car, speedKmh)` |
| `js/geo.js` | `haversineKm`, `pointToPolylineKm(pt, line)` → `{distKm, alongKm}`, `simplify(line, tolKm)` |
| `js/energy.js` | `routeProfile(route, car)` → cumulative arrays `{km[], kwh[], min[]}` sampled per route vertex |
| `js/corridor.js` | `chargersAlong(route, chargers, {maxOffKm:3, dcOnly:true, minKw:0})` → sorted by `alongKm`, each with `{...charger, alongKm, offKm, detourMin, onToll, offToll, side, sideUncertain?}`. Rest areas on the opposite carriageway are dropped; non-rest-area chargers on a toll segment are `offToll` with a detour of at least 15 min. Also exports `parseKmName`. |
| `js/planner.js` | `suggest(opts)`, `evaluate(opts, pickedIds)` (duplicate ids are ignored), `backupFor(stop, candidates, plan, opts?)` |
| `js/routing.js` | `fetchRoutes({from, to, via, key, fetch})` → up to 2 routes: `fastest` and `noToll` (drop noToll if it is within 3% of fastest's distance) |
| `js/maps.js` | `googleMapsUrl(origin, dest, stops)` |

Coordinates are `[lon, lat]` (GeoJSON order) internally. SoC values are fractions 0–1 in code and shown as % in the UI.

## Car model (Chery Q, editable later in Settings)
- `usableKwh` = 41 (out of 42.7 kWh nominal).
- `dcMaxKw` = 85, `acMaxKw` = 11 (assumption), `connectorDc` = 'CCS2'.
- **DC charge curve** (kW by SoC band): 0–30% 80, 30–50% 85, 50–70% 75, 70–80% 55, 80–90% 30, 90–100% 12.
  - Effective kW = min(curve, stationKw).
  - This must give 30→80% ≈ 16–18 min on a station of 85 kW or more. A test checks it.
  - Add a fixed 2 min to every stop for plug-in and handshake.
- **Consumption:** `kwhPerKm(v)` = 0.1275 + 2.75e-6·v², which gives 0.13 at 30 km/h and 0.155 at 100 km/h. Multiply by `consumptionFactor` (default 1.0; the user setting scales this).
- **Elevation:** climbing costs m·g·Δh / 0.9, and descending regains 60% of m·g·Δh. Mass is 1,550 kg.
- **Speed per segment:** take it from the ORS steps (step distance ÷ duration), mapped to vertices through each step's `way_points`. Clamp to 15–110 km/h.

## Routing (OpenRouteService, new host)
- POST `https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson`, with header `Authorization: <key>`.
- Body: `{coordinates, elevation:true, extra_info:["tollways"], instructions:true}`. For the no-toll route, add `options:{avoid_features:["tollways"]}`.
- `via`: an optional `[lon,lat]` inserted between start and end.
- Hosted ORS refuses `alternative_routes` above 100 km. Do NOT use it.
- Normalise each route to `{id, label, line:[[lon,lat,ele]], km, driveMin, tollKm, tollSegs, steps}`. `tollSegs` is `[[fromVertex, toVertex], ...]` for toll stretches. Labels are "Toll roads" and "No toll".
- `fetch` is injected so tests can mock it. Never log the key.

## Planner
`opts = {route, candidates (from chargersAlong), car, startSoc, minChargerSoc=0.15, minArrivalSoc=0.20, maxChargeSoc=0.9, preferKw=50}`.

### `suggest(opts)`
- Minimise total time = drive + detours + charging + 2 min per stop.
- Use DP over candidates in `alongKm` order. The state is (candidate, departure SoC), with SoC discretised to 5% steps.
- Hard constraints:
  - Never arrive anywhere below `minChargerSoc`.
  - Arrive at the destination with at least `minArrivalSoc`.
  - Every stop adds a hidden `stopPenaltyMin` (10 min in `CHERY_Q`) in `suggest` only; it is never displayed.
- Never charge above `maxChargeSoc`.
- Candidates under `preferKw` are used only if there is no feasible plan without them.
- Returns `{feasible, stops:[{id, name, alongKm, arriveSoc, departSoc, chargeMin, etaMin, departMin, kw}], arriveSoc, totalMin, chargeMin, km}`.
- If there is no feasible plan, return `feasible:false` with `reason` and the `alongKm` where the battery would fall below the minimum.

### `evaluate(opts, pickedIds)`
- The user's picks are fixed and in order. **Never add a stop.**
- At each picked stop, choose the charge-to level that minimises total time while keeping the rest of the trip feasible. If that is impossible, charge to `maxChargeSoc` and flag it.
- Returns the same shape as `suggest`, plus:
  - `warnings[]`, for example "You'd reach KM 260B with 9%", or "Add a stop before km 312".
  - `perCandidate[]`: for every candidate, the SoC you would arrive with there given the picks before it. The Stations screen uses this; candidates below `minChargerSoc` are marked `reachable:false`.

### `backupFor(stop, ...)`
- Returns the nearest other DC CCS2 candidate, within 40 km before or after the stop, that is reachable and keeps the rest of the plan feasible.

## Maps handoff
`https://www.google.com/maps/dir/?api=1&origin=lat,lon&destination=lat,lon&waypoints=lat,lon|lat,lon&travelmode=driving`. Use at most 9 waypoints, encoded with `encodeURIComponent`.

## Tests (must pass)
- `car`: 30→80% on 100 kW takes 16–18 min. On 50 kW it takes longer.
- `geo`: a known point-to-polyline case, and a haversine Jakarta–Semarang distance of about 400 km as the crow flies.
- `corridor`: a synthetic straight route with 5 chargers. Correct filtering by 3 km and correct order.
- `planner`:
  - synthetic 450 km flat route at 90 km/h, start at 90% → feasible with 1–2 stops, arrival ≥ 20%
  - start at 20% with no chargers → infeasible with a reason
  - `evaluate` with a bad pick → warning, and no added stops
  - `perCandidate` marks unreachable ones
- `routing`: a mocked fetch returns two routes; noToll is dropped when it is near-identical; the key is not in thrown error messages.
- `maps`: URL format.

## Real-route smoke script
`scripts/try_trip.mjs`:
- Reads the key from the file named in env `ORS_KEY_FILE`.
- Loads `data/chargers.json`, fetches Jakarta (−6.2088, 106.8228) → Semarang (−6.9667, 110.4203).
- Prints, for both routes: km, drive time, candidate count, the suggested plan, and an `evaluate` of the user picking the 2 suggested stops.
- Output is plain text, under 40 lines.

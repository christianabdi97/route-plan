# AGENTS.md (route-plan)

**What:** personal EV trip planner (Chery Q) as a static PWA. Plain ES modules, no build step, no dependencies. Runs in the browser and Node 22. Hosted on GitHub Pages under `/route-plan/`.

## Rules
- **Confirm with Chris before building, updating or pushing.** Do not commit or push unprompted.
- **This repo is PUBLIC.** Never commit personal data (home/work addresses, saved places, trips), API keys, tokens or `.env`. The ORS key lives only in the user's browser localStorage and in a local key file for scripts (`*.key` is gitignored).
- Record every change in `docs/CHANGELOG.md` (under "Unreleased" until released).
- Bump `CACHE` in `sw.js` whenever shipped files change; add new shipped files to `PRECACHE`.
- Escape any data interpolated into `innerHTML` (charger names, notes, trips) with `esc()` from `js/esc.js`.
- Live announcements go to the `#status` region, not `<main>`. Do not cache map tiles.
- No personal trip scripts in `scripts/`.
- No visual redesign or feature removal without asking.

## File map
- `js/car.js`, `geo.js`, `energy.js`, `corridor.js`, `planner.js`, `routing.js`, `maps.js`: engine (see `docs/engine.md`). `[lon, lat]` order, SoC as 0–1 fractions.
- `js/esc.js`: shared HTML escape.
- `js/geocode.js`: place search and "lat, lon" / Maps-link parsing.
- `js/store.js`: localStorage (`rp.` prefix, memory fallback), chargers loader.
- `js/app.js`: hash router. `js/ui/*.js`: one module per screen (see `docs/ui.md`).
- `sw.js`: service worker (network-first with 4 s timeout, precache, runtime cache for CDN hosts only; never tiles). `data/chargers.json`: charger data (see `data/ATTRIBUTION.md`).
- `tests/*.test.mjs`: tests. `scripts/`: smoke scripts and the charger data builder.

## Test
`npm test` (= `node --test`). Do not use `node --test tests/` on Node 22.

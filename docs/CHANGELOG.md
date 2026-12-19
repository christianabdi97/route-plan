# Changelog

## Unreleased

## 2026-12-19
- Removed `scripts/try_bogor.mjs` (personal trip detail in a public repo).
- Offline: the service worker now runtime-caches CDN files (Leaflet, MapLibre, fonts; opaque responses kept) so the shell and map library load offline. Map tiles and the routing API are not cached. The map shows "Offline: map tiles are not available." when offline.
- Service worker network-first now times out after 4 s and falls back to the cache.
- Accessibility: `<main>` no longer has `aria-live`; a small `#status` region announces the screen name.
- `esc()` also escapes `'`; one shared `js/esc.js` replaces four copies.
- Service worker cache bumped to `rp-v7`.
- Tests: added `tests/hardening.test.mjs`.
- Fix: `evaluate` no longer creates duplicate stops when the same charger id is picked twice.
- Fix: `fetchRoutes` error scrubbing no longer garbles messages when the key is empty.
- Fix: `store` list/map reads are type-checked, so corrupt saved data (trips, notes, reports, settings) cannot throw in `saveTrip`, `deleteTrip`, `setNote` or `report`.
- Chore: removed dead code in `planner.js` (`|| true`, unused counter).
- Service worker cache bumped to `rp-v6`.
- Tests: added `tests/gaps.test.mjs` (duplicate picks, empty key, geocode parsing, store, maps thinning, no-stop trips).
- Docs: added `AGENTS.md`; fixed drift in README, `docs/engine.md` (tollSegs, corridor fields, stop penalty) and `docs/ui.md` (service worker, geocode path).

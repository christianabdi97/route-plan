# Phase 2 spec: web app UI (binding)

The app is a static single-page app served by GitHub Pages at `/route-plan/`, so **all paths must be relative**. It uses plain ES modules, has no build step, and adds no npm dependencies. The engine in `js/*.js` is done. Import it and don't change it; report anything you need from it instead.

Approved mockups (layout, copy and style source): https://claude.ai/artifact/YPASpTVvqJCwiNfs5TjpBW. The flow is Where to? → Choose a route → Pick charging stops → Trip plan, plus a charger detail sheet.

## Look (minimal, from the mockups)
- **Font:** Inter (Google Fonts), with system-ui as fallback. Use weights 300, 400, 500 and 600 only.
- **Tokens** (`app.css`, `:root` light; `@media (prefers-color-scheme: dark)` plus `[data-theme]` overrides):

  | Token | Light | Dark |
  |---|---|---|
  | `--bg` | #FFFFFF | #0B0B0C |
  | `--ink` | #111111 | #F2F2F2 |
  | `--sub` | #6B6B6B | #8C8C8C |
  | `--line` | #EAEAEA | #242426 |
  | `--accent` | #1F6FEB | #6EA8FE |
  | `--map` | #F3F3F1 | — |

- **Layout:** 24px side padding. h1 is 28–30px/600 with -0.02em tracking. Rows are separated by 1px `--line` borders: no cards, shadows or gradients. Big numbers are 24–56px weight 300.
- **Buttons:** primary is 54px tall, 12px radius, `--ink` background with `--bg` text. Secondary is the same with a 1px `--line` border. Tap targets are at least 44px.
- **Accent:** used only for charging stops, "Change" links and checked boxes.
- **Responsive:** max content width 480px, centred. It must work from 360px wide. Respect safe-area insets and `prefers-reduced-motion`.
- **Icons:** inline stroke SVG at 1.5px. No emoji.

## Structure and ownership
**Agent A (Sonnet) owns:**
- `index.html`
- `app.css`
- `js/app.js` (hash router and app state)
- `js/ui/map.js`
- `js/ui/plan.js`, `js/ui/routes.js`, `js/ui/stops.js`, `js/ui/trip.js`
- `js/geocode.js`

**Agent B (Haiku) owns:**
- `js/store.js`
- `js/ui/settings.js`, `js/ui/charger.js`, `js/ui/saved.js`
- `manifest.webmanifest`
- `sw.js`
- `icons/` (SVG plus 192 and 512 PNG, a simple bolt or route mark, black on white)

**Rules:**
- Never edit a file another agent owns.
- Every screen module exports `render(el, ctx)`. `el` is the `#view` element. `ctx = {go(hash), store, state}`.
- Routes: `#plan` (default), `#routes`, `#stops`, `#trip`, `#charger/<id>`, `#settings`, `#saved`.
- The router re-renders on `hashchange`. Back arrows use `history.back()`, or `go()` to the previous step when there is no history.

## `js/store.js` (B) — exact API
Everything lives in localStorage with the `rp.` prefix. Every access is wrapped in try/catch and falls back to memory.
- `getSettings()` returns `{orsKey:'', usableKwh:41, consumptionFactor:1, minChargerSoc:0.15, minArrivalSoc:0.20, theme:'auto'}`.
- `setSettings(patch)`
- `getNote(id)` returns `{text, date}|null`; `setNote(id, text)`
- `isFav(id)`, `toggleFav(id)`
- `report(id, kind)`, where kind is `'broken'|'busy'`. `isReported(id)` is true for 24h.
- `listTrips()`, `saveTrip(trip)`, `deleteTrip(id)`. A saved trip is `{id, savedAt, from, to, via, routeId, picks, startSoc}`.
- `loadChargers()` fetches `data/chargers.json` once and caches it in memory.

## App state (A, in memory, `ctx.state`)
`{from:{lat,lon,label}, to, via, startSoc:0.9, routes:[], routeId, candidates:[], picks:[ids], plan}`.

## Screens (A)
1. **#plan "Where to?"**
   - From: "Current location" (`navigator.geolocation`; on error, let the user search instead).
   - To: a search field using `js/geocode.js`.
   - Battery-now slider (5% steps).
   - Rows: minimum at chargers and minimum on arrival (read from settings, editable).
   - Primary button "Plan trip".
   - If there is no ORS key, show one line: "Add your routing key in Settings", linking to `#settings`.
   - The top bar has the "EV Trip" text and an icon that opens Settings, plus a "Saved" link.
2. **#routes "Choose a route"**
   - A map (top ~45%) with all routes. The selected route is drawn in `--ink` at 4px, the others in grey.
   - A bottom sheet with a radio list. Each row shows label, total time including suggested charging (`suggest()` per route), km, toll km, "N charging stops", and the fast-charger count along it.
   - "Add a place to pass through" (a geocode search that sets `via` and refetches).
   - Primary button "Use this route".
3. **#stops "Pick charging stops"**
   - All `chargersAlong` candidates in order, from `corridor.js` with `dcOnly`.
   - Each row: checkbox, "km", name, "kW · CCS2 · suggested/favourite", and on the right "arrive N%" from `evaluate().perCandidate`.
   - Suggested stops come pre-ticked from `suggest()`.
   - Unreachable rows are greyed out and disabled ("Below 15%"). Reported chargers are dimmed with a "Reported busy" or "Reported broken" label.
   - A sticky footer shows "N stops · total" and "Arrive <dest> N%", plus the "Show trip plan" button. Warnings from `evaluate` appear in the footer in `--sub`.
   - A "Map" link toggles a map view of the same candidates (tap a pin to tick it).
   - The planner must recompute in under 100ms on each tick.
4. **#trip "Trip plan"**
   - Title "From → To".
   - Stats: Total / Charging / On arrival.
   - Timeline as in the mockup: time column (real clock times from now), a dot (accent for stops) and a rail. Each stop shows "arrive → charge to · min", "kW · backup <name>", and a "Change" link to `#stops`. Tapping a stop name opens `#charger/<id>`.
   - Buttons: "Re-plan" (asks the current battery % and uses GPS as the new start, then shows `#stops`), "Open in Google Maps" (from `maps.js`), and "Save".
5. **Map (`js/ui/map.js`)**
   - Leaflet 1.9.4 from cdnjs, using CARTO light/dark basemaps (`https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png` and `dark_all`) with the required attribution.
   - Draw pins as SVG `divIcon`s: filled accent = picked/suggested stop; ring = available DC candidate; dashed grey = unusable.
   - Export `createMap(el)`, `showRoutes(routes, selectedId)`, `showChargers(list, {picked})`, `onPinTap(cb)`.

## Screens (B)
- **#charger/<id>** (detail sheet): name; operator · area · hours; three stats (max kW / connectors / price per kWh); "Your note" (editable inline, saved with the date); "If it's broken or busy" (2 nearest alternatives along the route when a trip is active); buttons "Report" (choose broken or busy) and "Navigate here" (Google Maps to this charger); a favourite toggle; "Data: Open Charge Map, verified <date>".
- **#settings:**
  - OpenRouteService key (a password field with show/hide, and a "Test" button that calls a tiny geocode).
  - Usable battery kWh, consumption factor (0.8–1.3, shown as "Highway use ≈ N kWh/100 km"), minimum at chargers, minimum on arrival, theme (Auto/Light/Dark).
  - "Clear saved data".
  - An about line with data attribution from `data/ATTRIBUTION.md`.
- **#saved:** a list of saved trips (From → To, date, stops). Tapping one restores it into state and goes to `#trip` (it re-runs routing). Swipe or long-press is not needed; just a "Delete" text button.
- **PWA:**
  - `manifest.webmanifest`: name "EV Trip", start_url "./", display standalone, theme colours.
  - `sw.js`: precache the app shell plus `data/chargers.json`; same-origin GETs are network-first (4 s timeout, then cache; only OK basic responses are cached); CDN hosts (Leaflet, MapLibre, fonts) are runtime-cached too, opaque responses allowed; the ORS API and map tiles are never intercepted or cached. Bump `CACHE` in `sw.js` whenever shipped files change.
  - Register it from `index.html`. A owns that file, so B gives A the one-line snippet, or A adds `navigator.serviceWorker.register('sw.js')`.

## Geocode (`js/geocode.js`, A)
- Search with `GET https://api.heigit.org/pelias/v1/autocomplete?text=…&boundary.country=ID&size=6` and an `Authorization` header. The older `/openrouteservice/geocode/...` path returns 404 on this host; this Pelias path is the verified one.
- Debounce 300ms. Results show label and region.
- Also accept a typed "lat, lon" or a pasted Google Maps link containing `@lat,lon` or `q=lat,lon`.

## Done checklist
- The whole flow works on a 390×844 viewport in light and dark mode with a real key: Jakarta → Semarang shows two routes; the Stops screen ticks the suggestions; ticking and unticking updates arrival %; the Trip screen shows times; the Maps link opens with the stops.
- There are no console errors. Keys appear only in localStorage, never in code, URLs or logs.
- `node --test` still passes.
- Files are relative-path safe for `/route-plan/`.

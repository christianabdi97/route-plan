# route-plan
Personal EV long-trip planner (static PWA, no build step). Public repo: no personal data or keys in here.

- Docs: `docs/engine.md` (planner/routing spec), `docs/ui.md` (screens), `docs/CHANGELOG.md`.
- For AI sessions: read `AGENTS.md` first.

## Tests

`npm test` (same as `node --test`). Note: `node --test tests/` fails on Node 22.

Smoke script (needs your own ORS key in a file outside the repo): `NODE_USE_ENV_PROXY=1 ORS_KEY_FILE=$HOME/.ors_key node scripts/try_trip.mjs`

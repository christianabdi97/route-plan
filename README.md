# route-plan
Personal EV long-trip planner web app

## Tests

`node --test` (or `npm test`). Note: `node --test tests/` fails on Node 22.

Smoke script: `NODE_USE_ENV_PROXY=1 ORS_KEY_FILE=$HOME/.ors_key node scripts/try_trip.mjs`

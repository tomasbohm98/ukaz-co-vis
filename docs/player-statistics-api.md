# Player statistics API

The Worker exposes read-only, privacy-safe player statistics backed by D1.

## Endpoints
- `GET /api/leaderboard?limit=20` — public ranking (1–100 entries).
- `GET /api/players/:uuid/stats` — aggregate totals and category breakdown.
- `GET /api/players/:uuid/history?limit=20&offset=0` — paginated match history.
- `GET /api/players/:uuid/rivalries` — head-to-head record against other persistent profiles.

Only public display names and game statistics are returned. Identity bearer tokens,
room tokens, answer keys, and private credentials are never exposed by these routes.

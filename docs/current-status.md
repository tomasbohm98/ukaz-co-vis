# Current status

Last reviewed: 2026-11-06

## Firebase retirement status

- Firebase SDK/configuration have been removed from the active frontend file `frontend/legacy/index.html`.
- The active frontend is **not yet independent of the old database programming model**: 55 `db.ref()` expressions remain across the active game UI and it still loads `frontend/legacy/cloudflare-db-client.js`.
- A new explicit API client exists at `frontend/legacy/cloudflare-api.js`; it provides identity, persistent profiles, room state polling and named methods for gameplay actions, statistics and leaderboards. The active HTML now loads it through the `__CLOUDFLARE_API_URL__` deployment placeholder.
- Player-statistics reads and the quiz Hall of Fame now use the D1 statistics API. Player reactions have been moved to a validated Durable Object room action.
- `worker/stats.js` supplies `/api/stats/me` and `/api/stats/leaderboard`; the new `/api/profile/me` endpoint persists the chosen display name against the anonymous identity.
- D1 migration `0004_extended_player_stats.sql` adds durable counters for correct answers, rounds and blind-map records. The Worker now tracks per-game blind-map points/hits and completion persistence updates the extended totals. Legacy sabotage counters still need a source in the authoritative game engine.
- `frontend/legacy/cloudflare-db-client.js` and `worker/legacy-worker.js` are transitional compatibility components, not the final architecture.
- The historical original HTML under `backups/original-game/` intentionally retains the old Firebase implementation as a recovery artifact. It must never be deployed.
- The Firebase statistics importer and transitional staging deploy script have been disabled. Their previous versions are archived under `backups/legacy/`.
- No production deployment, Firebase data import, Firebase configuration change, or source-data deletion has been performed.

## Target architecture

- Cloudflare Worker: explicit domain API and authoritative game rules.
- Durable Objects: live room state, player membership, mode state and synchronization.
- D1: persistent identities, profiles, results, statistics, rivalries, achievements and custom questions.
- Frontend: explicit API client only; no Firebase SDK, no `db.ref()`, and no generic realtime-database compatibility layer in the final release.

## Remaining work

1. Replace the remaining 55 frontend `db.ref()` expressions with explicit API methods and domain commands; wire the new Worker URL placeholder into the staging build. The explicit client now exposes named room actions, but the recovered HTML still calls the temporary bridge.
2. Complete server-authoritative actions and state synchronization for every game mode and feature.
3. Complete and reconcile D1 migrations with the actual profile/statistics/custom-question modules, including the remaining legacy counters and custom-question lifecycle.
4. Implement a direct, safe historical data importer to D1 with backup, dry-run, validation and idempotency.
5. Complete integration testing across multiple clients, reconnects, timers, all modes and TV display.
6. Only after approval, deploy the verified release and perform the production cutover.

Tests are intentionally deferred until the integrated migration is ready, per project instruction. The latest code changes have not been tested. Recent untested additions include named room API methods, safe mode-specific state fields, persistent profiles and extended D1 statistics. The legacy compatibility client remains temporarily required by the unconverted game UI; do not delete it until every caller has been migrated.
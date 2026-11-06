# Current status

Last reviewed: 2026-11-06

## Firebase retirement status

- Firebase SDK/configuration have been removed from the active frontend file `frontend/legacy/index.html`.
- The active frontend is **not yet independent of the old database programming model**: 55 `db.ref()` expressions remain across the active game UI and it still loads `frontend/legacy/cloudflare-db-client.js`.
- A new explicit API client exists at `frontend/legacy/cloudflare-api.js`; it provides identity, room, state polling, action, statistics and leaderboard methods. The active HTML now loads it through the `__CLOUDFLARE_API_URL__` deployment placeholder.
- Player-statistics reads and the quiz Hall of Fame now use the D1 statistics API. Player reactions have been moved to a validated Durable Object room action.
- `worker/stats.js` now supplies `/api/stats/me` and `/api/stats/leaderboard`, fixing the missing module imported by the Worker. The current D1 statistics model does not yet contain all legacy counters (for example map records, correct-answer totals and sabotage counts).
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

1. Replace the remaining 55 frontend `db.ref()` expressions with explicit API methods and domain commands; wire the new Worker URL placeholder into the staging build.
2. Complete server-authoritative actions and state synchronization for every game mode and feature.
3. Complete and reconcile D1 migrations with the actual profile/statistics/custom-question modules.
4. Implement a direct, safe historical data importer to D1 with backup, dry-run, validation and idempotency.
5. Complete integration testing across multiple clients, reconnects, timers, all modes and TV display.
6. Only after approval, deploy the verified release and perform the production cutover.

Tests are intentionally deferred until the integrated migration is ready, per project instruction. The latest code changes have not been tested. The legacy compatibility client remains temporarily required by the unconverted game UI; do not delete it until every caller has been migrated.
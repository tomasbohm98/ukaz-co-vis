# Current status

Last reviewed: 2026-11-06

## Firebase retirement status

- Firebase SDK/configuration have been removed from the active frontend file `frontend/legacy/index.html`.
- The active frontend is **not yet independent of the old database programming model**: it still contains many `db.ref()` calls and loads `frontend/legacy/cloudflare-db-client.js`.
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

1. Replace all frontend `db.ref()` operations with explicit API methods and domain commands.
2. Complete server-authoritative actions and state synchronization for every game mode and feature.
3. Complete and reconcile D1 migrations with the actual profile/statistics/custom-question modules.
4. Implement a direct, safe historical data importer to D1 with backup, dry-run, validation and idempotency.
5. Complete integration testing across multiple clients, reconnects, timers, all modes and TV display.
6. Only after approval, deploy the verified release and perform the production cutover.

Tests are intentionally deferred until the integrated migration is ready, per project instruction.
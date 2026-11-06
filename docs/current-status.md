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

## Migration work started 2026-11-06

- Created isolated branch `migration/full-cloudflare-cutover-2026-11-06` from `feature/persistent-player-identity`; no production branch or live deployment was changed.
- Fixed two incorrect D1 completion-ledger SQL parameter references in `worker/results.js`. The previous statements could fail to apply rivalry/statistics updates correctly.
- Added `tests/results.test.mjs` to verify the completion event ID is bound to the intended SQL parameter in both statements.
- Added `.github/workflows/migration-checks.yml`. GitHub Actions run 42176118265 completed successfully: Worker/module syntax, authoritative game tests, D1 persistence regression test and identity tests all passed.
- Draft PR #3: https://github.com/tomasbohm98/ukaz-co-vis/pull/3 (targets the identity branch, not production/main).

## Verified blockers — still not a complete migration

- The original frontend still depends on `cloudflare-db-client.js` and its generic Firebase-like `db.ref()` abstraction. It contains client-authoritative game state and local scoring. Replacing the bridge with the current API without migrating those game flows would break the application or leave exploitable client authority.
- The Worker currently has only partial implementations of the original game rules and five basic modes. It is not yet a complete replacement for the original game.
- Production `worker/wrangler.toml` has no D1 binding. The staging config still contains the literal `CREATE_D1_DATABASE_FIRST`; no live D1 database ID is configured in the repository.
- No live Cloudflare account/resource inspection, Worker deployment, D1 migration execution, Firebase export/import, or Firebase deletion has been performed.
- Existing CI tests use a Durable Object test double; they do not prove Cloudflare production runtime behavior or multi-device browser behavior.
- The old Firebase-backed data export is required to preserve historical player statistics. No export has been imported.

Do not remove the compatibility client, Firebase project/data, or legacy recovery source until the full frontend/domain API migration, D1 import reconciliation, Cloudflare runtime tests and rollback checks are complete.

## Další migrační práce — 2026-11-06

- Připraven `scripts/firebase-d1-import.mjs`: převádí export `playerStats` přímo do SQL pro D1 (profily, agregované statistiky, kategorie, rivality a placeholder profily pro protivníky bez vlastního profilu). Vytváří checksum a import ledger; stejný export nelze započítat dvakrát. Skript nic neposílá do Firebase ani Cloudflare.
- Přidány testy mapování a integrační test, který spouští vygenerované SQL proti všem čtyřem skutečným SQL migracím v SQLite.
- Opraveno ukládání `total_sabotages_used` při dokončení hry. Počet sabotážních akcí se nyní přenáší z Durable Object do D1.
- Server nyní odmítá sabotáž bez serverově získaného nabití, nedovolí zaměřit sebe nebo odpojeného hráče, kontroluje cílové kolo a spotřebuje nabití. Aktivace Power Play spotřebuje celé nabití.
- Přidány regresní testy těchto pravidel.
- CI pro revizi `6e88e01c` prošlo: Worker syntax, herní testy, D1 completion, identity, Firebase→D1 importer a vykonání importního SQL proti D1 schématu v SQLite. Běhy: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42179278010

Tato práce stále neodstraňuje starý kompatibilní `db.ref()` klient ani nedokazuje kompletní migraci původního UI. Žádný skutečný Firebase export zatím nebyl dostupný, D1 nebylo vytvořeno ani nasazeno a Cloudflare produkční zdroje nebyly změněny.

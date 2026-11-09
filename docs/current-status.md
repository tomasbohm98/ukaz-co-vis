# Current status

Last reviewed: 2026-11-09

## Legacy backend retirement status

- The active frontend contains no Firebase SDK/configuration, no `db.ref()` calls and no generic database-compatibility client.
- The retired generic Realtime Database Worker (`worker/legacy-worker.js`), `LegacyDatabase` Durable Object, `LEGACY_DB` Wrangler binding, legacy staging config, compatibility tests and retired bridge deployment scripts have been deleted from this branch.
- Room creation/join and the classic quiz UI use the Worker room API. Runtime adapters disable the old classic-meta/classic-player writes; quiz state is read from Durable Object room state and start, answer, vote, reveal, pause/resume, skip, next, sabotage and rematch actions are sent to the Worker. Online blind map, drawing, anagram and bomb also use typed Worker actions. The core classic quiz is server-authoritative in code; full multi-device browser verification remains outstanding.
- `frontend/legacy/cloudflare-api.js` retains per-room authorization sessions and exposes explicit identity, profile, room, classic-session, statistics, custom-question CRUD and gameplay methods.
- The recovered UI now loads owned custom questions from D1, migrates its prior localStorage question set once when needed, and performs create/edit/delete/import through the authenticated custom-question API. localStorage remains a recovery/cache copy, not the source of truth.
- The primary `frontend/index.html` is a separate Cloudflare test client, not a complete replacement for the recovered legacy UI.
- The Worker has explicit APIs for identity, profiles, custom questions, statistics and Durable Object room actions. Its five room modes are quiz, blind map, drawing, anagram and bomb. Quiz rules now enforce category allowlists server-side, manual reveal resolves submitted answers before scoring, wrong answers reset the complete special-ability charge, and risk/Power Play actions are restricted to quiz mode.
- Blind Map solo and multiplayer now share the same Durable Object engine. The browser no longer contains the place bank or scoring engine; the Worker selects unique targets, validates coordinates, calculates points, enforces one guess per player/round and the timer, tracks missed rounds, and persists completed map statistics to D1. Coordinates and guesses remain hidden from other players until reveal. All legacy map categories remain in the Worker content bank. The Hall of Fame map tab now reads a D1-backed leaderboard ordered by best map score, hits and total map points.
- D1 completion persistence, identity handling and the one-way historical-statistics SQL importer have automated tests. The importer only converts a user-supplied export into SQL; it does not connect to Firebase or Cloudflare. It is intentionally retained until historical data import and reconciliation are complete.
- Historical original HTML and recovery snapshots under `backups/` and `recovery/` remain offline rollback artifacts only; they must never be deployed.
- The legacy classic game-end stats write is read-only: the UI shows saved D1 stats but does not persist client-reported scores. Completed-game statistics are persisted by the Worker from its authoritative room ledger.
- Historical profiles, statistics, achievements and game results will not be imported. The new production environment starts with zero player history; the Firebase export is retained only as an archive. No production Worker deployment or D1 schema migration has been performed yet.

## Target architecture

- Cloudflare Worker: explicit domain API and authoritative game rules.
- Durable Objects: live room state, player membership, mode state and synchronization.
- D1: persistent identities, profiles, results, statistics, rivalries, achievements and custom questions.
- Frontend/backend runtime: explicit Cloudflare domain APIs only; no Firebase SDK/configuration, no `db.ref()`, no generic realtime-database compatibility Worker or `LEGACY_DB` binding.

## Verified remaining work

1. Run full browser and multi-device E2E on the classic quiz: lobby, category vote, scoring, second chance, sabotage, risk points, freeze, duel, pause/resume, early end, rematch and completion persistence. The runtime adapter no longer sends classic-meta/classic-player writes.
2. Finish and validate original mode workflows. Blind Map, Drawing, Anagram and Bomb use server-authoritative actions, but still need complete multi-device UI verification. TV presentation still lacks a dedicated display-only screen; only a read-only display token/API helper exists.
3. Reconcile D1 schema, identity/profile/statistics modules and all original counters. The historical player-statistics export has not been imported.
4. The production Wrangler config now contains the D1 ID for `ukaz-co-vis`; the staging Wrangler config still has a deliberate placeholder and must be populated from the actual staging D1 database. A configured ID in Git does not prove that the live Worker has its D1 binding or that the database schema is applied. No Worker deployment has been verified.
5. Run real Cloudflare integration and multi-device browser tests, including reconnects, timers, role boundaries, hidden answers/prompts and all game modes.
6. Only after validation and explicit approval, deploy the verified release and perform the production cutover.

## Verified CI and production source

- Canonical production source branch: `main`. The complete Cloudflare release candidate was merged into `main` in commit `23ce690e2f89c2bbcb84d336fa3497e7c51e1861`; the source branch is now the single place for production changes.
- The old migration, feature and audit branches remain preserved for traceability. They are not configured as production release sources. Accepted game, security, persistence and leaderboard work is represented in the production tree; stale branches are not blindly copied over it.
- The production workflow now runs from `main`. It performs a read-only D1 migration preflight, syntax checks, frontend/API checks, authoritative game and security tests, persistence/identity/statistics tests, SQL tests and a Wrangler production dry-run. Actual deployment remains manually gated by the `DEPLOY` input.
- Full validation run `42674910477` completed successfully, including the read-only production D1 migration check and Wrangler dry-run. The deploy job was skipped as intended.
- The five-player end-to-end simulation is now part of CI. Its preceding migration-branch run also passed.
- The production Worker URL last returned `Hello World!` rather than the game API. The Worker has therefore not yet been verified live. The next release must deploy the application Worker, apply D1 migrations and pass `/api/health/ready` for both D1 and Durable Objects.
- The production D1 database is `ukaz-co-vis`. Its application schema was empty at the last direct check; migrations `0001`–`0004` remain to be applied. Do not import historical player data.
- Netlify is configured in `netlify.toml` to inject the production Worker URL during the frontend build.

## Release safety

- The production Worker deployment and D1 migrations are still pending. A passing CI run or Wrangler dry-run does not mean the live API is deployed.
- The release workflow first validates the candidate. The actual deploy job only runs when the manual input is exactly `DEPLOY`; it applies the four D1 migrations, deploys the Worker and checks health, API version, CORS and D1/Durable Object readiness.
- Cloudflare D1 migration apply automatically captures a backup before applying migrations. Keep the old Cloudflare databases and archived branches until the live API and all game modes have passed runtime verification.
- Historical player profiles, statistics, achievements and game results are intentionally not imported. New player history starts from zero. The Firebase export is archive-only.
- Historical original HTML and recovery snapshots under `backups/` and `recovery/` remain rollback artifacts only; they must never be deployed.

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
- No production deployment or historical statistics import has been performed. Firebase source data and archived recovery material have not been deleted.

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

## Verified CI and working branch

- Active migration branch: `migration/server-authoritative-engine-2026-11-07`. Second-pass audit PR #7 is merged at `ef18e18c5d3e994df4a4c0d1858b8dcabdfccbfd`.
- Merged audit-fix PR #6: https://github.com/tomasbohm98/ukaz-co-vis/pull/6. The merge commit is 14c58926dfa55495b9e6a24f4cfb182d1bafd3da; post-merge CI and staging verification are still required.
- The first audit-fix PR CI passed on commit 9264ea9648cc32cc76f81eb536872a7d3ef5f440: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42573754052. Second-pass audit and post-merge CI passed on `ef18e18c5d3e994df4a4c0d1858b8dcabdfccbfd`: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42582197257.
- PR #10 (merged) adds a read-only `/api/health/ready` check for D1 schema and Durable Object availability plus a Windows PowerShell API/CORS preflight. CI runs #301 and #302 passed: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42649881029 and https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42649973262. The endpoint is merged to this working branch but has not been deployed or live-tested.
- PR #11 (merged) extends readiness checks to require `player_identities`; CI run #305 passed: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42652778598.
- PR #12 (merged) records successful Anagram and Drawing results/rewards in the D1 game ledger and fixes winner-state reset; CI run #308 passed: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42653145050.
- PR #14 (merged) hardens game-mode security: stale moderator presence no longer silently transfers host privileges; numeric gameplay inputs require actual JSON numbers; regression tests cover Drawing/Anagram attempts and private prompts, display-token read-only access, Bomb deadlines/handoff, Blind Map privacy and stale-host recovery. CI run #312 passed: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42654633486. Post-merge migration CI run #313 passed: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42654735005.
- The game-mode security audit is documented in `docs/security-audit-game-modes-2026-11-09.md`. Production read-only D1 preflight and Wrangler dry-run passed in run #7: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42654735030. This did not apply migrations or deploy the Worker.
- Regression coverage includes server-side sabotage charge consumption, Power Play consumption, blind-map reveal synchronization, manual quiz reveal scoring, ability-charge reset after a wrong answer, quiz-only risk/power actions and Worker-enforced category selection.
- CI requires zero Firebase SDK/configuration references and zero `db.ref()` calls in the recovered UI. It syntax-checks the primary and recovered frontends and tests API URL normalization, per-room authorization, custom-question CRUD, classic room actions and the one-way D1 importer. The obsolete compatibility Worker is no longer built or tested.

## Release safety

- Production `main`, Firebase data/configuration and live Cloudflare resources have not been changed.
- No Firebase service is used by the active runtime. Retain the offline export importer and archived recovery sources until D1 import reconciliation, Cloudflare runtime tests and rollback checks are complete. Do not delete the source Firebase project/data before that reconciliation.
- The presence of D1 SQL migrations or passing SQLite tests does not prove that a live D1 database is provisioned or bound to the Worker.

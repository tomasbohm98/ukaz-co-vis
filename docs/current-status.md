# Current status

Last reviewed: 2026-11-09

## Legacy backend retirement status

- The active frontend contains no Firebase SDK/configuration, no `db.ref()` calls and no generic database-compatibility client.
- The retired generic Realtime Database Worker (`worker/legacy-worker.js`), `LegacyDatabase` Durable Object, `LEGACY_DB` Wrangler binding, legacy staging config, compatibility tests and retired bridge deployment scripts have been deleted from this branch.
- Room creation/join use the Worker room API and six-character Durable Object room codes. The online blind-map UI now uses native blind_map start/guess/next actions and server-held coordinates; it no longer writes classic metadata. The classic quiz UI still contains legacy metadata/player-state orchestration and is not yet release-ready.
- `frontend/legacy/cloudflare-api.js` retains per-room authorization sessions and exposes explicit identity, profile, room, classic-session, statistics, custom-question CRUD and gameplay methods.
- The recovered UI now loads owned custom questions from D1, migrates its prior localStorage question set once when needed, and performs create/edit/delete/import through the authenticated custom-question API. localStorage remains a recovery/cache copy, not the source of truth.
- The primary `frontend/index.html` is a separate Cloudflare test client, not a complete replacement for the recovered legacy UI.
- The Worker has explicit APIs for identity, profiles, custom questions, statistics and Durable Object room actions. Its five room modes are quiz, blind map, drawing, anagram and bomb. Quiz rules now enforce category allowlists server-side, manual reveal resolves submitted answers before scoring, wrong answers reset the complete special-ability charge, and risk/Power Play actions are restricted to quiz mode.
- D1 completion persistence, identity handling and the one-way historical-statistics SQL importer have automated tests. The importer only converts a user-supplied export into SQL; it does not connect to Firebase or Cloudflare. It is intentionally retained until historical data import and reconciliation are complete.
- Historical original HTML and recovery snapshots under `backups/` and `recovery/` remain offline rollback artifacts only; they must never be deployed.
- The legacy classic game-end stats write is now read-only: the UI shows saved D1 stats but does not persist client-reported scores. Those results must wait for server-authoritative classic scoring.
- No production deployment or historical statistics import has been performed. Firebase source data and archived recovery material have not been deleted.

## Target architecture

- Cloudflare Worker: explicit domain API and authoritative game rules.
- Durable Objects: live room state, player membership, mode state and synchronization.
- D1: persistent identities, profiles, results, statistics, rivalries, achievements and custom questions.
- Frontend/backend runtime: explicit Cloudflare domain APIs only; no Firebase SDK/configuration, no `db.ref()`, no generic realtime-database compatibility Worker or `LEGACY_DB` binding.

## Verified remaining work

1. Migrate the recovered classic quiz UI from disabled classic-meta/classic-player actions to native Worker state/actions. The Worker has authoritative quiz primitives, but the old UI still writes legacy metadata/player state and therefore the complete classic game is not yet usable or cheat-resistant. Port and validate finale, duel, rematch and all special ability presentation.
2. Finish and validate original mode workflows. Blind Map is now server-authoritative; TV presentation still lacks a dedicated display-only screen, and Drawing/Anagram/Bomb need complete multi-device UI verification.
3. Reconcile D1 schema, identity/profile/statistics modules and all original counters. The historical player-statistics export has not been imported.
4. Configure a real D1 database ID and binding in the intended Cloudflare environment. Both Wrangler configurations declare the `DB` D1 binding, but both `database_id` values remain deliberate non-deployable placeholders until real production and staging databases are provisioned.
5. Run real Cloudflare integration and multi-device browser tests, including reconnects, timers, role boundaries, hidden answers/prompts and all game modes.
6. Only after validation and explicit approval, deploy the verified release and perform the production cutover.

## Verified CI and working branch

- Isolated branch: `migration/full-cloudflare-cutover-2026-11-06`, based on `feature/persistent-player-identity`.
- PR #6: https://github.com/tomasbohm98/ukaz-co-vis/pull/6 (open; do not deploy until CI and staging checks pass).
- The latest CI run after the Worker quiz-rule hardening and category allowlist changes passed: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42213665637.
- Regression coverage includes server-side sabotage charge consumption, Power Play consumption, blind-map reveal synchronization, manual quiz reveal scoring, ability-charge reset after a wrong answer, quiz-only risk/power actions and Worker-enforced category selection.
- CI requires zero Firebase SDK/configuration references and zero `db.ref()` calls in the recovered UI. It syntax-checks the primary and recovered frontends and tests API URL normalization, per-room authorization, custom-question CRUD, classic room actions and the one-way D1 importer. The obsolete compatibility Worker is no longer built or tested.

## Release safety

- Production `main`, Firebase data/configuration and live Cloudflare resources have not been changed.
- No Firebase service is used by the active runtime. Retain the offline export importer and archived recovery sources until D1 import reconciliation, server-authoritative classic game migration, Cloudflare runtime tests and rollback checks are complete. Do not delete the source Firebase project/data before that reconciliation.
- The presence of D1 SQL migrations or passing SQLite tests does not prove that a live D1 database is provisioned or bound to the Worker.

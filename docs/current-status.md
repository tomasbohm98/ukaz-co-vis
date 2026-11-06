# Current status

Last reviewed: 2026-11-06

## Firebase retirement status

- Firebase SDK scripts and Firebase configuration are absent from the active frontend.
- The active legacy game UI no longer loads `cloudflare-db-client.js`, contains no `db.ref()` calls, and does not reference the legacy DB URL setting.
- Classic quiz and online map room creation/join now use the Worker room API and six-character Durable Object room codes. Room metadata, player presentation state, polling listeners and reactions use explicit room domain actions/state; the generic compatibility client was deleted.
- `frontend/legacy/cloudflare-api.js` retains per-room authorization sessions and exposes explicit identity, profile, room, classic-session, statistics, custom-question CRUD and gameplay methods.
- The recovered UI now loads owned custom questions from D1, migrates its prior localStorage question set once when needed, and performs create/edit/delete/import through the authenticated custom-question API. localStorage remains a recovery/cache copy, not the source of truth.
- The primary `frontend/index.html` is a separate Cloudflare test client, not a complete replacement for the recovered legacy UI.
- The Worker has explicit APIs for identity, profiles, custom questions, statistics and Durable Object room actions. Its five room modes are quiz, blind map, drawing, anagram and bomb.
- D1 completion persistence, identity handling and the Firebase-statistics SQL importer have automated tests. The importer only generates SQL; it does not connect to Firebase or Cloudflare.
- Historical original HTML under `backups/original-game/` remains a recovery artifact and must never be deployed.
- The legacy classic game-end stats write is now read-only: the UI shows saved D1 stats but does not persist client-reported scores. Those results must wait for server-authoritative classic scoring.
- No production deployment, Firebase data import, Firebase configuration change, or source-data deletion has been performed.

## Target architecture

- Cloudflare Worker: explicit domain API and authoritative game rules.
- Durable Objects: live room state, player membership, mode state and synchronization.
- D1: persistent identities, profiles, results, statistics, rivalries, achievements and custom questions.
- Frontend: explicit API client only; no Firebase SDK, no `db.ref()`, and no generic realtime-database compatibility layer in the final release.

## Verified remaining work

1. Move classic quiz and online-map question selection, answer evaluation, scoring, power-ups, sabotage, finale and results into authoritative Worker actions. Classic session metadata is host-written and includes the current question's answer key; classic player presentation/score snapshots are self-reported by each player. These are migration scaffolding only: they are not trusted scoring, and the classic quiz must not be considered cheat-resistant until answer evaluation and score changes move into Worker actions.
2. Port and validate all original rules and modes. The Worker currently supports five basic modes, but original features such as secret category, full special abilities/effects, duel finale, rematch and original TV/mobile workflows are not fully migrated.
3. Reconcile D1 schema, identity/profile/statistics modules and all original counters. The historical player-statistics export has not been imported.
4. Configure a real D1 database ID and binding in the intended Cloudflare environment. `worker/wrangler.toml` currently has no D1 binding; `worker/wrangler.staging.toml` contains a deliberate non-deployable placeholder until a real database is provisioned.
5. Run real Cloudflare integration and multi-device browser tests, including reconnects, timers, role boundaries, hidden answers/prompts and all game modes.
6. Only after validation and explicit approval, deploy the verified release and perform the production cutover.

## Verified CI and working branch

- Isolated branch: `migration/full-cloudflare-cutover-2026-11-06`, based on `feature/persistent-player-identity`.
- Draft PR #3: https://github.com/tomasbohm98/ukaz-co-vis/pull/3 (does not target production/main).
- The latest migration CI run passed after the classic frontend and D1 custom-question integration: https://github.com/tomasbohm98/ukaz-co-vis/actions/runs/42182122406. It covers Worker syntax, frontend syntax and zero compatibility calls, browser API client tests, authoritative room tests, D1 completion persistence, persistent identity, Firebase-to-D1 importer mapping and execution of generated SQL against the SQLite schema.
- Regression coverage includes server-side sabotage charge consumption, Power Play consumption and blind-map reveal synchronization after every connected player has guessed.
- CI now requires zero Firebase SDK/configuration references and zero `db.ref()` calls in the recovered UI. It syntax-checks the primary and recovered frontends and tests API URL normalization, per-room authorization, custom-question CRUD and classic room actions.

## Release safety

- Production `main`, Firebase data/configuration and live Cloudflare resources have not been changed.
- The generic compatibility client has been removed from the active branch. Do not delete Firebase project/data or legacy recovery sources until D1 import reconciliation, server-authoritative classic game migration, Cloudflare runtime tests and rollback checks are complete.
- The presence of D1 SQL migrations or passing SQLite tests does not prove that a live D1 database is provisioned or bound to the Worker.

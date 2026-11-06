# Current status

Last reviewed: 2026-11-06

## Firebase retirement status

- Firebase SDK scripts and Firebase configuration are absent from the active frontend.
- The active legacy game UI still loads `frontend/legacy/cloudflare-db-client.js`, a temporary Cloudflare-hosted Firebase-like compatibility layer.
- A source audit of `frontend/legacy/index.html` currently finds **8 syntactic `db.ref()` call sites** (not 55). These sites implement room metadata/player writes, player-stat writes, polling listeners and one blind-map player read. Several helper functions are called from many parts of the UI.
- `frontend/legacy/cloudflare-api.js` provides named identity, profile, room, statistics, custom-question CRUD and gameplay methods, but the original game UI is not yet fully wired to those methods.
- The primary `frontend/index.html` is a separate Cloudflare test client, not a complete replacement for the recovered legacy UI.
- The Worker has explicit APIs for identity, profiles, custom questions, statistics and Durable Object room actions. Its five room modes are quiz, blind map, drawing, anagram and bomb.
- D1 completion persistence, identity handling and the Firebase-statistics SQL importer have automated tests. The importer only generates SQL; it does not connect to Firebase or Cloudflare.
- Historical original HTML under `backups/original-game/` remains a recovery artifact and must never be deployed.
- No production deployment, Firebase data import, Firebase configuration change, or source-data deletion has been performed.

## Target architecture

- Cloudflare Worker: explicit domain API and authoritative game rules.
- Durable Objects: live room state, player membership, mode state and synchronization.
- D1: persistent identities, profiles, results, statistics, rivalries, achievements and custom questions.
- Frontend: explicit API client only; no Firebase SDK, no `db.ref()`, and no generic realtime-database compatibility layer in the final release.

## Verified remaining work

1. Migrate the original UI's remaining compatibility operations to explicit room/profile/content commands. The current UI still stores substantial game state and computes some scoring on the client.
2. Port and validate all original rules and modes. The Worker currently supports five basic modes, but original features such as secret category, full special abilities/effects, duel finale, custom-question lifecycle in the UI, rematch, and original TV/mobile workflows are not fully migrated.
3. Reconcile D1 schema, identity/profile/statistics modules and all original counters. The historical player-statistics export has not been imported.
4. Configure a real D1 database ID and binding in the intended Cloudflare environment. `worker/wrangler.toml` currently has no D1 binding; `worker/wrangler.staging.toml` contains a deliberate non-deployable placeholder until a real database is provisioned.
5. Run real Cloudflare integration and multi-device browser tests, including reconnects, timers, role boundaries, hidden answers/prompts and all game modes.
6. Only after validation and explicit approval, deploy the verified release and perform the production cutover.

## Verified CI and working branch

- Isolated branch: `migration/full-cloudflare-cutover-2026-11-06`, based on `feature/persistent-player-identity`.
- Draft PR #3: https://github.com/tomasbohm98/ukaz-co-vis/pull/3 (does not target production/main).
- The latest migration CI run on this branch completed successfully. It covers Worker syntax, authoritative room tests, D1 completion persistence, persistent identity, Firebase-to-D1 importer mapping and execution of generated SQL against the SQLite schema.
- Regression coverage includes server-side sabotage charge consumption, Power Play consumption and blind-map reveal synchronization after every connected player has guessed.
- CI now syntax-checks the primary and recovered frontends, verifies that the recovered UI does not load Firebase, checks API script ordering and caps the tracked legacy compatibility call sites at the current count. A browser-client test verifies API URL normalization and authenticated custom-question CRUD requests.

## Release safety

- Production `main`, Firebase data/configuration and live Cloudflare resources have not been changed.
- Do not remove the compatibility client, Firebase project/data, or legacy recovery source until the original UI/domain API migration, D1 import reconciliation, Cloudflare runtime tests and rollback checks are complete.
- The presence of D1 SQL migrations or passing SQLite tests does not prove that a live D1 database is provisioned or bound to the Worker.

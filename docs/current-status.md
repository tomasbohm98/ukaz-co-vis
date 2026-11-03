# Current status

Last reviewed: 2026-11-03

## Verified

- Private GitHub repository: `tomasbohm98/ukaz-co-vis`.
- Default branch: `main`.
- GitHub connector can read and write this repository.
- Initial README was replaced with the project overview and intended structure.
- A local recovery snapshot exists in the ChatGPT working environment and has passed JavaScript syntax validation.
- A candidate fix for host identity was tested locally against a fake Durable Object context.

## Not yet verified

- Whether the recovery Worker snapshot exactly matches the currently deployed Cloudflare Worker.
- Current Cloudflare Durable Object bindings and migration history.
- Current frontend source and its API compatibility with the Worker.
- Current production health and end-to-end multiplayer behavior.
- Whether the candidate Worker includes all required fixes for every game mode.

## Known issues from the audited recovery snapshot

These findings apply to the snapshot only until compared with live code:

- Host identity resolution was inconsistent with the host player UUID; a candidate correction passed a focused local test.
- The Wrangler config snapshot did not include the Durable Object binding/migration required by the Worker class.
- Bomb mode could enter an exploded phase that the next-round transition did not accept.
- Subsequent rounds for non-quiz modes appeared to initialize as ordinary quiz questions.
- Some guess/drawing actions did not independently reject actions after the round deadline.
- A normal quiz could reveal the question after the first player's answer rather than collecting all players' answers.
- Malformed room-creation JSON and abuse/rate controls need additional hardening.

## Next steps

1. Retrieve the deployed Worker and current frontend source.
2. Compare them with the recovery snapshot.
3. Resolve existing Durable Object migrations and bindings without resetting production data.
4. Fix and test the complete room lifecycle and every game mode.
5. Deploy only after compatibility and rollback checks.


## Full legacy game migration

- A source-level inventory and detailed migration spec have been added from the original 680 KB responsive HTML. The original source is a reference only, not the target frontend.
- Weighted migration progress is tracked in [migration-progress.md](migration-progress.md): current estimate 22%.
- Server-authoritative category voting and pause/resume controls are implemented and covered by tests; frontend controls are wired.
- This is not feature parity: the full original UI, special abilities, secret category, duel/finale, custom questions, persistent stats, and full solo/online map experience remain incomplete.
- The current frontend is still a migration/test client, not the final new application UI.
- Production remains untouched; PR #1 is still draft.


## Jednotné vydání celé hry

- Cílový release je definován v [single-release-plan.md](single-release-plan.md).
- Vývoj se může dělat po ověřitelných modulech, ale uživatelům se nebudou vydávat neúplné režimy. Přepnutí proběhne až jako jeden kompletní release.
- To zatím není dokončený přesun: původní UI stále není napojené na Cloudflare a chybí významná část pravidel i persistentní data.

## Clarified product direction (2026-11-03)

- The user wants a **new application on the new platform**, with the original game's features and rules migrated into it.
- Do not restore or ship the legacy frontend. Do not treat pixel-copying the old HTML as the goal.
- Use the legacy source only to extract feature behavior, content requirements, and acceptance criteria.
- Build the final unified UI for Cloudflare from the ground up and migrate every original mode and feature into the new app.
- The existing Cloudflare test frontend is not the finished product. Continue replacing it with the full new app.

## Staging test environment preparation (2026-11-03)

- Added a separate Wrangler config for Worker `ukaz-co-vis-game-staging` with its own Durable Object namespace.
- Added a PowerShell deployment script that clones the work branch, deploys the staging Worker, verifies `/api/health`, injects the resulting API URL into the current test frontend, and publishes it to a separate Cloudflare Pages project.
- Added CI dry-run validation for the staging Worker config.
- **Not yet deployed:** this environment requires the user's local Wrangler Cloudflare login and Git access. No Cloudflare deployment has been claimed or performed from this workspace.
- The staging release exposes the existing five-mode backend/test UI for early functional testing. It is not feature parity; missing legacy features remain in development.

## Original game recovery and Cloudflare compatibility migration (2026-11-03)

- Recovered the complete original HTML source and committed it as an immutable backup at `backups/original-game/ukaz-co-vis-responsive.html`.
- Created `frontend/legacy/index.html` from the recovered UI, removing the Firebase SDK script tags and loading the Cloudflare Realtime DB bridge instead.
- Implemented `legacy-worker.js` with a Durable Object-backed JSON tree partitioned by room and player-stat namespace. Supports GET/PUT/PATCH/DELETE/PUSH, value and child-added polling subscriptions, and compare-and-set transactions.
- Added focused tests for the legacy data API and extended frontend syntax validation to the complete original HTML and bridge.
- Added a two-Worker + Pages deployment script for the original UI and the new authoritative API.
- Added a backup-first playerStats migration script; Firebase data has not yet been imported.
- CI passed for commit `e2c5c2ba51748ca1b56e77aee166e80c33e506e6` including 24 game-engine tests, six legacy DB tests, frontend syntax and Wrangler dry-run bundles. Later commits are re-running the workflow.
- **Not yet deployed to Cloudflare:** Wrangler authentication and actual Cloudflare resource provisioning require the user's local Cloudflare session. No live deployment is claimed.
- **Not yet production-safe:** legacy scoring and some gameplay rules remain in the browser; the compatibility DB is an isolated test bridge, not a public security boundary.
- **Persistent player statistics not yet migrated:** use `scripts/Migrate-Firebase-Stats-To-Cloudflare.ps1` after staging DB deployment; it saves a local backup and leaves Firebase unchanged.
- Production Netlify/Firebase traffic remains untouched; PR #1 remains draft and unmerged.

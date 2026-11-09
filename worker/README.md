# Cloudflare game backend

`worker.js` is the current candidate Worker source for the Cloudflare migration. It is not yet approved as a production release and has not been deployed from this branch.

## Modules

- `worker.js` — HTTP routing, room creation/join, authentication, Durable Object room lifecycle, server-side phases, timers, answer validation and scoring.
- `identity.js` — anonymous browser identity issuance and token hashing.
- `profile.js` — persistent player profile reads and updates.
- `stats.js` — D1 player statistics, leaderboards and blind-map result summaries.
- `results.js` — idempotent persistence of completed Durable Object games and rivalries.
- `custom-questions.js` — authenticated custom-question CRUD.
- `content.js` — server-held quiz, anagram and blind-map content.
- `migrations/` — additive D1 schema migrations.

The retired generic Realtime Database compatibility Worker, its Durable Object binding and its deployment/test files have been removed. There is no Firebase-compatible runtime or database bridge in the active application.

## Runtime bindings

- `GAME_ROOMS` — Durable Object namespace for authoritative room state.
- `DB` — D1 database binding required by identity, profile, custom-question and persistent-statistics routes.

Both Wrangler configurations declare the required `DB` D1 binding and migrations directory. Production is configured to use the provisioned Cloudflare D1 database `ukaz-co-vis` (ID `d1300a9f-b5e1-4250-b7cf-d05364cdf530`). The staging configuration remains separate. The production Worker currently has no live bindings; its first deployment must register the `GameRoom` Durable Object class using the candidate `v1` SQLite-backed migration (`new_sqlite_classes`) and apply the four D1 migrations. The release workflow first lists remote migration state, applies pending migrations, deploys the Worker, then verifies JSON health/version responses and CORS for the Netlify origin. Do not treat the candidate as production-ready until those live checks pass.

## Release status

The Worker is the authoritative game engine candidate for the classic quiz and the typed modes. Classic quiz questions and answer keys live only in `content.js`; the browser bundle contains category labels but no question bank or correct-answer indices. Durable Objects own round progression, timers, answer validation, scoring, risk stakes, power charges, shields, second chances, sabotage effects, final multipliers, category voting and rematch handoff. Completed games persist round results, category aggregates, player statistics and rivalries to D1. The legacy UI is an adapter over typed room actions and state snapshots; its old metadata and score writes are inert. The branch has CI coverage but has not yet been verified in a live browser session or deployed to Cloudflare.

Never copy an unverified recovery snapshot over this source, commit credentials, or treat passing local/SQLite tests as proof of live Cloudflare runtime behavior.

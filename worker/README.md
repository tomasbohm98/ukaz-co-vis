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

The production `wrangler.toml` does not yet contain a verified D1 database binding. The staging configuration deliberately contains a non-deployable placeholder until a real database is provisioned. Do not deploy either configuration until the target Cloudflare resources and Durable Object migration history have been checked.

## Release status

The Worker is a migration candidate, not a complete replacement for the original game. The recovered frontend uses explicit domain APIs and has no generic database compatibility client. Classic quiz scoring and question evaluation still run on clients and are not authoritative. All original modes and UX must be ported and tested before production cutover.

Never copy an unverified recovery snapshot over this source, commit credentials, or treat passing local/SQLite tests as proof of live Cloudflare runtime behavior.

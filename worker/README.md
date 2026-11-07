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

Both Wrangler configurations now declare the required `DB` D1 binding and migrations directory. The production `wrangler.toml` intentionally uses `CREATE_D1_DATABASE_FIRST` as a non-deployable placeholder because no real database ID is available in this repository session. Create the database and replace that value before deployment. The staging configuration also has its own placeholder. Do not deploy until the target Cloudflare resources and Durable Object migration history have been checked.

## Release status

The Worker is a migration candidate, not a complete replacement for the original game. The recovered frontend uses explicit domain APIs and has no generic database compatibility client. The old classic online and solo client-scored quiz entry points are now explicitly blocked in the legacy frontend rather than allowed to create half-working, client-authoritative rooms. The server-supported typed modes remain available through their dedicated flows. The classic quiz UX and its extra features still need a complete server-side port before they can be re-enabled.

Never copy an unverified recovery snapshot over this source, commit credentials, or treat passing local/SQLite tests as proof of live Cloudflare runtime behavior.

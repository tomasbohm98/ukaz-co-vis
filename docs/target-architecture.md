# Ukaž co víš — target production architecture

Status: target design; not a statement that cloud resources already exist.
Branch: `backend/repair-v1`

## Product and deployment goals

- Keep the browser client static and deploy it through Netlify.
- Make Cloudflare the authority for room state, timers, answer validation, scoring and round transitions.
- Support phones as player controllers and a TV/browser as a read-only display client. A separate moderator device is optional, not required.
- Keep persistent player/game statistics separate from short-lived live room state.
- Keep secrets and privileged credentials out of the browser bundle.
- Use separate development/staging and production resources where practical; never test migrations against production data first.

## Runtime components and responsibilities

| Component | Responsibility | Data lifetime |
|---|---|---|
| Netlify | Static web app, versioned frontend assets, deploy previews | Release lifetime |
| Cloudflare Worker | Authenticated HTTP API, validation, authorization, orchestration | Stateless between requests |
| Durable Objects | One authoritative actor per room: players, host, phase, timers, answers, bomb holder, drawing/map round state | Live room; expire after configured TTL |
| D1 | Player profiles, completed matches, per-mode statistics, rivalries, achievements, leaderboard aggregates | Long-term |
| R2 | User drawings and other binary game assets; optional versioned question/media bundles | Long-term, lifecycle-managed |
| Cloudflare Queues | Non-critical post-game work: aggregate stats, achievements, cleanup, analytics | Asynchronous/retryable |
| GitHub Actions | Syntax/tests, build, migration checks, deploy gates | CI/CD |

## Trust boundaries

1. The browser is untrusted. It sends player intent, never authoritative scores or outcomes.
2. Worker validates request size, schema, origin, authentication and rate limits before routing.
3. Durable Object is the sole authority for a room. It decides whether an action is legal and when a round resolves.
4. Only server-side code writes match results and player statistics to D1.
5. R2 upload/download access uses short-lived scoped authorization or Worker-mediated access. Do not expose account credentials or broad write tokens.
6. Queue consumers must be idempotent; retries must not duplicate match statistics or achievements.

## Room and player flow

- Create room: Worker validates request and applies IP-based creation throttling; creates/addresses a room Durable Object and returns a room code plus host credential once.
- Join/reconnect: room issues a per-player credential; credentials are stored client-side only as needed and never logged.
- State: each client polls or subscribes through the supported room transport; response is role-aware and never reveals answer keys or other players' pending answers.
- Action: client sends an intent with its player credential. Durable Object validates membership, role, phase, deadline and action schema.
- Round resolution: server computes points, penalties, streaks, risk and power effects. Client displays the result; it cannot alter it.
- End match: Durable Object emits one idempotent completion event. Queue/D1 persistence records the result and updates aggregates.
- TV mode: display client has a read-only room credential/scope. It cannot answer, start, skip, kick or mutate room state.

## D1 data model — planned

Use migrations checked into the repository. Initial logical tables:

- `players`: stable internal player ID, display name/profile metadata, created/updated timestamps.
- `player_auth`: credential hashes/provider subject references; never store raw room tokens.
- `matches`: room/match ID, timestamps, mode, settings snapshot, status, schema version.
- `match_players`: match ID, player ID, placement, score, penalties, correct answers, duration.
- `player_mode_stats`: player ID + mode, games, wins, score totals, best streak and updated timestamp.
- `rivalries`: normalized player pair, games together, wins per side, last played.
- `achievements`: achievement definitions/versioned keys.
- `player_achievements`: player ID, achievement key, earned timestamp, source match ID.
- `leaderboard_snapshots` (optional): precomputed period/ranking snapshots if live aggregation becomes expensive.
- `processed_events`: unique event ID for idempotent queue processing.

Do not create the production database or freeze final columns until the match/result contract and player identity model are agreed and covered by tests.

## R2 layout — planned

Use private buckets by environment. Store objects under opaque, non-guessable keys, for example:
- `drawings/{matchId}/{roundId}/{assetId}`
- `question-media/{contentVersion}/{assetId}`

Keep metadata and ownership in D1. Validate file type, byte size, dimensions and ownership before accepting uploads. Add retention/lifecycle rules for temporary drawings. Do not place secrets in object metadata.

## Queues — planned

Start with one queue for completed-match processing only if persistence work needs to leave the room request path. Message contains a versioned event ID and match ID, not trusted client scores. Consumer reloads/validates the authoritative result, writes D1 in a transaction, records `processed_events`, and safely tolerates duplicate delivery. Add dead-letter handling and retry visibility before production.

## Environment and configuration

- Use distinct Worker names, D1 databases, R2 buckets, queues and Durable Object namespaces for staging and production.
- Keep non-secret resource identifiers in environment-specific Wrangler configuration.
- Store API tokens, signing keys and other secrets only as Cloudflare Worker secrets or GitHub environment secrets with least privilege.
- Browser-visible config may contain only public endpoints and non-secret feature flags.
- Never commit `.dev.vars`, API tokens, private keys, player tokens or production data.
- Use a read-only Cloudflare token for audits. A separate narrowly scoped deployment token is required only when automated deployment is deliberately enabled.

## Release gates

1. Recover and commit the actual frontend source; remove the current missing-Firebase-config failure.
2. Define and test a stable API contract between frontend and Worker.
3. Verify the live Worker source, bindings and Durable Object migration history before any production change.
4. Provision staging resources and bind them to the staging Worker.
5. Run real Cloudflare Durable Object tests and multi-device end-to-end tests for every mode.
6. Verify TV display-only permissions, reconnects, deadlines, abuse controls, CORS and secret handling.
7. Add D1 migrations and idempotent match persistence; test restore/rollback strategy.
8. Add R2 upload lifecycle and Queue consumer only when their contracts and tests are ready.
9. Deploy staging, test, then production with a documented rollback version.
10. Promote the PR from draft only after all release gates are satisfied.

## Current known blockers

- The repository candidate contains Worker code and Node regression tests, but no complete frontend source.
- The candidate Wrangler file declares a Durable Object binding and a first-class migration. This migration must not be applied to production until live migration history is read and compared.
- D1, R2 and Queues are target components, not yet provisioned or bound.
- Existing live Cloudflare configuration and production traffic path have not been verified.
- Node tests use a Durable Object test double; they do not replace tests against the real Cloudflare runtime.

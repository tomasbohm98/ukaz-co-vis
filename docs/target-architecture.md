# Ukaž co víš — production architecture

Status: target production design; Cloudflare resources are not yet confirmed as provisioned.
Branch: `backend/repair-v1`

## Operating principle

Build the final production topology from the beginning. Do not create disposable infrastructure that must later be renamed or replaced. Production resource names, bindings, API contracts, database migrations and deployment workflow should match the final live system.

Safety boundary: preparing production resources does not mean routing public traffic to them. Keep the current public traffic path unchanged until source recovery, migration review, integration tests and rollback checks are complete. Use local tests and isolated test rooms/test records; never use real player data for experiments.

## Final runtime components

| Component | Production responsibility |
|---|---|
| Netlify | Public static frontend, versioned assets, deploy previews for code review |
| Cloudflare Worker `ukaz-co-vis-game` | Public game API, validation, authentication, authorization, rate limiting and orchestration |
| Durable Objects `GAME_ROOMS` | Authoritative live room state, player membership, host role, round phase, deadlines, answers, bomb holder and live drawing/map state |
| D1 | Player profiles, completed matches, mode statistics, rivalries, achievements and leaderboard data |
| R2 | Private binary assets such as drawings and approved question media |
| Cloudflare Queues | Reliable asynchronous processing of completed matches and other non-interactive tasks |
| GitHub Actions | Build, tests, migration validation and controlled production deployment |

## Product runtime

- Phones are player controllers.
- A TV/browser receives a separate display credential at room creation. The credential is stored server-side only as a hash; it can read room state but the Worker rejects all game actions with `DISPLAY_READ_ONLY` (HTTP 403). It cannot answer, start, skip, kick or otherwise mutate a room.
- A separate moderator device is optional, not required.
- Worker and Durable Objects own all scoring, answer validation, deadlines, power/risk rules and round transitions.
- Browser clients send intent only. They never submit authoritative scores or final outcomes.

## Trust boundaries

1. Treat every browser request as untrusted.
2. Worker checks origin, authentication, authorization, payload size/schema and rate limits.
3. Durable Object is the sole authority for each live room.
4. Only server-side code writes completed match results and player statistics to D1.
5. R2 remains private; uploads use short-lived scoped authorization or Worker-mediated access.
6. Queue consumers are idempotent and safe under retries; duplicate deliveries must not duplicate statistics or achievements.
7. No Cloudflare API token, signing secret, room credential or privileged key is embedded in frontend assets or committed to Git.

## Room lifecycle

1. Worker validates room creation and applies IP-based throttling.
2. A Durable Object owns the room. Host/player credentials are returned once and are never logged.
3. Join/reconnect validates the per-player credential.
4. State responses are role-aware and never expose answer keys or other players' pending answers.
5. Every action is checked against membership, role, phase, deadline and action schema.
6. Durable Object calculates points, penalties, streaks, risk and power effects.
7. Match completion produces one versioned, idempotent event for persistence.
8. Room state expires according to the configured room TTL; completed match history remains in D1.

## D1 logical schema — planned

Use checked-in, ordered SQL migrations. Proposed tables:

- `players`: stable internal player ID, display name/profile metadata, created/updated timestamps.
- `player_auth`: credential hashes/provider subject references; never raw room tokens.
- `matches`: match ID, timestamps, mode, settings snapshot, status and schema version.
- `match_players`: match ID, player ID, placement, score, penalties, correct answers and duration.
- `player_mode_stats`: player ID + mode, games, wins, score totals, best streak and updated timestamp.
- `rivalries`: normalized player pair, games together, wins per side and last played.
- `achievements`: versioned achievement definitions/keys.
- `player_achievements`: player ID, achievement key, earned timestamp and source match ID.
- `leaderboard_snapshots`: optional precomputed period/ranking snapshots if query load requires them.
- `processed_events`: unique event IDs for idempotent queue processing.

Finalize columns only after the match-result contract and player identity model are agreed and tested. Do not create a production schema that the game cannot yet populate correctly.

## R2 object layout — planned

Keep the bucket private. Example opaque key families:
- `drawings/{matchId}/{roundId}/{assetId}`
- `question-media/{contentVersion}/{assetId}`

Keep ownership/metadata in D1. Validate type, size, dimensions and ownership before accepting uploads. Define retention for temporary drawings. Do not put secrets in object metadata.

## Queues — planned

Use a queue for completed-match persistence if that work should not block room actions. Messages carry a versioned event ID and match ID, never trusted client scores. Consumer reloads/validates the authoritative result, writes D1 transactionally, records `processed_events`, and tolerates duplicate delivery. Add retry and dead-letter visibility before enabling production traffic.

## Production naming and configuration

- Establish final production names and bindings once, then keep them stable.
- Use separate local/test data and isolated test rooms. Do not create a second disposable production-shaped stack unless Cloudflare's migration/test requirements make it necessary.
- Keep resource identifiers in Wrangler configuration; keep secrets in Cloudflare Worker secrets or protected GitHub environment secrets.
- Never commit `.dev.vars`, tokens, private keys, player credentials or production data.
- Use the existing read-only token for audits only. A separate narrowly scoped deployment token is needed only if GitHub Actions is authorized to deploy.
- Production database migrations are versioned, reviewed and applied deliberately. Never guess existing Durable Object migration history.

## Direct production rebuild and activation gates

1. Keep the active frontend on explicit Cloudflare domain APIs only. The generic Realtime Database compatibility Worker, binding and frontend bridge have been retired; complete the remaining server-authoritative game-rule migration.
2. Define and test a stable versioned API contract between frontend and Worker.
3. Read the live Cloudflare Worker source, bindings, account resources and Durable Object migration history.
4. Reconcile the candidate Worker and migration with the live environment before changing anything. Since downtime is acceptable, replace the existing deployment directly when ready rather than maintaining a duplicate stack.
5. Configure the final production Worker, Durable Objects, D1, R2 and Queues. Create resources only after the account and intended names are confirmed.
6. Implement D1 migrations and idempotent match persistence; take a backup before destructive schema changes and verify restore/rollback.
7. Implement R2 upload authorization/lifecycle and Queue retry/dead-letter behavior.
8. Run real Cloudflare Durable Object and multi-device tests using isolated test rooms in the final environment, including reconnects and TV read-only permissions.
9. Verify CORS, abuse controls, secret handling, rate limits, logs and rollback version.
10. Deploy directly to the final production services. A planned maintenance window/downtime is acceptable; restore service only after smoke tests pass.
11. Promote the PR from draft only when all gates are satisfied.

## Current blockers

- The repository candidate has Worker code and Node regression tests, but no complete frontend source.
- The candidate Wrangler file declares a Durable Object binding and a first-class migration. It must not be applied until the live migration history is read and reconciled.
- D1, R2 and Queues are planned components; their live resource IDs and bindings have not been confirmed.
- Live Cloudflare Worker source, bindings and public traffic path have not been verified.
- Node tests use a Durable Object test double; they are not real Cloudflare runtime or multi-device tests.

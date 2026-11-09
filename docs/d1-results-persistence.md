# D1 game results persistence

## Ownership
- Durable Objects own live room state, timers, scoring and answer evaluation.
- D1 stores durable player profiles, completed match records and aggregate statistics.
- The browser never submits trusted scores or match outcomes.

## Completion contract
The room state is the source of truth. Once a room enters its terminal `finished`
state, the Worker snapshots the final player scores and writes the match to D1.
The deterministic game ID `room:<code>:<createdAt>` prevents duplicate match rows.

The completion ledger is the idempotency boundary. The match and its ledger entry
are written in one D1 batch. Aggregate statistics are applied only while the
ledger entry is pending, then the entry is marked applied. Retrying a completed
match must not increment a player's totals again.

Only players with a persistent D1 identity are included. Legacy ephemeral IDs
are deliberately excluded until their client migration is complete.

## Current implementation boundary
- `worker/results.js` contains the persistence contract and normalization.
- `worker/migrations/0003_completion_ledger.sql` adds the idempotency ledger.
- The Durable Object completion hook and player-facing statistics API are the
  next integration layer; this helper is not activated by the room engine yet.
- No migration has been applied to staging or production and no deployment has
  been performed.

## Planned read APIs
- `GET /api/players/:id/stats`: aggregate performance and category breakdown.
- `GET /api/players/:id/history`: paginated completed matches.
- `GET /api/players/:id/rivalries`: head-to-head results.
- `GET /api/leaderboard`: ranked public profiles with privacy-safe fields.

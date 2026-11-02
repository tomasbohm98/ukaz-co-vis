# Backend repair plan

Working branch: `recovery/audit-2026-11-02`

## Objective

Repair the Cloudflare multiplayer backend while preserving the production room data and keeping the main branch deployable.

## Required source-of-truth checks

- [ ] Retrieve the currently deployed Worker source from Cloudflare.
- [ ] Retrieve the current Wrangler configuration and Durable Object migration history.
- [ ] Retrieve the current frontend source from its actual deployment/repository.
- [ ] Compare live files with the recovery snapshot before replacing anything.
- [ ] Record the live Worker version and current bindings.

## Repair backlog from the audited recovery snapshot

These are confirmed findings in the recovery snapshot only. Re-check each against live source before applying it.

- [ ] Fix host identity resolution so host actions resolve to the actual host player UUID.
- [ ] Verify Durable Object binding and migration history; do not blindly apply a new migration to an existing namespace.
- [ ] Allow bomb mode to transition from the exploded phase into the next round.
- [ ] Initialize subsequent rounds using the selected mode, not always a standard quiz question.
- [ ] Reject map, anagram and drawing submissions after the authoritative deadline.
- [ ] Make quiz answer collection wait for all active players or the deadline before revealing results.
- [ ] Handle malformed JSON and invalid request payloads consistently.
- [ ] Add rate limits, abandoned-room expiry and abuse protections.

## Acceptance tests

- [ ] Host can start, control and finish a room.
- [ ] Players can join, reconnect and continue after a display client disconnects.
- [ ] Quiz collects answers from all active players before revealing results, with timeout fallback.
- [ ] Every supported mode can start, accept valid actions, reject late actions and advance rounds.
- [ ] Bomb mode can explode and start the next round without getting stuck.
- [ ] Private prompts and answer keys never appear in another player's public state.
- [ ] Invalid input and unauthorized actions do not mutate room state.
- [ ] Existing rooms and Durable Object data survive deployment/migration.

## Release rule

No production deployment until the live source and migration history are verified, all relevant tests pass, and a rollback version is available.

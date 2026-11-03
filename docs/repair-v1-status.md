# Backend candidate and production setup status

Branch: `backend/repair-v1`
Pull request: #1 (draft; not merged)
Latest feature: read-only TV display identity

## Implemented in the candidate

- Host bearer-token identity resolves to the host player's actual ID.
- Mode-aware round initialization and bomb continuation.
- Authoritative deadline checks for map, anagram and drawing submissions.
- Quiz answers are collected per active player and resolved together when everyone answers or the deadline expires.
- Duplicate answers are rejected; pending answers and answer keys remain private in public room state.
- Request JSON is capped at 16 KiB and malformed payloads are rejected.
- Rate limiting covers room creation, joins and authenticated actions.
- Drawing stroke payloads are bounded and validated.
- Rooms expire after six hours; Durable Object alarms handle round deadlines and abandoned-room cleanup.
- HTTP forwarding creates explicit Request objects for Durable Object calls.
- TV display receives a separate one-time credential. Only its hash is stored; it can read room state but receives HTTP 403 `DISPLAY_READ_ONLY` for all game actions.
- Regression tests cover game rules, authorization, malformed input, expiry, API lifecycle and TV read-only access using a Durable Object test double.

## Latest automated validation

- GitHub Actions run: `41633346445`
- Tested commit: `3f70e568addd9d8e72862e0007a06976d5f859a7`
- Result: success
- Job: `test`
- Checks: Worker syntax, focused Node tests and archived snapshot syntax.
- This validates the repository workflow only. It is not a live Cloudflare runtime or multi-device end-to-end test.

## Backups

- `backups/2026-11-03-v1`: initial candidate snapshot.
- `backups/2026-11-03-v2-pre-tv-mode`: immediately before TV access implementation.
- `backups/2026-11-03-v3-tv-display-readonly`: after the TV access feature passed CI.

## Production setup decision

The target is the final production topology from the beginning, not a disposable staging stack that later needs renaming or replacement. Final resource names, Worker bindings, API contracts, D1 migrations and deployment workflow should match the eventual live system.

This does not authorize applying an unverified migration or switching traffic. A planned outage is acceptable during the final rebuild, but the existing Cloudflare state must still be inspected before changing Durable Object migrations or data.

The full target design and activation gates are in [target-architecture.md](target-architecture.md).

## Release blockers

1. **Frontend source missing:** repository has only `frontend/README.md`; the deployed Netlify page was observed showing a missing Firebase configuration state. The actual `index.html`, JavaScript and assets are required before the client can be migrated.
2. **Live Cloudflare state unknown:** Worker source, bindings, account resources and Durable Object migration history have not been verified. Do not apply candidate migration `v1` blindly.
3. **Production resources not verified:** game D1, R2 and Queue resource IDs/bindings have not been confirmed. The existing agent resources are not automatically the game's resources.
4. **No production-like integration tests:** real Cloudflare Durable Objects and multiple devices must be tested before release.
5. **No release:** PR remains draft; no merge or production deployment has been performed.

## Next implementation sequence

1. Recover frontend source and define the versioned Worker API contract.
2. Audit live Cloudflare Worker, bindings and migration history with read-only access.
3. Confirm final production resource names and provision/bind them without switching public traffic.
4. Complete frontend integration, D1 persistence, R2 asset flow and Queue consumer.
5. Run all-mode multi-device tests, security checks, backup/restore and rollback checks.
6. Deploy and smoke-test the final build; switch public traffic only after release approval.

# Backend repair v1 — candidate status

Branch: `backend/repair-v1`
Pull request: #1 (draft; not merged)
Candidate head: `b8b0ed7b7a9e6ef9149effecb12a1c60d40dbfdf`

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
- Regression tests cover game rules, authorization, malformed input, expiry and API lifecycle using a Durable Object test double.

## Latest automated validation

- GitHub Actions run: `41628810752`
- Result: `success`
- Job: `test`
- Checks: Worker syntax, focused Node tests, archived snapshot syntax.
- This validates the repository workflow only. It is not a live Cloudflare runtime or multi-device end-to-end test.

## Target architecture

The planned full architecture is documented in [target-architecture.md](target-architecture.md): Netlify frontend; Cloudflare Worker API; Durable Objects for authoritative live rooms; D1 for long-term statistics; R2 for binary assets; Queues for idempotent asynchronous match processing; GitHub Actions for validation and controlled deployment.

## Release blockers

1. **Frontend source missing:** repository has only `frontend/README.md`; the deployed Netlify page was observed showing a missing Firebase configuration state. The actual `index.html` and JavaScript/assets must be recovered before the client can be migrated.
2. **Live Cloudflare state unknown:** Worker source, bindings, account resources and Durable Object migration history have not been verified. Do not apply the candidate `v1` migration blindly.
3. **No staging resources yet:** D1, R2 and Queues are target components, not provisioned/bound in this candidate.
4. **No production-like integration tests:** use real Cloudflare Durable Objects and multiple devices before release.
5. **No release:** PR remains draft; no merge or production deployment has been performed.

## Next implementation sequence

1. Recover frontend source and define the versioned Worker API contract.
2. Read-only audit of live Cloudflare Worker, bindings and migration history.
3. Provision isolated staging resources and bind staging Worker.
4. Complete frontend integration and all-mode multi-device tests.
5. Add D1 schema/migrations and idempotent match persistence.
6. Add R2 upload flow and Queue consumer with retry/dead-letter handling.
7. Validate security, TV read-only access, reconnects, backups and rollback.
8. Only then promote PR and deploy production.

See [target-architecture.md](target-architecture.md) for component responsibilities, trust boundaries, data model and release gates.

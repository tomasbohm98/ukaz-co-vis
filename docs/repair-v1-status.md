# Backend repair v1 — candidate, not production

Branch: `backend/repair-v1`
Source: archived snapshot `recovery/worker-audited-snapshot-2026-11-02.js` (blob SHA `1eb1b7d74537d71f97f69e2c6e8d49f2944c5f00`). It has not been verified against the deployed Worker.

## Changes applied

- Host bearer-token identity resolves to the host's actual player UUID.
- Map guesses, anagram/drawing guesses and drawing strokes reject submissions after the authoritative deadline.
- Next-round handling initializes the selected mode (quiz, bomb, anagram, drawing or blind map) rather than always creating a quiz question.
- Bomb mode can advance from the exploded phase and uses the configured room round count.
- Candidate Wrangler configuration declares the `GAME_ROOMS` Durable Object binding and a `v1` class migration.
- Node tests cover host identity, invalid bearer tokens and bomb round continuation.
- GitHub Actions workflow was expanded to run syntax checks and the Node test suite.

## Remaining work before release

- Compare the candidate source with the live Cloudflare Worker and deployed frontend. Neither has been retrieved yet.
- Change quiz answer collection to wait for all active players or the deadline before revealing results.
- Add abandoned-room expiry, rate limits/abuse protections and broader room/mode integration tests.
- Inspect the existing Durable Object namespace, class registration and migration history before selecting any production migration. Never apply the candidate migration blindly.
- Confirm API compatibility and migrate the frontend to use this Worker before changing the production traffic path.

## Validation and deployment status

- The focused test suite is committed, but no completed GitHub Actions result has been retrieved in this session. Do not treat CI as passed until the workflow reports success.
- Nothing in this branch has been deployed. Production Worker, Netlify frontend, D1, R2 and Queues remain unchanged.


## Full component audit — 2026-11-03

Additional regression coverage and targeted fixes were committed to this candidate:

- Question selection now applies the 75% reuse threshold to the active category/pool rather than the entire global bank. Before the threshold, unused questions are selected; after it, repeats are permitted.
- Correct answers now charge the special ability even when risk points are disabled. The special ability is consumed after use.
- Regression tests now cover host identity, invalid bearer tokens, special ability charge/use, risk stake loss, map coordinate validation and duplicate guesses, drawing permissions and coordinate bounds, late/empty guesses, host-only controls, bomb continuation/holder checks, and public answer-key privacy.

### Known blockers still present

- Quiz mode currently reveals the round after the first player's answer; it does not collect answers from every active player before revealing. This is a core multiplayer defect and remains a release blocker.
- Request payload size/schema validation and rate limiting are incomplete.
- Abandoned-room cleanup/expiry is not implemented.
- Full end-to-end testing against a real Cloudflare Durable Object runtime and the actual frontend has not been performed.
- Live Cloudflare Worker source, bindings and Durable Object migration history remain unverified.
- The existing frontend is not in this repository candidate and has not been migrated to this API.

The expanded GitHub Actions checks were triggered for the updated PR head. A successful workflow run validates only the checks in the workflow; it does not establish production readiness.


## Release-blocker remediation update — 2026-11-03

### Backend changes committed
- Quiz answers are collected per player. Duplicate submissions are rejected; the round is revealed and scored only when every active player has answered, or when the round deadline fires.
- Public room state exposes only aggregate answer progress and whether the requesting player has answered; pending answer choices and correctness remain private until reveal.
- Request JSON parsing now enforces a 16 KiB limit and rejects malformed JSON.
- Room creation is rate-limited per client IP through a dedicated Durable Object limiter; authenticated player actions and joins are rate-limited in the room Durable Object.
- Drawing stroke payloads are bounded and validated before coordinate normalization.
- Rooms receive a six-hour expiry and Durable Object alarms schedule both round deadlines and room expiry; expired storage is deleted.
- HTTP route forwarding now explicitly creates a Request for Durable Object calls.
- Tests include synchronized quiz submission, duplicate answers, quiz deadline resolution, room expiry, malformed payloads and an HTTP API lifecycle using a Durable Object test double.

### Automated checks
GitHub Actions completed successfully for the latest backend branch head at commit `59386ba7ea3f670e8171d3f33673725dc5ed7d2c`. This confirms the repository workflow's syntax and Node test checks. The integration test uses a Durable Object test double, not a live Cloudflare account/runtime.

### Remaining release blocker
The repository contains only `frontend/README.md`, not the deployed frontend source. The deployed Netlify page currently renders a "Doplň Firebase config" / "Chybí nastavení" state, so the existing client cannot be safely migrated or verified from this repository. The frontend must be supplied/retrieved before this fifth item can be closed.

### Still not production verified
- No live Cloudflare Worker source/bindings/DO migration history was read.
- No real Cloudflare Durable Object deployment or multi-device end-to-end test was run.
- The candidate Wrangler migration must not be applied until compared with live migration history.
- The PR remains draft; no merge or deployment was performed.

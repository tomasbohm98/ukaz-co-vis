# Backend repair v1 — candidate, not production

Branch: `backend/repair-v1`
Source: archived snapshot `recovery/worker-audited-snapshot-2026-11-02.js` (blob SHA `1eb1b7d74537d71f97f69e2c6e8d49f2944c5f00`). It has not been verified against the deployed Worker.

## Changes applied

- Host bearer-token identity now resolves to the host's actual player UUID. Host permissions and room-member lookup now refer to the same member.
- Map guesses, anagram/drawing guesses, and drawing strokes reject submissions after the authoritative round deadline.
- Added a candidate Wrangler configuration with the `GAME_ROOMS` Durable Object binding and a first-class migration.
- Added focused Node tests for host identity and invalid bearer tokens.

## Remaining work before release

- Compare the candidate source with the live Cloudflare Worker and the deployed frontend. Neither has been retrieved yet.
- Repair mode-specific next-round initialization, bomb round progression, quiz answer collection, room expiry and abuse/rate controls.
- Add full room lifecycle tests and tests for every game mode.
- Inspect the existing Durable Object namespace, class registration and migration history before selecting any migration. Never apply the candidate migration blindly to production.
- Confirm API compatibility and migrate the frontend to use this Worker before changing the production traffic path.

## Deployment status

Nothing in this branch has been deployed. Production Worker, Netlify frontend, D1, R2 and Queues remain unchanged. Passing unit tests is not proof of production compatibility.

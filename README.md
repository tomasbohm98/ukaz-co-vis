# Ukaž co víš

Online multiplayer quiz and party game.

## Project direction

- Mobile-first multiplayer game; a moderator is optional, not required.
- Cloudflare Workers + Durable Objects are the authoritative source of game state, scoring, timers and answer evaluation.
- Netlify serves the web frontend.
- TV is a display-only client. It never owns or evaluates game state.
- Results are visible on player phones and the TV; phones remain the fallback if the TV disconnects.
- Later services may include D1 for durable statistics, R2 for assets and Queues for agent tasks.

## Repository layout

- `worker/` — Cloudflare game backend.
- `frontend/` — browser/mobile game client.
- `content/` — question bank, categories and game content.
- `tests/` — automated tests.
- `docs/` — architecture, setup and release notes.
- `recovery/` and `backups/` — offline recovery snapshots and historical migration material; never deploy them as active code.

## Current status

The active application has no Firebase SDK, Firebase configuration, Firebase-compatible database client or legacy Realtime Database Worker. The old generic database bridge and its Wrangler configuration, tests and retired deployment scripts have been removed. The game UI uses explicit Worker/Durable Object APIs for room lifecycle, session state, player state and custom questions.

One offline conversion utility remains intentionally: `scripts/firebase-d1-import.mjs` converts a user-supplied Firebase export into reviewed SQL for D1. It does not connect to Firebase or Cloudflare. Keep it until the historical statistics export has been imported and reconciled. Archived original UI/recovery files are retained offline as rollback evidence and are not part of the runtime.

The Worker owns authoritative quiz and typed-mode rules. The recovered classic quiz UI uses a runtime adapter that disables legacy metadata/player-state writes and routes gameplay through typed Worker actions; full multi-device E2E verification is still required. The online blind-map UI has been moved to Worker room actions in the audit-fix branch. Do not deploy until the classic quiz UI is migrated and all multi-device tests pass.

See [docs/current-status.md](docs/current-status.md) and [docs/architecture.md](docs/architecture.md).

## Security

Never commit API keys, Cloudflare tokens, runner credentials, historical backend credentials, or production secrets. Use GitHub Actions secrets and Cloudflare secrets for deployment credentials.

## Windows quick setup

For the current isolated development branch, see [Windows PC setup](docs/STAGING-TESTING-CS.md). The one-command preparation script is `scripts/Pripravit-PC-a-D1.ps1`. It checks local tools and prepares the staging D1 schema; it does not deploy production or change historical source data.

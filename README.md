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
- `recovery/` — clearly labelled recovery snapshots and migration material; never assume these are the currently deployed source.

## Current status

The active frontend no longer loads the Firebase SDK, Firebase configuration, or the generic database-compatibility client. The recovered classic quiz and online-map flows now use explicit Worker/Durable Object room APIs for room creation, joining, session metadata, player state and reactions. Classic quiz scoring and answer evaluation are still client-side, so production deployment remains blocked until those rules are moved into authoritative Worker actions and the migration is verified.

See [docs/current-status.md](docs/current-status.md) and [docs/architecture.md](docs/architecture.md).

## Security

Never commit API keys, Cloudflare tokens, runner credentials, historical backend credentials, or production secrets. Use GitHub Actions secrets and Cloudflare secrets for deployment credentials.

## Windows quick setup

For the current isolated development branch, see [Windows PC setup](docs/STAGING-TESTING-CS.md). The one-command preparation script is `scripts/Pripravit-PC-a-D1.ps1`. It checks the local tools, gets the branch and prepares the staging D1 schema. It does not deploy production or change the historical data source.

`scripts/Deploy-Staging.ps1` is intentionally disabled. Do not deploy the transitional database Worker. The game Worker and frontend must complete their explicit API integration before staging deployment.

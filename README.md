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

The active frontend no longer loads the Firebase SDK or Firebase configuration. Its recovered game UI still uses a temporary Cloudflare database-compatibility client in several places; these calls must be migrated to explicit Worker/Durable Object actions before that bridge can be removed. Production deployment remains blocked until the migration and final integration verification are complete.

See [docs/current-status.md](docs/current-status.md) and [docs/architecture.md](docs/architecture.md).

## Security

Never commit API keys, Cloudflare tokens, runner credentials, historical backend credentials, or production secrets. Use GitHub Actions secrets and Cloudflare secrets for deployment credentials.

## Windows quick setup

For the current isolated development branch, see [Windows PC setup](docs/STAGING-TESTING-CS.md). The one-command preparation script is `scripts/Pripravit-PC-a-D1.ps1`. It checks the local tools, gets the branch and prepares the staging D1 schema. It does not deploy production or change the historical data source.

`scripts/Deploy-Staging.ps1` is intentionally disabled. Do not deploy the transitional database Worker. The game Worker and frontend must complete their explicit API integration before staging deployment.

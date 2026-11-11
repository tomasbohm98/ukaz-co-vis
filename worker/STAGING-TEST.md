# Isolated Cloudflare staging and five-player test

This staging environment is deliberately separate from production.

## Provisioning (Windows PowerShell 5.1)

From the repository root, with the `test/staging-five-player-e2e` branch checked out:

```powershell
npx --yes wrangler@4.156.0 login
.\worker\scripts\setup-staging.ps1
```

The script:
1. Runs Wrangler from the `worker` project folder.
2. Verifies the Worker name and D1 database name are the staging values.
3. Refuses the known production D1 database ID.
4. Creates `ukaz-co-vis-staging` if the config still contains the placeholder ID.
5. Saves the new D1 ID to `worker/wrangler.staging.toml`.
6. Applies migrations to the staging D1 database only.
7. Deploys `ukaz-co-vis-game-staging`.
8. Checks `/api/health` and `/api/health/ready`, including D1 and Durable Objects.

It prints `STAGING_API_URL=https://ukaz-co-vis-game-staging.<account>.workers.dev` only after readiness succeeds.

## Run the five-player game

From the repository root, run the one-command test runner with the URL printed by the setup script:

```powershell
.\worker\scripts\run-staging-five-player.ps1 -StagingApiUrl "https://ukaz-co-vis-game-staging.YOUR-ACCOUNT.workers.dev"
```

The runner validates the exact staging hostname and API readiness, installs the repository's Playwright dependencies and Chromium if needed, then runs the test. It restores the previous `STAGING_API_URL` environment variable afterward.

The test creates five distinct identities (one host and four players), creates a room, joins all players, verifies that a non-host cannot start the game, starts a one-round quiz, submits one answer per player, rejects a duplicate answer, and checks the server-authoritative reveal and score settlement.

The test ends its room after assertions. Completed-game statistics are intentionally written to the isolated staging D1 database as part of testing persistence. Staging test data is not production data.

## Safety

- Do not copy the production D1 ID into the staging config.
- Do not change `name` to `ukaz-co-vis-game`.
- Do not point `STAGING_API_URL` at the production Worker.
- Do not merge or deploy the staging branch as production.
- The staging Worker has its own Durable Object namespace because it is deployed as a separate Worker script.

## GitHub Actions alternative

The workflow `.github/workflows/staging-five-player-e2e.yml` can be started manually from Actions after staging is deployed. Supply the exact staging Worker URL printed by the setup script.

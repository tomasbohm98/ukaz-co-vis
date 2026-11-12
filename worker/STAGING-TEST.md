# Isolated Cloudflare staging and five-player test

This staging environment is deliberately separate from production. The production Worker and D1 database must not be used for these tests.

## Recommended: run everything from a mobile phone

The workflow `.github/workflows/staging-provision-and-five-player.yml` provisions the isolated staging D1 database if it does not exist, applies migrations, deploys the staging Worker, checks health/readiness, and runs the Playwright five-player gameplay test. It runs on GitHub-hosted infrastructure, so the phone only needs a browser; no PC, local Node.js, Wrangler login, or Playwright installation is required.

### One-time setup from mobile

1. In Cloudflare, open **My Profile → API Tokens → Create Token → Custom token**.
2. Create an account-scoped token with only these permissions:
   - **Account → Workers Scripts → Edit**
   - **Account → D1 → Edit**
   Select only the Cloudflare account used by this game. Do not use the Global API Key.
3. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**:
   - Name: `CLOUDFLARE_API_TOKEN`
   - Secret: paste the token value.
   Never paste the token into chat, a commit, or a workflow input.
4. Open the repository's **Actions** tab.
5. Select **Provision staging and run five-player E2E**, tap **Run workflow**, tick the staging-only confirmation, and start it.
6. Open the run to follow each step. A successful run means the staging D1 and Worker are ready and the Playwright five-player test passed.

The workflow uses the Cloudflare Account ID visible in the account dashboard for this project. It checks the staging Worker and database names and explicitly refuses the known production D1 ID. It never deploys the production Worker.

### If GitHub Actions cannot be started

Check that Actions are enabled for the repository and that the linked GitHub account has permission to run workflows. If Cloudflare rejects the token, recreate it with the two account permissions above and replace the repository secret.

## Alternative: provision from Windows PowerShell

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

## Five-player test details

The test creates five distinct identities (one host and four players), creates a room, joins all players, verifies that a non-host cannot start the game, starts a one-round quiz, submits one answer per player, rejects a duplicate answer, and checks the server-authoritative reveal and score settlement.

The test ends its room after assertions. Completed-game statistics are intentionally written to the isolated staging D1 database as part of testing persistence. Staging test data is not production data.

## Safety

- Do not copy the production D1 ID into the staging config.
- Do not change the staging Worker name to `ukaz-co-vis-game`.
- Do not point `STAGING_API_URL` at the production Worker.
- Do not merge or deploy the staging branch as production.
- The staging Worker has its own Durable Object namespace because it is deployed as a separate Worker script.
- Keep the Cloudflare API token in GitHub repository secrets only; never expose it in logs, chat, workflow inputs, or source files.

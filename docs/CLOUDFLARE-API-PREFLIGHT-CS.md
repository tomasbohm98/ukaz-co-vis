# Cloudflare API preflight

This is a read-only smoke test for a deployed Worker. It does not create rooms, identities, players, or game records.

## Run on Windows PowerShell 5.1

Set the deployed staging Worker URL and run:

```powershell
$env:CLOUDFLARE_API_URL = "https://ukaz-co-vis-game-staging.<your-workers-subdomain>.workers.dev"
.\scripts\Test-Cloudflare-API.ps1
```

Or pass the URL directly:

```powershell
.\scripts\Test-Cloudflare-API.ps1 -ApiUrl "https://..."
```

The check verifies:

1. `/api/health` returns the expected Worker name, API version, server-side question bank and five authoritative game modes.
2. `/api/health/ready` can query D1, confirms the required tables and `player_stats` columns, and reaches the Durable Object namespace.
3. `/api/version` matches the expected API version.
4. CORS preflight allows the Netlify origin and required headers.
5. An unapproved origin is not granted an `Access-Control-Allow-Origin` header.

The readiness endpoint returns HTTP 503 when the D1 binding, required schema, or Durable Object binding is unavailable. It intentionally does not expose credentials or database contents.

## Release boundary

- Run this against the staging Worker first.
- Do not point the Netlify production build at staging.
- A passing preflight confirms API and dependency availability, not complete gameplay correctness. Multi-device browser tests are still required.
- The script does not deploy anything and does not alter production resources.
- Do not run a production deployment until the staging checks and game-mode tests pass and the release is explicitly approved.

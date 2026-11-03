# Backup 2026-11-03-v1

- Date: 2026-11-03
- Source branch: `backend/repair-v1`
- Source commit at capture: `9e9e6aabfb4eac3385f0122ff8a269e2e3452fa0`
- Purpose: restore point before continuing the full production rebuild.

## Included files

- `worker.js` — Cloudflare Worker source
- `wrangler.toml` — Worker and Durable Object configuration
- `package.json` — Worker package metadata
- `tests/worker.test.mjs` — regression tests
- `docs/target-architecture.md` — production architecture
- `docs/repair-v1-status.md` — implementation status

## Restore

Restore a file from this folder in a new commit. Do not rewrite this snapshot. A source restore does not reverse Cloudflare Durable Object migrations or D1 data changes; inspect live resources before any production restore.

Secrets and production data are intentionally excluded.

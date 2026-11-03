# Backup 2026-11-03-v3 — TV display read-only access

- Source branch: `backend/repair-v1`
- Feature commit: `3f70e568addd9d8e72862e0007a06976d5f859a7`
- CI run: `41633346445` — success
- Purpose: restore point after implementing and testing a separate read-only TV display credential.

## Included files

- `worker.js` — Worker with a one-time display token returned at room creation, stored only as a hash, and accepted for state reads.
- `tests/worker.test.mjs` — API lifecycle regression test verifies display state access and rejects display actions with HTTP 403.

This snapshot excludes secrets and production data. Restoring code does not reverse deployed runtime state or database migrations.

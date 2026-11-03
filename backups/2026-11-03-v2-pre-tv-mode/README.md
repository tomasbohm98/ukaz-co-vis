# Backup 2026-11-03-v2 — before TV display access

- Source branch: `backend/repair-v1`
- Purpose: restore point immediately before implementing the read-only TV display identity.
- Includes:
  - `worker.js`: current Worker implementation
  - `tests/worker.test.mjs`: current regression tests

Restore by copying a file into its working path in a new commit. This code snapshot does not reverse deployed Worker versions, Durable Object migrations or database writes. No secrets or production data are included.

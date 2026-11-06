# Persistent browser identity — implementation note

Status: implemented on `feature/persistent-player-identity`; not deployed.

## Purpose
A player should keep the same internal ID when creating or joining different rooms from the same browser profile. Display names are not identity keys and may be shared by multiple people.

## Flow
1. The Cloudflare client calls `POST /api/identity` on first use.
2. The Worker generates a cryptographically random 256-bit bearer token and a UUID player ID.
3. D1 stores only SHA-256(token), linked to the player. The raw token is returned once and retained by the browser in localStorage.
4. On later visits the client presents the token to resolve the same player ID.
5. Room creation and joining validate that token at the Worker and pass the verified player ID to the Durable Object. The room still issues separate short-lived room credentials for host/player actions.
6. D1 player rows and their initial `player_stats` row are created together through a D1 batch.

## Files
- `worker/identity.js`: token generation, hashing, lookup and issuance.
- `worker/migrations/0002_player_identities.sql`: token-hash table and index.
- `worker/worker.js`: identity endpoint and identity validation for create/join.
- `frontend/cloudflare-client.js`: browser token persistence and automatic identity resolution.
- `tests/identity.test.mjs`: creation, repeat lookup and invalid-token tests.

## Security and limitations
- Raw identity tokens are never stored in D1 or returned by lookup; only a SHA-256 hash is persisted.
- Room credentials remain separate from the long-lived browser identity token.
- Identity issuance is rate-limited per source IP through a dedicated Durable Object limiter (10 requests per 10 seconds); room creation and joining keep their own limits.
- This is anonymous browser-profile identity, not verified account authentication. Clearing browser storage or changing browsers/devices loses access to that profile unless an account-linking/recovery feature is added.
- A person with access to the browser profile can use its identity token. A future account system should add explicit recovery and revocation.
- The display name currently remains the neutral profile default `Hráč`; the room display name is still taken from the entered name. Profile renaming and cross-device linking are not implemented.
- The existing D1 schema uses `normalized_name` as a unique key; new anonymous players receive a unique internal value there, so duplicate display names remain allowed.
- The old client can still use ephemeral IDs if it does not send an identity token. The new Cloudflare client automatically uses persistent identity. This compatibility fallback should be removed only after all supported clients have migrated.

## Activation gates
- Apply migration 0002 only to the intended D1 database after confirming migration 0001 is present.
- Ensure the deployed Worker has the `DB` D1 binding before enabling the new client.
- Run the repository CI and a real multi-device staging test.
- Do not merge into the production branch or deploy until the broader game migration and release gates are satisfied.

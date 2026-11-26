# Security review — 2026-11-26

## Scope and architecture

Reviewed the active `main` application paths: Cloudflare Worker, identity/profile/custom-question/statistics/results modules, D1 schema, Wrangler configuration, deployed Netlify frontend source, and the production deployment workflow.

Important architecture finding: this application currently has **anonymous persistent player identities**, not email/password user accounts. Authentication is a 256-bit random bearer token. The raw token is returned once to the browser; D1 stores only its SHA-256 digest in `player_identities.token_hash`. Room host/player/display tokens are separate bearer credentials; Durable Objects store their SHA-256 hashes. There are no password forms, password reset links, cookie sessions, file-upload endpoints, or conventional admin dashboard in the active application. The host role is the privileged game-moderator role.

## Changes made on branch

- Reject requests carrying an Origin not present in the exact `ALLOWED_ORIGINS` allowlist. CORS alone is not treated as an authorization mechanism.
- Restrict production `ALLOWED_ORIGINS` to `https://ukazcovis.netlify.app`; local development origins are no longer in the production config.
- Reject malformed Authorization headers on identity issuance rather than treating malformed bearer credentials as a request for a new anonymous identity.
- Add privacy-conscious `security_events` D1 table and record invalid/malformed identity attempts and rejected origins. Raw bearer tokens and raw IP addresses are not stored. IP correlation is available only if the operator configures `SECURITY_LOG_SALT` as a Cloudflare Worker secret.
- Add a Netlify `_headers` file with CSP, anti-framing, MIME sniffing, referrer, permissions and cross-origin policy headers. The CSP retains `unsafe-inline` because the current legacy frontend contains inline scripts and styles; this is an interim policy, not the ideal nonce/hash-based CSP.
- Add regression tests for origin rejection/allowance and malformed identity headers.
- Add D1 migration `0005_security_events.sql` and include its table in readiness checks.

## Existing protections confirmed by source review

- Identity bearer tokens are 32 random bytes (256 bits); only SHA-256 hashes are persisted in D1.
- Room tokens are generated cryptographically and stored as hashes in Durable Objects.
- D1 access in the inspected identity, profile, custom-question, stats and results modules uses prepared statements with bound values.
- Profile/custom-question request bodies have size limits and server-side field validation.
- Custom questions are scoped to the authenticated owner for updates/deletes; quotas and answer count/index are checked server-side.
- Room actions enforce host/player/display roles and game-phase rules in the Worker.
- Rate limits exist for identity issuance, room creation/join/state/action, profile, stats and custom-question routes.
- Public rendering in the current frontend uses escaping helpers for user-controlled names before HTML insertion in the reviewed rendering paths.

## Items not applicable to current feature set

- Password hashing and password reset expiry: no password-based account system or reset flow exists. Do not add passwords to this anonymous identity model without designing a complete account lifecycle.
- HttpOnly/Secure/SameSite cookies and cookie CSRF tokens: the active client uses explicit Authorization bearer headers and local/session storage, not cookies. CSRF via ambient cookies is therefore not the current authentication mechanism. XSS remains important because script execution could access browser-stored bearer tokens.
- File upload restrictions: no active file-upload endpoint was found in the reviewed routes.
- Admin pages: no separate admin dashboard/account route was found. Host tokens grant room-level moderator controls and must be treated as privileged credentials.

## Not yet verified / operator actions required

1. Apply migration 0005 to the intended staging D1 and verify the security event writes; production migration must wait for review and a separately authorized release.
2. Configure `SECURITY_LOG_SALT` as a random secret (at least 32 bytes) in Cloudflare for each environment if pseudonymous IP correlation is desired. Never put it in Git.
3. Run the full Worker/unit, frontend, and staging E2E suites against the security branch.
4. Verify Netlify actually publishes `frontend/legacy/_headers` and inspect live response headers after a staged deploy.
5. Review Cloudflare account access, D1 permissions/backups, Netlify settings, GitHub Actions secrets and production environment protection in their respective consoles; repository source alone cannot prove these settings.
6. Dependency audit/update: not claimed complete. The repository pins Playwright 1.56.1 and uses Wrangler 4.156.0 in workflows; upgrade only after compatibility and CI validation.
7. Git history secret scan: only the current tree was searched for common token prefixes. A complete historical commit/blob scan has not been completed. No credential rotation is claimed. If a real credential is found in history, revoke/rotate it in its issuing service; rewriting Git history does not invalidate leaked credentials.

## Security posture conclusion

The source has a solid foundation for a small anonymous multiplayer game (hashed high-entropy tokens, server-authoritative room actions, prepared D1 statements and rate limits), but it is **not accurate to certify the application as fully penetration-tested or hacker-proof**. The changes on this branch are hardening work awaiting automated CI, staging deployment and live header verification. No production Worker or production D1 migration was performed as part of this review.

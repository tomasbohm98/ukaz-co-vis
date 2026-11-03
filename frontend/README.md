# Frontend source and responsive layout

The responsive layout patch is in `responsive-layout.css`.

## Applying the display fix

Append the stylesheet contents after the existing styles in the single-file HTML frontend. The updated, ready-to-open HTML copy was generated separately from the recovered 2026-10-14 source.

The patch:
- removes the 1600px / 96vw application frame limit and uses the full viewport;
- adapts screen gutters and selected game panels to desktop and TV sizes;
- improves layout for medium windows, short laptop screens, and phones;
- keeps scrollable screens usable and respects device safe areas.

## Important migration note

The recovered HTML is the older Firebase-based client. It is useful for restoring the original UI and applying the visual fix, but it is not yet integrated with the server-authoritative Cloudflare game backend. Do not treat it as the production frontend or deploy it as the final multiplayer client until its Firebase game actions are migrated to the Worker API.

The responsive stylesheet does not change game rules, scoring, Firebase configuration, or backend behavior.


## Cloudflare multiplayer test client

A first real frontend/API integration is available in:
- `cloudflare-client.js` — authenticated API wrapper for the Worker.
- `cloudflare-test.html` — standalone multiplayer test UI.

The test client creates rooms, joins by six-character code, polls the public room state, starts supported modes, submits answers/guesses and displays server-authoritative scores. It is deliberately separate from the legacy Firebase UI while the full UI migration is in progress.

Before publishing the test page:
1. Deploy `worker/` as `ukaz-co-vis-game` and verify `/api/health`.
2. Confirm the deployed Worker URL matches the `API_URL` default in `cloudflare-test.html`; change it if Cloudflare assigned another hostname.
3. Publish both frontend files at the same static-site path so the ES module import resolves.
4. Keep `ALLOWED_ORIGINS` in `worker/wrangler.toml` aligned with the actual frontend origin.

Quiz, Bomb and Anagram have interactive controls. Blind Map currently accepts a latitude/longitude test guess. Drawing actions are accepted by the API but the canvas UI is not implemented yet. This is a test client, not a replacement for the complete legacy UI. Do not advertise all legacy features as migrated.

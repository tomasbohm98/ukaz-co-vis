# Frontend source and responsive layout

The responsive layout patch is in `responsive-layout.css`.

## Applying the display fix

Append the stylesheet contents after the existing styles in the single-file HTML frontend. The updated, ready-to-open HTML copy was generated separately from the recovered 2026-10-14 source.

The patch:
- removes the 1600px / 96vw application frame limit and uses the full viewport;
- adapts screen gutters and selected game panels to desktop and TV sizes;
- improves layout for medium windows, short laptop screens, and phones;
- keeps scrollable screens usable and respects device safe areas.

## Current game frontend

The recovered game UI is `legacy/index.html` (the directory name is historical; it is not a Firebase runtime). It now uses `legacy/cloudflare-api.js` and explicit Cloudflare Worker/Durable Object APIs for room lifecycle, room state, player state, reactions and custom questions. It does not load a Firebase SDK, Firebase configuration, a generic database client or a Firebase-compatible Worker.

The UI migration is not yet feature-complete. The classic quiz screen retains legacy helper names for compatibility, but runtime adapters disable classic-meta/classic-player writes. Quiz state is read from Worker room state and gameplay actions use native Worker endpoints. Full multi-device E2E verification is still required. The online blind-map screen now uses the Worker blind_map mode, server-held target coordinates, server scoring and D1 completion persistence. Do not treat the branch as production-ready until classic quiz, drawing, anagram, bomb, TV presentation and multi-device browser flows are fully tested.

The responsive stylesheet does not change game rules or backend behavior.

## Cloudflare multiplayer test client

- `cloudflare-client.js` — authenticated API wrapper for the Worker.
- `tv.html` — dedicated read-only TV studio for a room; it receives the display token in the URL fragment and polls the existing Worker state endpoint.
- `cloudflare-test.html` — standalone multiplayer test UI.

The test client creates rooms, joins by six-character code, polls public room state, starts supported modes, submits answers/guesses and displays server-authoritative scores. It is a test client, not a replacement for the complete game UI.

Before publishing it, deploy and verify the Worker, align its API URL and `ALLOWED_ORIGINS`, and publish both frontend files at the same static-site path. Quiz, Bomb and Anagram have interactive controls. Blind Map accepts a latitude/longitude test guess. Drawing actions are accepted by the API but the canvas UI is not implemented yet.

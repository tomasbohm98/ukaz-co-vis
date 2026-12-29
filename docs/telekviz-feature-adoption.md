# Telekvíz-inspired feature adoption

This document records which useful party-quiz patterns are already present in Ukaž Co Víš and what this feature branch adds. It is an independent implementation; it does not copy Telekvíz assets, wording or source code.

## Already present in the authoritative game engine

The current Cloudflare Worker already implements several ideas that may look new after reviewing Telekvíz:

- Category voting before quiz questions and between rounds.
- Speed-sensitive answer scoring and a live leaderboard.
- Earned Power charge, double-points Power, second chance and shield.
- Targeted next-round hazards: shuffle, freeze, flash, half-hidden answers, time penalty, score steal, bomb and chaos (some unlocks depend on D1 achievements).
- Optional risk points, secret categories, pause/resume and host controls.
- A final phase with score multipliers and an optional two-player final duel.
- Reactions, rematch support, persistent player statistics and a podium in the recovered game UI.

These features must remain server-authoritative. The browser may render an effect or submit a typed action, but it must never decide the answer key, score, timer, target or eligibility.

## Added in this branch

### Dedicated TV studio display

- New `frontend/tv.html` renders a large-screen, read-only view of the current room.
- It uses the existing display-only room token and the existing `GET /api/rooms/:code/state` endpoint.
- The room code and display token are passed in the URL fragment (`#room=...&token=...`), not query parameters. Fragments are not sent in HTTP requests or normal Referer headers.
- It shows the question, answer choices, reveal state, category vote choices, timer, live scoreboard and final podium.
- It does not expose host/player controls or call the mutation endpoint.
- The Cloudflare test client's host control now opens this dedicated TV page.

This is an initial TV presentation for the Cloudflare test client. The recovered legacy UI still requires its own full multi-device migration and must not be considered production-ready because this page exists.

## Best next additions (not implemented by this branch)

1. **Ordering bonus round:** a short, server-scored challenge where players arrange four items in the correct order. The server must own the prompt, canonical order, timer, validation and scoring. Clients should submit only an ordered list of item IDs. The public state must not reveal the canonical order before reveal.
2. **Final sprint:** a visually clear final race that converts the pre-final score gap into a starting advantage, then advances each finalist based on server-validated answers. It should be a distinct final phase, not a client-side animation that invents movement or changes the winner.
3. **TV integration in the recovered UI:** expose the display-token URL from the real host lobby, then verify reconnect and read-only permissions on multiple devices.
4. **Full presentation pass:** transitions, host/moderator narration, answer reveal, round summaries, final podium and award moments. Keep the existing Ukaž Co Víš visual identity.

## Release and data constraints

- This branch is not deployed and does not apply D1 migrations.
- Do not merge to `main` or trigger production deployment until tests and multi-device validation pass and the release is explicitly approved.
- All operational game state and persistence remain on Cloudflare Workers, Durable Objects and D1. Do not introduce Firebase or another operational database.

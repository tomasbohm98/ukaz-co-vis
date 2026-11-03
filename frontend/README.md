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

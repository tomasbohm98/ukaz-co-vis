# Cloudflare game backend

The production Worker source will be placed here after it has been retrieved from Cloudflare and compared with the recovery snapshot.

Expected responsibilities:
- room creation and joining;
- authentication and authorization of player actions;
- authoritative game phases, timers and scoring;
- mode-specific validation and answer evaluation;
- sanitized room state and realtime updates.

Do not copy an unverified snapshot here and treat it as production code.

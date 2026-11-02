# Architecture

## Product principles

1. The game is mobile-first and works without a mandatory moderator.
2. The server is authoritative: clients send actions and render the state returned by the server.
3. A TV is a display-only client. It must not own timers, scoring, answer evaluation or room state.
4. If the TV disconnects, players continue on their phones. Reconnecting the TV restores the shared display.
5. Player phones and TV receive the same public results; private information is sent only to the intended player.

## Target topology

- **Frontend hosting:** Netlify.
- **Game API:** Cloudflare Worker.
- **Live room state:** Cloudflare Durable Objects (one authoritative room object per room).
- **Long-term statistics:** Cloudflare D1, when implemented.
- **Static assets:** Cloudflare R2, when needed.
- **Background agent tasks:** Cloudflare Queues, when needed.

## Request flow

1. A client creates or joins a room through the Worker.
2. The Worker authenticates the player/host token and resolves the room Durable Object.
3. The Durable Object validates the requested action, current phase, permissions and deadline.
4. The Durable Object updates the authoritative state.
5. Clients receive a sanitized public state. Secrets, answer keys and private drawing prompts must not leak to other players.

## Game modes

The current audited recovery snapshot lists: quiz, blind_map, drawing, anagram and bomb. This list must be checked against the deployed Worker and current frontend before being treated as the live supported mode list.

## Deployment safety

- Never deploy an unverified recovery snapshot directly to production.
- Check current Worker source, bindings, Durable Object migrations and existing migration history first.
- Run syntax checks and automated room-flow tests before deployment.
- Keep a known-good rollback version.
- Keep all credentials in Cloudflare/GitHub secret stores, never in the repository.

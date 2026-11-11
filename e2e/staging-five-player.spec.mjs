import { test, expect } from "@playwright/test";

const baseUrl = process.env.STAGING_API_URL;

test("five independent players complete a real Cloudflare staging quiz round", async ({ request }) => {
  test.skip(!baseUrl, "Set STAGING_API_URL to the isolated staging Worker URL.");
  const parsed = new URL(baseUrl);
  expect(parsed.hostname.startsWith("ukaz-co-vis-game-staging.")).toBe(true);
  expect(parsed.hostname).toMatch(/\.workers\.dev$/);
  expect(parsed.hostname).not.toBe("ukaz-co-vis-game.tomas-bohm98.workers.dev");

  const players = [];
  let roomCode;
  let hostRoomToken;

  const api = async (path, { method = "GET", token, data } = {}) => {
    const response = await request.fetch(new URL(path, baseUrl).toString(), {
      method,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      data
    });
    const body = await response.json().catch(() => ({}));
    return { response, body };
  };

  try {
    for (let i = 1; i <= 5; i += 1) {
      const { response, body } = await api("/api/identity", { method: "POST" });
      expect(response.status(), JSON.stringify(body)).toBe(200);
      expect(body.identityToken).toMatch(/^[a-f0-9]{64}$/i);
      players.push({ name: i === 1 ? "QA Moderátor" : `QA Hráč ${i - 1}`, identityToken: body.identityToken });
    }

    const created = await api("/api/rooms", {
      method: "POST",
      token: players[0].identityToken,
      data: { name: players[0].name }
    });
    expect(created.response.status(), JSON.stringify(created.body)).toBe(200);
    roomCode = created.body.roomCode;
    hostRoomToken = created.body.hostToken;
    expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(hostRoomToken).toMatch(/^[a-f0-9]{64}$/i);

    for (const player of players.slice(1)) {
      const joined = await api(`/api/rooms/${roomCode}/join`, {
        method: "POST",
        token: player.identityToken,
        data: { name: player.name }
      });
      expect(joined.response.status(), JSON.stringify(joined.body)).toBe(200);
      player.roomToken = joined.body.playerToken;
      expect(player.roomToken).toMatch(/^[a-f0-9]{64}$/i);
    }

    const host = players[0];
    host.roomToken = hostRoomToken;
    const lobby = await api(`/api/rooms/${roomCode}/state`, { token: host.roomToken });
    expect(lobby.response.status()).toBe(200);
    expect(lobby.body.players).toHaveLength(5);

    const unauthorizedStart = await api(`/api/rooms/${roomCode}/action`, {
      method: "POST",
      token: players[1].roomToken,
      data: { type: "start", mode: "quiz", settings: { rounds: 1, timeLimit: 60 } }
    });
    expect(unauthorizedStart.response.status(), JSON.stringify(unauthorizedStart.body)).toBe(403);

    const started = await api(`/api/rooms/${roomCode}/action`, {
      method: "POST",
      token: host.roomToken,
      data: { type: "start", mode: "quiz", settings: { rounds: 1, timeLimit: 60, categories: [] } }
    });
    expect(started.response.status(), JSON.stringify(started.body)).toBe(200);
    expect(started.body.state.phase).toBe("playing");
    expect(started.body.state.question.answers).toHaveLength(4);
    expect(started.body.state.question).not.toHaveProperty("correctIndex");

    const answers = [0, 1, 2, 3, 0];
    for (let i = 0; i < players.length; i += 1) {
      const submitted = await api(`/api/rooms/${roomCode}/action`, {
        method: "POST",
        token: players[i].roomToken,
        data: { type: "answer", answerIndex: answers[i] }
      });
      expect(submitted.response.status(), JSON.stringify(submitted.body)).toBe(200);
      if (i === 0) {
        const duplicate = await api(`/api/rooms/${roomCode}/action`, {
          method: "POST",
          token: players[i].roomToken,
          data: { type: "answer", answerIndex: answers[i] }
        });
        expect(duplicate.response.status(), JSON.stringify(duplicate.body)).toBe(409);
        expect(duplicate.body.error).toBe("ALREADY_ANSWERED");
      }
      if (i < players.length - 1) expect(submitted.body.state.phase).toBe("playing");
    }

    const finalState = await api(`/api/rooms/${roomCode}/state`, { token: host.roomToken });
    expect(finalState.response.status()).toBe(200);
    expect(finalState.body.phase).toBe("reveal");
    expect(finalState.body.players).toHaveLength(5);
    expect(finalState.body.lastResult.results).toHaveLength(5);
    expect(finalState.body.question.correctIndex).toBeGreaterThanOrEqual(0);
    expect(finalState.body.question.correctIndex).toBeLessThan(4);
    for (const result of finalState.body.lastResult.results) {
      expect(result.answered).toBe(true);
      expect(typeof result.correct).toBe("boolean");
      const player = finalState.body.players.find(candidate => candidate.id === result.playerId);
      expect(player).toBeTruthy();
      expect(player.score).toBe(result.gained);
    }
  } finally {
    if (roomCode && hostRoomToken) {
      await api(`/api/rooms/${roomCode}/action`, {
        method: "POST",
        token: hostRoomToken,
        data: { type: "end" }
      }).catch(() => {});
    }
  }
});

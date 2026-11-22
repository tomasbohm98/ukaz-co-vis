import { test, expect } from "@playwright/test";

const baseUrl = process.env.STAGING_API_URL;
function stagingUrl() {
  test.skip(!baseUrl, "Set STAGING_API_URL to the isolated staging Worker URL.");
  const parsed = new URL(baseUrl);
  expect(parsed.hostname.startsWith("ukaz-co-vis-game-staging.")).toBe(true);
  expect(parsed.hostname).toMatch(/\.workers\.dev$/);
  expect(parsed.hostname).not.toBe("ukaz-co-vis-game.tomas-bohm98.workers.dev");
  return parsed;
}

async function createFivePlayerRoom(request, mode, settings = {}) {
  const base = stagingUrl();
  const players = [];
  let roomCode;
  let hostToken;

  const api = async (path, { method = "GET", token, data } = {}) => {
    const response = await request.fetch(new URL(path, base).toString(), {
      method,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      data
    });
    const body = await response.json().catch(() => ({}));
    return { response, body };
  };

  for (let i = 1; i <= 5; i += 1) {
    // The Worker intentionally rate-limits identity creation to 10/IP/10s.
    // Retry safely if another staging spec is creating identities concurrently.
    let createdIdentity;
    for (let retry = 0; retry < 3; retry += 1) {
      createdIdentity = await api("/api/identity", { method: "POST" });
      if (createdIdentity.response.status() !== 429) break;
      await new Promise(resolve => setTimeout(resolve, 10_500));
    }
    expect(createdIdentity.response.status(), JSON.stringify(createdIdentity.body)).toBe(200);
    expect(createdIdentity.body.identityToken).toMatch(/^[a-f0-9]{64}$/i);
    players.push({
      name: i === 1 ? "QA Moderátor" : `QA Hráč ${i - 1}`,
      identityToken: createdIdentity.body.identityToken,
      id: null
    });
  }

  const created = await api("/api/rooms", {
    method: "POST",
    token: players[0].identityToken,
    data: { name: players[0].name }
  });
  expect(created.response.status(), JSON.stringify(created.body)).toBe(200);
  roomCode = created.body.roomCode;
  hostToken = created.body.hostToken;
  expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);
  expect(hostToken).toMatch(/^[a-f0-9]{64}$/i);
  players[0].roomToken = hostToken;
  players[0].id = created.body.playerId;

  for (const player of players.slice(1)) {
    const joined = await api(`/api/rooms/${roomCode}/join`, {
      method: "POST",
      token: player.identityToken,
      data: { name: player.name }
    });
    expect(joined.response.status(), JSON.stringify(joined.body)).toBe(200);
    player.roomToken = joined.body.playerToken;
    player.id = joined.body.playerId;
    expect(player.roomToken).toMatch(/^[a-f0-9]{64}$/i);
    expect(player.id).toBeTruthy();
  }

  const lobby = await api(`/api/rooms/${roomCode}/state`, { token: hostToken });
  expect(lobby.response.status()).toBe(200);
  expect(lobby.body.players).toHaveLength(5);
  for (const player of players) {
    expect(lobby.body.players.some(candidate => candidate.id === player.id)).toBe(true);
  }

  const start = await api(`/api/rooms/${roomCode}/action`, {
    method: "POST",
    token: hostToken,
    data: { type: "start", mode, settings: { rounds: 1, timeLimit: 60, categories: [], ...settings } }
  });
  expect(start.response.status(), JSON.stringify(start.body)).toBe(200);
  expect(start.body.state.mode).toBe(mode);

  return {
    api, players, roomCode, hostToken,
    async state(player = players[0]) {
      const result = await api(`/api/rooms/${roomCode}/state`, { token: player.roomToken });
      expect(result.response.status(), JSON.stringify(result.body)).toBe(200);
      return result.body;
    },
    async action(player, data) {
      const result = await api(`/api/rooms/${roomCode}/action`, {
        method: "POST", token: player.roomToken, data
      });
      return result;
    },
    async cleanup() {
      await api(`/api/rooms/${roomCode}/action`, {
        method: "POST", token: hostToken, data: { type: "end" }
      }).catch(() => {});
    }
  };
}

test("five players complete a full authoritative quiz round with category voting and scoring", async ({ request }) => {
  const game = await createFivePlayerRoom(request, "quiz", { categoryVote: true });
  try {
    const voteState = await game.state();
    expect(voteState.phase).toBe("vote");
    expect(voteState.voteProgress?.options?.length || voteState.voteOptions?.length).toBeGreaterThan(0);
    const options = voteState.voteProgress?.options || voteState.voteOptions;
    for (const player of game.players) {
      const vote = await game.action(player, { type: "vote-category", category: options[0] });
      expect(vote.response.status(), JSON.stringify(vote.body)).toBe(200);
    }
    const resolved = await game.action(game.players[0], { type: "resolve-vote" });
    expect(resolved.response.status(), JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body.state.phase).toBe("playing");
    expect(resolved.body.state.question).not.toHaveProperty("correctIndex");

    const denied = await game.action(game.players[1], { type: "next" });
    expect(denied.response.status()).toBe(403);

    for (const player of game.players) {
      const answer = await game.action(player, { type: "answer", answerIndex: 0 });
      expect(answer.response.status(), JSON.stringify(answer.body)).toBe(200);
    }
    const revealed = await game.state();
    expect(revealed.phase).toBe("reveal");
    expect(revealed.lastResult.results).toHaveLength(5);
    expect(revealed.question.correctIndex).toBeGreaterThanOrEqual(0);
    expect(revealed.question.correctIndex).toBeLessThan(4);
    expect(revealed.players).toHaveLength(5);
    for (const result of revealed.lastResult.results) {
      expect(result.answered).toBe(true);
      expect(typeof result.correct).toBe("boolean");
      const player = revealed.players.find(candidate => candidate.id === result.playerId);
      expect(player).toBeTruthy();
      expect(player.score).toBe(result.gained);
    }
    const next = await game.action(game.players[0], { type: "next" });
    expect(next.response.status(), JSON.stringify(next.body)).toBe(200);
    expect(next.body.state.phase).toBe("end");
  } finally {
    await game.cleanup();
  }
});

test("five players complete a full blind-map round and server-side scoring reveal", async ({ request }) => {
  const game = await createFivePlayerRoom(request, "blind_map", { mapCategory: "all" });
  try {
    const initial = await game.state();
    expect(initial.phase).toBe("playing");
    expect(initial.mapPrompt || initial.question || initial.modeState).toBeTruthy();
    expect(initial.mapTarget).toBeNull();

    for (const player of game.players) {
      const guess = await game.action(player, { type: "map-guess", lat: 50.0755, lng: 14.4378 });
      expect(guess.response.status(), JSON.stringify(guess.body)).toBe(200);
      expect(guess.body.result).toMatchObject({ accepted: true });
      expect(guess.body.result).not.toHaveProperty("points");
      const duplicate = await game.action(player, { type: "map-guess", lat: 50.0755, lng: 14.4378 });
      expect(duplicate.response.status()).toBe(409);
    }

    const revealed = await game.state();
    expect(revealed.phase).toBe("reveal");
    expect(revealed.mapTarget).toBeTruthy();
    expect(revealed.guesses).toHaveLength(5);
    const next = await game.action(game.players[0], { type: "next" });
    expect(next.response.status(), JSON.stringify(next.body)).toBe(200);
    expect(next.body.state.phase).toBe("end");
  } finally {
    await game.cleanup();
  }
});

test("five players exercise drawing, stroke sync, guess limits and game completion", async ({ request }) => {
  const game = await createFivePlayerRoom(request, "drawing");
  try {
    const playing = await game.state();
    expect(playing.phase).toBe("playing");
    expect(playing.drawerId).toBe(game.players[0].id);
    expect(playing.privatePrompt || playing.prompt || playing.modeState).toBeTruthy();

    const ownGuess = await game.action(game.players[0], { type: "drawing-guess", text: "QA vlastní tip" });
    expect(ownGuess.response.status()).toBe(403);

    const stroke = await game.action(game.players[0], {
      type: "stroke",
      color: "#111111",
      width: 3,
      points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }, { x: 0.9, y: 0.2 }]
    });
    expect(stroke.response.status(), JSON.stringify(stroke.body)).toBe(200);
    expect((await game.state()).strokes.length).toBeGreaterThan(0);

    const guess = await game.action(game.players[1], { type: "drawing-guess", text: "nesmyslny QA tip" });
    expect(guess.response.status(), JSON.stringify(guess.body)).toBe(200);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const nextGuess = await game.action(game.players[1], { type: "drawing-guess", text: `jiny QA tip ${attempt}` });
      expect(nextGuess.response.status(), JSON.stringify(nextGuess.body)).toBe(200);
    }
    const exhausted = await game.action(game.players[1], { type: "drawing-guess", text: "ctvrty tip" });
    expect(exhausted.response.status()).toBe(429);
    expect(exhausted.body.error).toBe("GUESS_ATTEMPTS_EXHAUSTED");

    const finished = await game.action(game.players[0], { type: "end" });
    expect(finished.response.status(), JSON.stringify(finished.body)).toBe(200);
    expect(finished.body.state.phase).toBe("end");
  } finally {
    await game.cleanup();
  }
});

test("five players exercise anagram submissions, attempt limits and game completion", async ({ request }) => {
  const game = await createFivePlayerRoom(request, "anagram");
  try {
    const playing = await game.state();
    expect(playing.phase).toBe("playing");
    expect(playing.scrambled || playing.question || playing.modeState).toBeTruthy();

    for (const player of game.players) {
      const guess = await game.action(player, { type: "anagram-guess", text: `QA chybný tip ${player.name}` });
      expect(guess.response.status(), JSON.stringify(guess.body)).toBe(200);
      expect(guess.body.result.correct).toBe(false);
    }
    for (let attempt = 1; attempt < 3; attempt += 1) {
      const guess = await game.action(game.players[0], { type: "anagram-guess", text: `další chybný tip ${attempt}` });
      expect(guess.response.status(), JSON.stringify(guess.body)).toBe(200);
    }
    const exhausted = await game.action(game.players[0], { type: "anagram-guess", text: "čtvrtý tip" });
    expect(exhausted.response.status()).toBe(429);
    expect(exhausted.body.error).toBe("GUESS_ATTEMPTS_EXHAUSTED");

    const finished = await game.action(game.players[0], { type: "end" });
    expect(finished.response.status(), JSON.stringify(finished.body)).toBe(200);
    expect(finished.body.state.phase).toBe("end");
  } finally {
    await game.cleanup();
  }
});

test("five players exercise bomb holder permissions, wrong answers and bomb transfer", async ({ request }) => {
  const game = await createFivePlayerRoom(request, "bomb");
  try {
    let state = await game.state();
    expect(state.phase).toBe("playing");
    expect(state.holderId).toBe(game.players[0].id);

    const nonHolder = await game.action(game.players[1], { type: "answer", answerIndex: 0 });
    expect(nonHolder.response.status()).toBe(403);
    expect(nonHolder.body.error).toBe("NOT_BOMB_HOLDER");

    let passed = false;
    const attemptsByHolder = new Map();
    for (let attempt = 0; attempt < 30 && !passed; attempt += 1) {
      state = await game.state();
      const holder = game.players.find(player => player.id === state.holderId);
      expect(holder).toBeTruthy();
      const answerIndex = attemptsByHolder.get(holder.id) || 0;
      const answer = await game.action(holder, { type: "answer", answerIndex });
      expect(answer.response.status(), JSON.stringify(answer.body)).toBe(200);
      expect(typeof answer.body.result.correct).toBe("boolean");
      if (answer.body.result.correct) {
        expect(answer.body.result.passed).toBe(true);
        expect(answer.body.result.holderId).not.toBe(holder.id);
        passed = true;
      } else {
        expect(answer.body.result.passed).toBe(false);
        expect(answer.body.result.holderId).toBe(holder.id);
        attemptsByHolder.set(holder.id, (answerIndex + 1) % 4);
      }
    }
    expect(passed, "Bomb should transfer after a correct answer within the test window").toBe(true);

    const finished = await game.action(game.players[0], { type: "end" });
    expect(finished.response.status(), JSON.stringify(finished.body)).toBe(200);
    expect(finished.body.state.phase).toBe("end");
  } finally {
    await game.cleanup();
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { GameRoom } from "../worker.js";
import { handleStatsRequest } from "../stats.js";

function makeRoom() {
  const storage = {
    async get() { return null; },
    async put() {},
    async setAlarm() {},
  };
  const ctx = {
    storage,
    blockConcurrencyWhile(callback) { return callback(); },
  };
  return new GameRoom(ctx, {});
}

test("kicked players cannot perform further actions", async () => {
  const room = makeRoom();
  const player = { id: "kicked-player", score: 10, connected: false, kickedAt: Date.now(), tokenHash: null };
  const state = { players: [player] };
  const result = await room.act(state, { id: player.id, role: "player" }, {
    type: "reaction",
    emoji: "😂",
  });
  assert.deepEqual(result, { error: "PLAYER_KICKED", status: 403 });
});

test("kicked player token cannot authenticate to the room", async () => {
  const room = makeRoom();
  const token = "a".repeat(64);
  const player = {
    id: "kicked-player",
    tokenHash: await room.hash(token),
    connected: false,
    kickedAt: Date.now(),
  };
  const state = {
    hostHash: "not-the-player-hash",
    displayHash: null,
    players: [player],
  };
  const request = new Request("https://room/state", {
    headers: { authorization: "Bearer " + token },
  });
  assert.equal(await room.identity(request, state), null);
});

test("disconnected players can heartbeat but cannot submit game actions", async () => {
  const room = makeRoom();
  const player = { id: "disconnected-player", score: 10, connected: false };
  const state = { players: [player] };
  const denied = await room.act(state, { id: player.id, role: "player" }, {
    type: "reaction",
    emoji: "👏",
  });
  assert.deepEqual(denied, { error: "PLAYER_DISCONNECTED", status: 403 });

  const heartbeat = await room.act(state, { id: player.id, role: "player" }, {
    type: "heartbeat",
  });
  assert.deepEqual(heartbeat, { result: { connected: true } });
  assert.equal(player.connected, true);
});

test("unanswered quiz round resets streak and power and loses the risk stake", () => {
  const room = makeRoom();
  const player = {
    id: "silent-player",
    score: 100,
    streak: 5,
    bestStreak: 5,
    correctCount: 3,
    riskStake: 40,
    powerReady: false,
    powerCharge: 0,
    powerPlayActive: true,
  };
  const state = {
    players: [player],
    answers: {},
    question: { correct: 0, a: ["A", "B"] },
    questionStartedAt: 1000,
    endsAt: 21000,
    settings: { riskPoints: true },
  };

  room.resolveQuiz(state, 21000);

  assert.equal(player.score, 60);
  assert.equal(player.streak, 0);
  assert.equal(player.riskStake, 0);
  assert.equal(player.powerPlayActive, false);
  assert.equal(player.powerReady, false);
  assert.equal(player.powerCharge, 0);
  assert.equal(player.correctCount, 3);
  assert.deepEqual(state.lastResult.results[0], {
    playerId: "silent-player",
    answered: false,
    correct: false,
    gained: -40,
    elapsedMs: null,
  });
});

test("kicked players are excluded from quiz scoring", () => {
  const room = makeRoom();
  const kicked = { id: "kicked", score: 25, kickedAt: Date.now(), streak: 2 };
  const active = { id: "active", score: 0, streak: 0, powerCharge: 0 };
  const state = {
    players: [kicked, active],
    answers: { active: { answerIndex: 0, at: 5000 } },
    question: { correct: 0, a: ["A", "B"] },
    questionStartedAt: 1000,
    endsAt: 21000,
    settings: { riskPoints: false },
  };

  room.resolveQuiz(state, 5000);

  assert.equal(kicked.score, 25);
  assert.equal(state.lastResult.results.some(x => x.playerId === "kicked"), false);
});

test("client-submitted map statistics endpoint is permanently rejected", async () => {
  const request = new Request("https://game.example/api/stats/map", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ hits: 10, points: 2000, category: "Podvody" }),
  });
  const response = await handleStatsRequest(request, {
    DB: { prepare() { throw new Error("D1 must not be touched"); } },
  });
  assert.equal(response.status, 410);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: "SERVER_AUTHORITATIVE_ONLY",
  });
});


test("drawing author cannot guess their own prompt", async () => {
  const room = makeRoom();
  const drawer = { id: "drawer", score: 0, connected: true };
  const state = {
    players: [drawer],
    mode: "drawing",
    phase: "playing",
    drawerId: drawer.id,
    answer: "Praha",
    endsAt: Date.now() + 30000,
    guesses: [],
  };
  const result = await room.act(state, { id: drawer.id, role: "player" }, {
    type: "drawing-guess",
    text: "Praha",
  });
  assert.deepEqual(result, { error: "DRAWER_CANNOT_GUESS", status: 403 });
  assert.equal(drawer.score, 0);
});

test("anagram and drawing guesses are limited to three attempts per round", async () => {
  const room = makeRoom();
  const player = { id: "guesser", score: 0, connected: true };
  const state = {
    players: [player],
    mode: "anagram",
    phase: "playing",
    answer: "Praha",
    endsAt: Date.now() + 30000,
    guesses: [
      { playerId: player.id, text: "Brno", correct: false },
      { playerId: player.id, text: "Ostrava", correct: false },
      { playerId: player.id, text: "Plzeň", correct: false },
    ],
  };
  const result = await room.act(state, { id: player.id, role: "player" }, {
    type: "anagram-guess",
    text: "Praha",
  });
  assert.deepEqual(result, { error: "GUESS_ATTEMPTS_EXHAUSTED", status: 429 });
  assert.equal(player.score, 0);
});

test("leaving bomb holder transfers the bomb to a connected player", async () => {
  const room = makeRoom();
  const holder = { id: "holder", connected: true };
  const next = { id: "next", connected: true };
  const state = {
    players: [holder, next],
    mode: "bomb",
    phase: "playing",
    holderId: holder.id,
    orderIds: [holder.id, next.id],
  };
  const result = await room.act(state, { id: holder.id, role: "player" }, { type: "leave" });
  assert.deepEqual(result, { result: { left: true } });
  assert.equal(holder.connected, false);
  assert.equal(state.holderId, next.id);
  assert.deepEqual(state.orderIds, [next.id]);
});

test("unsupported hazards are rejected without consuming power", async () => {
  const room = makeRoom();
  const player = { id: "attacker", connected: true, powerReady: true, powerCharge: 3 };
  const state = {
    players: [player],
    mode: "quiz",
    phase: "playing",
    round: 1,
  };
  const result = await room.act(state, { id: player.id, role: "player" }, {
    type: "set-hazard",
    target: "other",
    hazardType: "steal",
  });
  assert.deepEqual(result, {
    error: "HAZARDS_DISABLED_UNTIL_SERVER_EFFECTS_ARE_IMPLEMENTED",
    status: 410,
  });
  assert.equal(player.powerReady, true);
  assert.equal(player.powerCharge, 3);
});

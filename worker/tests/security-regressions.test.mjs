import test from "node:test";
import assert from "node:assert/strict";
import { GameRoom } from "../worker.js";
import worker from "../worker.js";
import { handleStatsRequest } from "../stats.js";
import { handleProfileRequest } from "../profile.js";

function makeRoom() {
  const values = new Map();
  const storage = {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, structuredClone(value)); },
    async setAlarm() {},
    async deleteAll() { values.clear(); },
  };
  const ctx = {
    storage,
    blockConcurrencyWhile(callback) { return callback(); },
  };
  const room = new GameRoom(ctx, {});
  room.testValues = values;
  return room;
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
    answerIndex: null,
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

test("quiz sabotage consumes its earned charge and targets only the next round", async () => {
  const room = makeRoom();
  const player = { id: "attacker", connected: true, powerReady: true, powerCharge: 3 };
  const target = { id: "target", connected: true, score: 100 };
  const state = {
    players: [player, target],
    mode: "quiz",
    phase: "playing",
    round: 1,
    hazards: {},
  };
  const result = await room.act(state, { id: player.id, role: "player" }, {
    type: "set-hazard",
    target: target.id,
    round: 2,
    hazardType: "steal",
  });
  assert.equal(result.result.scheduled, true);
  assert.equal(player.powerReady, false);
  assert.equal(player.powerCharge, 0);
  assert.equal(state.hazards[2][0].type, "steal");
});


test("blind-map state hides target, exact guesses and current-round score", async () => {
  const room = makeRoom();
  const token = "f".repeat(64);
  const player = {
    id: "mapper",
    tokenHash: await room.hash(token),
    connected: true,
    score: 275,
    mapGuessedRound: 1,
  };
  room.testValues.set("room", {
    code: "ABC234",
    status: "playing",
    mode: "blind_map",
    settings: {},
    phase: "playing",
    round: 1,
    players: [player],
    guesses: [{ playerId: player.id, lat: 50.08, lng: 14.42, at: 1234, points: 275 }],
    mapTarget: { name: "Secret target", coords: [50.08, 14.42] },
    strokes: [],
    reactions: [],
  });
  const response = await room.fetch(new Request("https://room/state", {
    headers: { authorization: "Bearer " + token },
  }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.mapTarget, null);
  assert.deepEqual(body.mapPrompt, { name: "Secret target", label: "Secret target", icon: "📍" });
  assert.deepEqual(body.guesses, [{ playerId: player.id, at: 1234 }]);
  assert.equal(body.players[0].score, 0);
  assert.equal(body.scores[player.id], 0);
  assert.equal(JSON.stringify(body).includes("coords"), false);
  assert.equal(JSON.stringify(body).includes("50.08"), false);
});

test("players who leave cannot continue reading room state", async () => {
  const room = makeRoom();
  const token = "e".repeat(64);
  const player = {
    id: "left-player",
    tokenHash: await room.hash(token),
    connected: false,
    leftAt: Date.now(),
  };
  room.testValues.set("room", {
    code: "ABC234",
    status: "playing",
    phase: "playing",
    players: [player],
  });
  const response = await room.fetch(new Request("https://room/state", {
    headers: { authorization: "Bearer " + token },
  }));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "UNAUTHORIZED");
});

test("Worker CORS preflight allows profile and custom-question methods", async () => {
  const response = await worker.fetch(new Request("https://game.example/api/profile/me", {
    method: "OPTIONS",
    headers: { Origin: "https://ukazcovis.netlify.app" },
  }), {
    ALLOWED_ORIGINS: "https://ukazcovis.netlify.app",
  });
  assert.equal(response.status, 204);
  const methods = response.headers.get("access-control-allow-methods");
  for (const method of ["PATCH", "PUT", "DELETE"]) {
    assert.ok(methods.includes(method));
  }
});


test("blind-map guess response does not disclose distance or points", async () => {
  const room = makeRoom();
  const player = { id: "mapper", connected: true, score: 0 };
  const state = {
    players: [player],
    mode: "blind_map",
    phase: "playing",
    round: 1,
    endsAt: Date.now() + 30000,
    mapTarget: { name: "Hidden", coords: [50, 14] },
    guesses: [],
  };
  const result = await room.act(state, { id: player.id, role: "player" }, {
    type: "map-guess",
    lat: 50.1,
    lng: 14.1,
  });
  assert.deepEqual(result.result, {
    accepted: true,
    waiting: false,
    revealed: true,
  });
  assert.equal(Object.hasOwn(result.result, "points"), false);
  assert.equal(Object.hasOwn(result.result, "distanceKm"), false);
  assert.equal(Object.hasOwn(result.result, "distanceBand"), false);
});


test("voluntarily leaving permanently revokes the room session", async () => {
  const room = makeRoom();
  const token = "d".repeat(64);
  const player = {
    id: "left-player",
    tokenHash: await room.hash(token),
    connected: false,
    leftAt: Date.now(),
  };
  const state = {
    hostHash: "not-host",
    displayHash: null,
    players: [player],
  };
  const request = new Request("https://room/action", {
    headers: { authorization: "Bearer " + token },
  });
  assert.equal(await room.identity(request, state), null);
});


test("quiz score is calculated by the server and post-answer risk or power changes are rejected", async () => {
  const room = makeRoom();
  const now = Date.now();
  const first = { id: "first", score: 100, riskStake: 25, connected: true, streak: 1, powerReady: true };
  const second = { id: "second", score: 50, riskStake: 10, connected: true };
  const state = {
    players: [first, second],
    mode: "quiz",
    status: "playing",
    phase: "playing",
    round: 1,
    settings: { timeLimit: 10, rounds: 5, finalRounds: 0, riskPoints: true },
    question: { id: "server-question", cat: "Zeměpis", q: "Test?", a: ["A", "B", "C", "D"], correct: 1 },
    questionStartedAt: now,
    endsAt: now + 10000,
    answers: {},
  };
  const accepted = await room.act(state, { id: first.id, role: "player" }, {
    type: "answer",
    answerIndex: 1,
    score: 999999,
    correct: false,
    gained: 999999,
  });
  assert.equal(accepted.result.waiting, true);
  assert.equal((await room.act(state, { id: first.id, role: "player" }, {
    type: "set-risk", stake: 0,
  })).error, "ALREADY_ANSWERED");
  assert.equal((await room.act(state, { id: first.id, role: "player" }, {
    type: "activate-power",
  })).error, "POWER_NOT_READY");

  const resolved = await room.act(state, { id: second.id, role: "player" }, {
    type: "answer", answerIndex: 0, score: -999999, correct: true,
  });
  assert.equal(resolved.result.waiting, false);
  assert.equal(state.phase, "reveal");
  const firstAnswer = state.answers[first.id];
  const expectedBase = 100 + Math.max(0, Math.ceil((state.endsAt - firstAnswer.at) / 1000)) * 10;
  assert.equal(first.score, 100 + expectedBase + 25);
  assert.equal(second.score, 40);
  assert.equal(state.lastResult.results.find(x => x.playerId === first.id).correct, true);
  assert.equal(state.lastResult.results.find(x => x.playerId === second.id).correct, false);
});

test("secret category is hidden from players in every public quiz field", async () => {
  const room = makeRoom();
  const playerToken = "c".repeat(64);
  const hostToken = "d".repeat(64);
  const state = {
    code: "ABC234",
    status: "playing",
    mode: "quiz",
    phase: "playing",
    round: 1,
    hostHash: await room.hash(hostToken),
    hostPlayerId: "host",
    displayHash: null,
    settings: { secretCategory: true, categories: ["Zeměpis"] },
    players: [{
      id: "player",
      tokenHash: await room.hash(playerToken),
      connected: true,
      score: 0,
    }],
    question: {
      id: "Zeměpis|Secret",
      cat: "Zeměpis",
      q: "Secret question?",
      a: ["A", "B", "C", "D"],
      correct: 2,
    },
    category: "Zeměpis",
    answers: {},
  };
  room.testValues.set("room", state);

  const playerResponse = await room.fetch(new Request("https://room/state", {
    headers: { authorization: "Bearer " + playerToken },
  }));
  const playerBody = await playerResponse.json();
  assert.equal(playerResponse.status, 200);
  assert.equal(playerBody.category, null);
  assert.equal(playerBody.modeState.category, null);
  assert.equal(playerBody.question.category, null);
  assert.equal(playerBody.question.id, null);
  assert.equal(Object.hasOwn(playerBody.question, "correct"), false);
  assert.equal(Object.hasOwn(playerBody.question, "correctIndex"), false);
  assert.equal(Object.hasOwn(playerBody.settings, "categories"), false);
  assert.equal(JSON.stringify(playerBody).includes("Zeměpis"), false);

  const hostResponse = await room.fetch(new Request("https://room/state", {
    headers: { authorization: "Bearer " + hostToken },
  }));
  const hostBody = await hostResponse.json();
  assert.equal(hostBody.question.category, "Zeměpis");
  assert.equal(hostBody.question.id, "Zeměpis|Secret");
});


test("quiz sabotage is scheduled server-side and point transfers are authoritative", async () => {
  const room = makeRoom();
  const attacker = { id: "attacker", name: "Attacker", score: 80, connected: true, powerReady: true, powerCharge: 3 };
  const target = { id: "target", name: "Target", score: 200, connected: true };
  const state = {
    players: [attacker, target],
    mode: "quiz",
    status: "playing",
    phase: "playing",
    round: 1,
    settings: { rounds: 5, finalRounds: 0, categories: ["Zeměpis"], categoryVote: false, timeLimit: 10 },
    question: { id: "q1", cat: "Zeměpis", q: "Q?", a: ["A", "B", "C", "D"], correct: 0 },
    questionStartedAt: Date.now(),
    endsAt: Date.now() + 10000,
    answers: {},
    usedQuestions: [],
  };
  const scheduled = await room.act(state, { id: attacker.id, role: "player" }, {
    type: "set-hazard", target: target.id, round: 2, hazardType: "steal",
  });
  assert.equal(scheduled.result.scheduled, true);
  assert.equal(attacker.powerReady, false);
  assert.equal(attacker.powerCharge, 0);
  assert.equal(attacker.sabotagesUsed, 1);

  state.phase = "reveal";
  const next = await room.act(state, { id: attacker.id, role: "host" }, { type: "next" });
  assert.equal(next.error, undefined);
  assert.equal(state.round, 2);
  assert.equal(target.score, 150);
  assert.equal(attacker.score, 130);
  assert.equal(state.hazards[2][0].applied, true);
});

test("server shield blocks scheduled sabotage without transferring points", async () => {
  const room = makeRoom();
  const attacker = { id: "attacker", score: 80, connected: true, powerReady: true, powerCharge: 3 };
  const target = { id: "target", score: 200, connected: true, shieldNextRound: true };
  const state = {
    players: [attacker, target],
    mode: "quiz",
    status: "playing",
    phase: "playing",
    round: 1,
    settings: { rounds: 5, finalRounds: 0, categories: ["Zeměpis"], categoryVote: false, timeLimit: 10 },
    question: { id: "q1", cat: "Zeměpis", q: "Q?", a: ["A", "B", "C", "D"], correct: 0 },
    questionStartedAt: Date.now(),
    endsAt: Date.now() + 10000,
    answers: {},
    usedQuestions: [],
    hazards: { 2: [{ target: target.id, attackerId: attacker.id, type: "bomb" }] },
  };
  state.phase = "reveal";
  await room.act(state, { id: attacker.id, role: "host" }, { type: "next" });
  assert.equal(target.score, 200);
  assert.equal(attacker.score, 80);
  assert.equal(target.shieldNextRound, false);
  assert.equal(target.shieldBlockedRound, 2);
  assert.equal(state.hazards[2][0].blocked, true);
});

test("second chance is enforced by the server and only grants one retry", async () => {
  const room = makeRoom();
  const player = { id: "retry-player", score: 100, connected: true, secondChanceNextRound: true, powerReady: true, powerCharge: 3 };
  const state = {
    players: [player],
    mode: "quiz",
    phase: "playing",
    round: 1,
    settings: { timeLimit: 10, rounds: 5, finalRounds: 0, riskPoints: true },
    question: { id: "q", cat: "Zeměpis", q: "Q?", a: ["A", "B", "C", "D"], correct: 2 },
    questionStartedAt: Date.now(),
    endsAt: Date.now() + 10000,
    answers: {},
  };
  const retry = await room.act(state, { id: player.id, role: "player" }, {
    type: "answer", answerIndex: 0,
  });
  assert.equal(retry.result.secondChance, true);
  assert.equal(state.answers[player.id], undefined);
  assert.equal((await room.act(state, { id: player.id, role: "player" }, { type: "set-risk", stake: 50 })).error, "ALREADY_ANSWERED");
  assert.equal((await room.act(state, { id: player.id, role: "player" }, { type: "activate-power" })).error, "POWER_NOT_READY");
  const final = await room.act(state, { id: player.id, role: "player" }, {
    type: "answer", answerIndex: 2,
  });
  assert.equal(final.result.waiting, false);
  assert.equal(state.phase, "reveal");
  assert.equal(player.secondChanceNextRound, false);
  assert.equal(state.lastResult.results[0].correct, true);
});

test("freeze challenge must be completed on the server before answering", async () => {
  const room = makeRoom();
  const player = { id: "frozen-player", score: 0, connected: true, freezeRound: 1, freezeTaps: 0 };
  const state = {
    players: [player],
    mode: "quiz",
    phase: "playing",
    round: 1,
    settings: { timeLimit: 10, rounds: 5, finalRounds: 0, riskPoints: false },
    question: { id: "q", cat: "Zeměpis", q: "Q?", a: ["A", "B", "C", "D"], correct: 0 },
    questionStartedAt: Date.now(),
    endsAt: Date.now() + 10000,
    answers: {},
  };
  const blocked = await room.act(state, { id: player.id, role: "player" }, {
    type: "answer", answerIndex: 0,
  });
  assert.equal(blocked.error, "FREEZE_NOT_BROKEN");
  for (let i = 0; i < 14; i++) {
    await room.act(state, { id: player.id, role: "player" }, { type: "freeze-tap" });
    if (i < 13) await new Promise(resolve => setTimeout(resolve, 85));
  }
  assert.equal(player.freezeSolvedRound, 1);
  const accepted = await room.act(state, { id: player.id, role: "player" }, {
    type: "answer", answerIndex: 0,
  });
  assert.equal(accepted.result.waiting, false);
  assert.equal(state.phase, "reveal");
});

test("time sabotage is enforced against the individual player's deadline", async () => {
  const room = makeRoom();
  const now = Date.now();
  const player = { id: "timed-player", score: 0, connected: true, timePenaltyRound: 1, timePenaltySeconds: 3 };
  const state = {
    players: [player],
    mode: "quiz",
    phase: "playing",
    round: 1,
    settings: { timeLimit: 10, rounds: 5, finalRounds: 0, riskPoints: false },
    question: { id: "q", cat: "Zeměpis", q: "Q?", a: ["A", "B", "C", "D"], correct: 0 },
    questionStartedAt: now - 8000,
    endsAt: now + 2000,
    answers: {},
  };
  const expired = await room.act(state, { id: player.id, role: "player" }, {
    type: "answer", answerIndex: 0,
  });
  assert.equal(expired.error, "TIME_EXPIRED");
});


test("classic quiz starts with only the host-selected categories and server-owned questions", async () => {
  const room = makeRoom();
  const host = { id: "quiz-host", name: "Host", connected: true, score: 0 };
  const state = {
    code: "ABC234",
    status: "waiting",
    phase: "lobby",
    hostPlayerId: host.id,
    players: [host],
    mode: "quiz",
    settings: {},
    usedQuestions: [],
  };
  const result = await room.act(state, { id: host.id, role: "host" }, {
    type: "start",
    mode: "quiz",
    settings: {
      timeLimit: 10,
      rounds: 12,
      finalRounds: 3,
      categoryVote: false,
      categories: ["Zeměpis"],
    },
  });
  assert.equal(result.error, undefined);
  assert.equal(state.phase, "playing");
  assert.equal(state.round, 1);
  assert.equal(state.settings.rounds, 12);
  assert.equal(state.question.cat, "Zeměpis");
  assert.equal(Object.hasOwn(state.question, "correct"), true);
});

test("custom quiz questions are loaded from D1 for the host, not from browser payloads", async () => {
  const room = makeRoom();
  const host = { id: "00000000-0000-4000-8000-000000000001", name: "Host", connected: true, score: 0 };
  let boundId = null;
  room.env.DB = {
    prepare(sql) {
      return {
        bind(id) {
          boundId = id;
          return {
            async all() {
              return { results: [{
                id: "custom-q-1",
                category: "Vlastní otázky",
                question: "Která možnost je správná?",
                answers_json: JSON.stringify(["A", "B", "C", "D"]),
                correct_index: 2,
              }] };
            },
          };
        },
      };
    },
  };
  const state = {
    code: "ABC234",
    status: "waiting",
    phase: "lobby",
    hostPlayerId: host.id,
    players: [host],
    mode: "quiz",
    settings: {},
    usedQuestions: [],
  };
  await room.act(state, { id: host.id, role: "host" }, {
    type: "start",
    mode: "quiz",
    settings: { timeLimit: 10, rounds: 5, categories: ["Vlastní otázky"] },
  });
  assert.equal(boundId, host.id);
  assert.equal(state.question.cat, "Vlastní otázky");
  assert.deepEqual(state.question.a, ["A", "B", "C", "D"]);
  assert.equal(state.question.correct, 2);
});

test("final duel locks out spectators and applies server-side final multipliers", async () => {
  const room = makeRoom();
  const spectator = { id: "spectator", score: 10, connected: true };
  const finalist = { id: "finalist", score: 20, connected: true };
  const leader = { id: "leader", score: 30, connected: true };
  const state = {
    players: [spectator, finalist, leader],
    hostPlayerId: leader.id,
    mode: "quiz",
    status: "playing",
    phase: "reveal",
    round: 9,
    settings: {
      rounds: 12,
      finalRounds: 3,
      duelFinal: true,
      categoryVote: false,
      categories: ["Zeměpis"],
      timeLimit: 10,
      riskPoints: false,
    },
    usedQuestions: [],
    answers: {},
    hazards: {},
  };
  await room.act(state, { id: leader.id, role: "host" }, { type: "next" });
  assert.equal(state.round, 10);
  assert.deepEqual(state.duelPlayerIds.sort(), ["finalist", "leader"]);
  assert.equal(state.finalMultipliers[spectator.id], undefined);
  assert.equal(state.finalMultipliers[finalist.id], 2);
  assert.equal(state.finalMultipliers[leader.id], 3);
  const denied = await room.act(state, { id: spectator.id, role: "player" }, {
    type: "answer", answerIndex: state.question.correct,
  });
  assert.equal(denied.error, "FINAL_DUEL_SPECTATOR");
  const correct = state.question.correct;
  const first = await room.act(state, { id: leader.id, role: "host" }, {
    type: "answer", answerIndex: correct,
  });
  assert.equal(first.result.waiting, true);
  const second = await room.act(state, { id: finalist.id, role: "player" }, {
    type: "answer", answerIndex: correct,
  });
  assert.equal(second.result.waiting, false);
  const leaderResult = state.lastResult.results.find(x => x.playerId === leader.id);
  const finalistResult = state.lastResult.results.find(x => x.playerId === finalist.id);
  assert.ok(leaderResult.gained > finalistResult.gained);
  assert.equal(state.roundHistory.length, 2);
  assert.equal(spectator.roundsPlayed, undefined);
});


test("server category vote automatically resolves and creates the next authoritative question", async () => {
  const room = makeRoom();
  const host = { id: "vote-host", name: "Host", connected: true, score: 0 };
  const state = {
    code: "ABC234",
    status: "waiting",
    phase: "lobby",
    hostPlayerId: host.id,
    players: [host],
    mode: "quiz",
    settings: {},
    usedQuestions: [],
  };
  await room.act(state, { id: host.id, role: "host" }, {
    type: "start",
    mode: "quiz",
    settings: {
      timeLimit: 10,
      rounds: 12,
      categoryVote: true,
      categories: ["Zeměpis"],
    },
  });
  assert.equal(state.phase, "vote");
  assert.deepEqual(state.voteOptions, ["Zeměpis"]);
  state.voteDeadline = Date.now() - 1;
  room.testValues.set("room", state);
  await room.alarm();
  const saved = room.testValues.get("room");
  assert.equal(saved.phase, "playing");
  assert.equal(saved.question.cat, "Zeměpis");
  assert.ok(saved.endsAt > Date.now());
});


test("pausing and resuming preserves the remaining server timer", async () => {
  const room = makeRoom();
  const host = { id: "host", connected: true };
  const now = Date.now();
  const state = {
    players: [host],
    hostPlayerId: host.id,
    mode: "quiz",
    phase: "playing",
    round: 1,
    question: { id: "q", cat: "Zeměpis", q: "Q?", a: ["A", "B", "C", "D"], correct: 0 },
    questionStartedAt: now - 2000,
    endsAt: now + 10000,
    settings: { timeLimit: 12, rounds: 5, finalRounds: 0 },
    answers: {},
  };
  const paused = await room.act(state, { id: host.id, role: "host" }, { type: "pause" });
  assert.equal(paused.result.paused, true);
  state.pausedAt = Date.now() - 5000;
  state.questionStartedAt = state.pausedAt - 2000;
  const resumed = await room.act(state, { id: host.id, role: "host" }, { type: "resume" });
  assert.equal(resumed.result.resumed, true);
  assert.equal(state.phase, "playing");
  const elapsed = Date.now() - state.questionStartedAt;
  assert.ok(elapsed >= 1500 && elapsed <= 2500);
  assert.ok(state.endsAt > Date.now() + 9000);
});

test("host cannot skip a quiz question after any player has answered", async () => {
  const room = makeRoom();
  const host = { id: "host", connected: true };
  const player = { id: "player", connected: true };
  const state = {
    players: [host, player],
    hostPlayerId: host.id,
    mode: "quiz",
    phase: "playing",
    round: 1,
    settings: { timeLimit: 10, categories: ["Zeměpis"] },
    question: { id: "q", cat: "Zeměpis", q: "Q?", a: ["A", "B", "C", "D"], correct: 0 },
    questionStartedAt: Date.now(),
    endsAt: Date.now() + 10000,
    answers: { player: { answerIndex: 0, at: Date.now() } },
  };
  const result = await room.act(state, { id: host.id, role: "host" }, {
    type: "skip-question",
  });
  assert.equal(result.error, "ROUND_ALREADY_ANSWERED");
});


test("50/50 hidden answers are selected server-side and never include the correct answer", async () => {
  const room = makeRoom();
  const target = { id: "target", connected: true, tokenHash: await room.hash("b".repeat(64)) };
  const observer = { id: "observer", connected: true, tokenHash: await room.hash("c".repeat(64)) };
  const state = {
    code: "ABC234",
    status: "playing",
    mode: "quiz",
    phase: "playing",
    round: 1,
    hostHash: "not-host",
    players: [target, observer],
    settings: {},
    question: { id: "q", cat: "Zeměpis", q: "Q?", a: ["A", "B", "C", "D"], correct: 2 },
    hazards: { 1: [{ target: target.id, attackerId: observer.id, type: "half", blocked: false }] },
    answers: {},
  };
  room.prepareQuestionEffects(state);
  assert.equal(target.halfHiddenIndices.length, 2);
  assert.equal(target.halfHiddenIndices.includes(2), false);
  room.testValues.set("room", state);
  const targetResponse = await room.fetch(new Request("https://room/state", {
    headers: { authorization: "Bearer " + "b".repeat(64) },
  }));
  const targetBody = await targetResponse.json();
  assert.deepEqual(targetBody.players.find(p => p.id === target.id).hiddenAnswerIndices, target.halfHiddenIndices);
  const observerResponse = await room.fetch(new Request("https://room/state", {
    headers: { authorization: "Bearer " + "c".repeat(64) },
  }));
  const observerBody = await observerResponse.json();
  assert.equal(observerBody.players.find(p => p.id === target.id).hiddenAnswerIndices, undefined);
});


test("achievement-locked sabotage types require persisted D1 unlock thresholds", async () => {
  const room = makeRoom();
  let stats = { total_sabotages_used: 14, best_score: 1999 };
  room.env.DB = {
    prepare() {
      return {
        bind() {
          return { async first() { return stats; } };
        },
      };
    },
  };
  const attacker = { id: "attacker", connected: true, powerReady: true, powerCharge: 3 };
  const target = { id: "target", connected: true, score: 200 };
  const state = {
    players: [attacker, target],
    mode: "quiz",
    phase: "playing",
    round: 1,
    hazards: {},
  };
  const bombLocked = await room.act(state, { id: attacker.id, role: "player" }, {
    type: "set-hazard", target: target.id, round: 2, hazardType: "bomb",
  });
  assert.equal(bombLocked.error, "LOCKED_HAZARD_TYPE");
  const chaosLocked = await room.act(state, { id: attacker.id, role: "player" }, {
    type: "set-hazard", target: target.id, round: 2, hazardType: "chaos",
  });
  assert.equal(chaosLocked.error, "LOCKED_HAZARD_TYPE");
  assert.equal(attacker.powerReady, true);
  stats = { total_sabotages_used: 15, best_score: 2000 };
  const unlocked = await room.act(state, { id: attacker.id, role: "player" }, {
    type: "set-hazard", target: target.id, round: 2, hazardType: "bomb",
  });
  assert.equal(unlocked.result.scheduled, true);
});


test("arbitrary room join is edge-rate-limited before a room Durable Object is created", async () => {
  let roomObjectLookups = 0;
  const env = {
    GAME_ROOMS: {
      idFromName(name) { return name; },
      get(id) {
        if (String(id).startsWith("rate:join:")) {
          return { fetch: async () => new Response(JSON.stringify({ ok: false, error: "RATE_LIMITED" }), { status: 429 }) };
        }
        roomObjectLookups++;
        return { fetch: async () => new Response(JSON.stringify({ ok: false, error: "ROOM_NOT_FOUND" }), { status: 404 }) };
      }
    }
  };
  const response = await worker.fetch(new Request("https://game.test/api/rooms/ZZZZZZ/join", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.9" },
    body: JSON.stringify({ name: "Attacker" })
  }), env);
  assert.equal(response.status, 429);
  assert.equal(roomObjectLookups, 0);
});

test("profile endpoints are rate-limited before querying identity or D1", async () => {
  const env = {
    GAME_ROOMS: {
      idFromName(name) { return name; },
      get(id) {
        assert.equal(id, "rate:profile:192.0.2.10");
        return { fetch: async () => new Response(JSON.stringify({ ok: false, error: "RATE_LIMITED" }), { status: 429 }) };
      }
    }
  };
  const response = await worker.fetch(new Request("https://game.test/api/profile/me", {
    headers: { authorization: "Bearer " + "a".repeat(64), "CF-Connecting-IP": "192.0.2.10" }
  }), env);
  assert.equal(response.status, 429);
});

test("expired rooms stop retrying failed D1 completion writes and are deleted", async () => {
  const room = makeRoom();
  room.env.DB = { prepare() { throw new Error("D1 unavailable"); } };
  room.testValues.set("room", {
    code: "ABC234", status: "finished", phase: "end", expiresAt: Date.now() - 1,
    persistenceAttempts: 8, players: []
  });
  await room.alarm();
  assert.equal(room.testValues.has("room"), false);
});

test("drawing storage is bounded by stroke count and total point count", async () => {
  const room = makeRoom();
  const drawer = { id: "drawer", connected: true, score: 0 };
  const state = {
    players: [drawer], mode: "drawing", phase: "playing", drawerId: drawer.id,
    answer: "Praha", endsAt: Date.now() + 30000,
    strokes: Array.from({ length: 120 }, () => ({ points: Array.from({ length: 120 }, () => ({ x: 0.5, y: 0.5 })) }))
  };
  const result = await room.act(state, { id: drawer.id, role: "player" }, {
    type: "stroke", points: Array.from({ length: 120 }, () => ({ x: 0.2, y: 0.8 }))
  });
  assert.equal(result.error, undefined);
  assert.ok(state.strokes.length <= 120);
  assert.ok(state.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0) <= 6000);
});


test("left and kicked players do not consume active room capacity", async () => {
  const room = makeRoom();
  const players = Array.from({ length: 19 }, (_, index) => ({
    id: "active-" + index, name: "Active", connected: true, joinedAt: Date.now(), lastSeenAt: Date.now()
  }));
  players.push({ id: "left", name: "Left", connected: false, leftAt: Date.now(), joinedAt: Date.now() });
  room.testValues.set("room", {
    code: "ABC234", status: "waiting", phase: "lobby", players,
    expiresAt: Date.now() + 60_000, hostPlayerId: "active-0"
  });
  const response = await room.fetch(new Request("https://room/join", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.11" },
    body: JSON.stringify({ name: "Replacement", playerId: "replacement" })
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
  assert.equal(room.testValues.get("room").players.length, 21);
});


test("profile PATCH rejects oversized JSON before issuing a profile update", async () => {
  let profileWrites = 0;
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              return sql.includes("SELECT i.player_id") ? { playerId: "player-1", displayName: "Player" } : null;
            },
            async run() {
              if (sql.includes("UPDATE players SET display_name")) profileWrites++;
              return { meta: { changes: 0 } };
            }
          };
        }
      };
    }
  };
  const payload = JSON.stringify({ displayName: "Player", extra: "x".repeat(17_000) });
  const response = await handleProfileRequest(new Request("https://game.test/api/profile/me", {
    method: "PATCH",
    headers: { authorization: "Bearer " + "d".repeat(64), "content-type": "application/json", "content-length": String(new TextEncoder().encode(payload).length) },
    body: payload
  }), { DB: db });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "INVALID_JSON");
  assert.equal(profileWrites, 0);
});

test("profile PATCH rejects non-HTTPS avatar URLs", async () => {
  let profileWrites = 0;
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              return sql.includes("SELECT i.player_id") ? { playerId: "player-1", displayName: "Player" } : null;
            },
            async run() {
              if (sql.includes("UPDATE players SET display_name")) profileWrites++;
              return { meta: { changes: 0 } };
            }
          };
        }
      };
    }
  };
  const response = await handleProfileRequest(new Request("https://game.test/api/profile/me", {
    method: "PATCH",
    headers: { authorization: "Bearer " + "e".repeat(64), "content-type": "application/json" },
    body: JSON.stringify({ displayName: "Player", avatarUrl: "javascript:alert(1)" })
  }), { DB: db });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "INVALID_AVATAR");
  assert.equal(profileWrites, 0);
});

test("rivalry stats preserve two opponents with the same display name", async () => {
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              if (sql.includes("SELECT i.player_id")) return { playerId: "self", displayName: "Me" };
              if (sql.includes("SELECT p.display_name")) return {
                display_name: "Me", games_played: 4, games_won: 2, total_points: 900,
                best_score: 300, best_streak: 3, total_correct: 8, total_sabotages_used: 0,
                map_games_played: 0, map_best_points: 0, map_best_hits: 0,
                map_total_hits: 0, map_total_points: 0, updated_at: null
              };
              return null;
            },
            async all() {
              if (sql.includes("SELECT category, played")) return { results: [] };
              if (sql.includes("FROM rivalries")) return { results: [
                { playerId: "opponent-1", displayName: "Alex", games: 2, wins: 1, losses: 1, ties: 0 },
                { playerId: "opponent-2", displayName: "Alex", games: 3, wins: 2, losses: 1, ties: 0 }
              ] };
              return { results: [] };
            },
            async run() { return { meta: { changes: 0 } }; }
          };
        }
      };
    }
  };
  const response = await handleStatsRequest(new Request("https://game.test/api/stats/me", {
    headers: { authorization: "Bearer " + "f".repeat(64) }
  }), { DB: db });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(Object.keys(body.stats.rivalries).length, 2);
  assert.ok(body.stats.rivalries["opponent-1"]);
  assert.ok(body.stats.rivalries["opponent-2"]);
});


test("a stale disconnected player can rejoin a waiting room without a voluntary leave marker", async () => {
  const room = makeRoom();
  room.testValues.set("room", {
    code: "ABC234", status: "waiting", phase: "lobby", hostPlayerId: "host",
    players: [
      { id: "host", name: "Host", connected: true, joinedAt: Date.now(), lastSeenAt: Date.now() },
      { id: "guest", name: "Guest", connected: false, joinedAt: Date.now(), lastSeenAt: Date.now() - 60_000 }
    ],
    expiresAt: Date.now() + 60_000
  });
  const response = await room.fetch(new Request("https://room/join", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.12" },
    body: JSON.stringify({ name: "Guest back", playerId: "guest" })
  }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.rejoined, true);
  assert.equal(body.playerId, "guest");
  const saved = room.testValues.get("room").players.find(player => player.id === "guest");
  assert.equal(saved.connected, true);
  assert.equal(saved.leftAt, null);
});


test("readiness endpoint requires the persistent identity table", async () => {
  const requiredTables = [
    "players", "player_stats", "player_category_stats", "games", "game_players",
    "game_round_results", "rivalries", "custom_questions", "achievements",
    "player_achievements", "question_usage", "migration_imports", "game_completion_events"
  ];
  const requiredColumns = [
    "player_id", "games_played", "games_won", "total_points", "best_score",
    "current_streak", "best_streak", "total_correct", "total_sabotages_used",
    "total_rounds", "map_games_played", "map_best_points", "map_best_hits",
    "map_total_hits", "map_total_points", "updated_at"
  ];
  const env = {
    DB: {
      prepare(sql) {
        return {
          async first() { return { ok: 1 }; },
          async all() {
            if (sql.includes("sqlite_master")) return { results: requiredTables.map(name => ({ name })) };
            if (sql.includes("PRAGMA table_info")) return { results: requiredColumns.map(name => ({ name })) };
            return { results: [] };
          }
        };
      }
    },
    GAME_ROOMS: {
      idFromName(name) { return name; },
      get() {
        return { fetch: async () => new Response(JSON.stringify({ ok: true, service: "game-room" }), { status: 200 }) };
      }
    }
  };
  const response = await worker.fetch(new Request("https://game.test/api/health/ready"), env);
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.ok, false);
  assert.equal(body.checks.d1.error, "D1_SCHEMA_INCOMPLETE");
});


test("Worker rejects browser requests from origins outside the explicit allowlist", async () => {
  const response = await worker.fetch(new Request("https://game.example/api/health", {
    headers: { Origin: "https://attacker.example" },
  }), { ALLOWED_ORIGINS: "https://ukazcovis.netlify.app" });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { ok: false, error: "ORIGIN_NOT_ALLOWED" });
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("Worker permits the configured frontend origin and returns exact CORS origin", async () => {
  const response = await worker.fetch(new Request("https://game.example/api/health", {
    headers: { Origin: "https://ukazcovis.netlify.app" },
  }), { ALLOWED_ORIGINS: "https://ukazcovis.netlify.app" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://ukazcovis.netlify.app");
});

test("Worker rejects malformed identity authorization instead of silently creating an anonymous identity", async () => {
  const values = new Map();
  const stub = { async fetch() { return Response.json({ ok: true }); } };
  const env = {
    ALLOWED_ORIGINS: "https://ukazcovis.netlify.app",
    DB: { prepare(sql) { return { bind() { return this; }, async run() { return { meta: { changes: 1 } }; } }; } },
    GAME_ROOMS: { idFromName() { return "rate"; }, get() { return stub; } },
  };
  const response = await worker.fetch(new Request("https://game.example/api/identity", {
    method: "POST",
    headers: { Authorization: "Bearer invalid-token" },
  }), env);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { ok: false, error: "INVALID_IDENTITY" });
});

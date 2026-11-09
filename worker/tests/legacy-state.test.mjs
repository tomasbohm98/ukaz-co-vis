import test from "node:test";
import assert from "node:assert/strict";
import { GameRoom } from "../worker.js";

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

test("legacy host metadata writes are rejected", async () => {
  const room = makeRoom();
  const state = { players: [{ id: "host" }] };
  const result = await room.act(state, { id: "host", role: "host" }, {
    type: "classic-meta",
    meta: { phase: "playing", score: 999999, answer: "forged" },
  });
  assert.deepEqual(result, { error: "LEGACY_CLIENT_STATE_DISABLED", status: 410 });
  assert.equal(state.classicMeta, undefined);
});

test("legacy player profile writes cannot forge score or game state", async () => {
  const room = makeRoom();
  const player = { id: "player-1", score: 25, name: "Player" };
  const state = { players: [player] };
  const result = await room.act(state, { id: player.id, role: "player" }, {
    type: "classic-player",
    data: { score: 999999, correctCount: 1000, powerReady: true, name: "Attacker" },
  });
  assert.deepEqual(result, { error: "LEGACY_CLIENT_STATE_DISABLED", status: 410 });
  assert.equal(player.score, 25);
  assert.equal(player.name, "Player");
  assert.equal(player.classicData, undefined);
});

test("typed profile updates cannot modify score or game fields", async () => {
  const room = makeRoom();
  const player = { id: "player-2", score: 80, name: "Old", powerReady: false };
  const state = { players: [player] };
  const result = await room.act(state, { id: player.id, role: "player" }, {
    type: "profile",
    name: "New Name",
    avatar: "🦉",
    score: 1000000,
    powerReady: true,
  });
  assert.deepEqual(result, { result: { updated: true } });
  assert.equal(player.name, "New Name");
  assert.equal(player.avatar, "🦉");
  assert.equal(player.score, 80);
  assert.equal(player.powerReady, false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { GameRoom } from "../worker/worker.js";

function makeRoom() {
  const values = new Map();
  const alarms = [];
  const ctx = {
    storage: {
      get: async (key) => values.get(key),
      put: async (key, value) => values.set(key, structuredClone(value)),
      setAlarm: async (time) => alarms.push(time),
      getAlarm: async () => alarms.at(-1) ?? null,
    },
    blockConcurrencyWhile: (fn) => fn(),
  };
  return { room: new GameRoom(ctx, {}), values, alarms };
}

test("host token resolves to the host player's UUID and keeps host permissions", async () => {
  const { room } = makeRoom();
  const token = "a".repeat(64);
  const hash = await room.hash(token);
  const state = { hostHash: hash, hostPlayerId: "host-player-uuid", players: [{ id: "host-player-uuid", tokenHash: hash }] };
  const identity = await room.identity(new Request("https://room/state", { headers: { Authorization: `Bearer ${token}` } }), state);
  assert.deepEqual(identity, { id: "host-player-uuid", role: "host" });
  assert.ok(room.player(state, identity.id));
  assert.equal(room.host(identity), true);
});

test("unknown bearer token is rejected", async () => {
  const { room } = makeRoom();
  const state = { hostHash: "0".repeat(64), hostPlayerId: "host", players: [] };
  const identity = await room.identity(new Request("https://room/state", { headers: { Authorization: `Bearer ${"b".repeat(64)}` } }), state);
  assert.equal(identity, null);
});

test("malformed authorization is rejected", async () => {
  const { room } = makeRoom();
  const identity = await room.identity(new Request("https://room/state", { headers: { Authorization: "Bearer invalid" } }), { hostHash: "0".repeat(64), players: [] });
  assert.equal(identity, null);
});

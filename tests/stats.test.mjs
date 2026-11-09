import test from "node:test";
import assert from "node:assert/strict";
import { handleStatsRequest } from "../worker/stats.js";

function fakeDb(rows) {
  const queries = [];
  return {
    queries,
    prepare(sql) {
      queries.push(sql);
      return {
        bind(...values) {
          return {
            first: async () => ({ playerId: "player-1", displayName: "Tester" }),
            run: async () => ({ meta: { changes: 0 } }),
            all: async () => ({ results: rows })
          };
        }
      };
    }
  };
}

test("Blind Map leaderboard ranks D1 map statistics and requires identity", async () => {
  const db = fakeDb([
    { id: "p1", name: "První", gamesPlayed: 4, bestScore: 1800, bestHits: 9, totalScore: 5200, totalHits: 31 },
    { id: "p2", name: "Druhý", gamesPlayed: 2, bestScore: 1400, bestHits: 7, totalScore: 2600, totalHits: 14 }
  ]);
  const token = "a".repeat(64);
  const response = await handleStatsRequest(new Request(
    "https://game.test/api/stats/leaderboard?mode=map&limit=15",
    { headers: { Authorization: `Bearer ${token}` } }
  ), { DB: db });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.mode, "map");
  assert.equal(body.players.length, 2);
  assert.equal(body.players[0].bestScore, 1800);
  const query = db.queries.find(sql => sql.includes("map_best_points"));
  assert.ok(query);
  assert.match(query, /ORDER BY bestScore DESC, bestHits DESC/);
  assert.match(query, /map_games_played/);
});

test("Blind Map leaderboard rejects unsupported modes", async () => {
  const db = fakeDb([]);
  const response = await handleStatsRequest(new Request(
    "https://game.test/api/stats/leaderboard?mode=unknown",
    { headers: { Authorization: `Bearer ${"b".repeat(64)}` } }
  ), { DB: db });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "INVALID_LEADERBOARD_MODE");
});

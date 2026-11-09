import test from "node:test";
import assert from "node:assert/strict";
import { persistCompletedGame } from "../worker/results.js";

test("completed-game persistence binds the completion ledger ID at the correct SQL parameter", async () => {
  const batched = [];
  const db = {
    prepare(sql) {
      return {
        sql,
        bind(...args) {
          return {
            sql,
            args,
            async all() {
              if (sql.includes("SELECT id FROM players WHERE id IN")) {
                return { results: [{ id: "p1" }, { id: "p2" }] };
              }
              return { results: [] };
            }
          };
        }
      };
    },
    async batch(statements) {
      batched.push(...statements);
      return statements.map(() => ({ success: true }));
    }
  };

  const room = {
    code: "ABC234",
    status: "finished",
    mode: "quiz",
    createdAt: 1_800_000_000_000,
    updatedAt: 1_800_000_001_000,
    round: 5,
    settings: { rounds: 5 },
    hostPlayerId: "p1",
    players: [
      { id: "p1", score: 120, correctCount: 3, sabotagesUsed: 2, roundsPlayed: 5 },
      { id: "p2", score: 80, correctCount: 2, sabotagesUsed: 0, roundsPlayed: 5, connected: false }
    ],
    roundHistory: [
      { round: 1, mode: "quiz", playerId: "p1", category: "Zeměpis", questionId: "q1", answerIndex: 2, correctIndex: 2, answered: true, correct: true, pointsDelta: 150 },
      { round: 1, mode: "quiz", playerId: "p2", category: "Zeměpis", questionId: "q1", answerIndex: 0, correctIndex: 2, answered: true, correct: false, pointsDelta: -20 }
    ]
  };

  const result = await persistCompletedGame(db, room);
  assert.equal(result.persisted, true);
  assert.equal(result.players, 2);

  const rivalry = batched.find(x => x.sql.includes("INSERT INTO rivalries"));
  assert.ok(rivalry, "rivalry statement should be included");
  assert.match(rivalry.sql, /game_id=\?6 AND applied_at IS NULL/);
  assert.equal(rivalry.args.length, 6);
  assert.equal(rivalry.args[5], result.gameId);

  const stats = batched.find(x => x.sql.includes("INSERT INTO player_stats"));
  assert.ok(stats, "aggregate stats statement should be included");
  assert.match(stats.sql, /game_id=\?12 AND applied_at IS NULL/);
  assert.equal(stats.args.length, 12);
  assert.equal(stats.args[6], 2);
  assert.equal(stats.args[11], result.gameId);
  assert.match(stats.sql, /total_sabotages_used=total_sabotages_used\+excluded.total_sabotages_used/);
  const roundResult = batched.find(x => x.sql.includes("INSERT OR IGNORE INTO game_round_results"));
  assert.ok(roundResult, "per-round server results should be persisted");
  assert.equal(roundResult.args[0], result.gameId + ":round:1:player:p1");
  const category = batched.find(x => x.sql.includes("INSERT INTO player_category_stats"));
  assert.ok(category, "category aggregates should be persisted");
  assert.equal(category.args[0], "p1");
  assert.equal(category.args[1], "Zeměpis");
  assert.equal(category.args[2], 1);
});

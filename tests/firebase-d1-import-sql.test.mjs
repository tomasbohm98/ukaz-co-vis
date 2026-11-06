import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildMigrationSql } from "../scripts/firebase-d1-import.mjs";

test("generated Firebase import SQL executes against the actual D1 migration schema",()=>{
  const db=new DatabaseSync(":memory:");
  try {
    for(const path of [
      "../worker/migrations/0001_initial.sql",
      "../worker/migrations/0002_player_identities.sql",
      "../worker/migrations/0003_completion_ledger.sql",
      "../worker/migrations/0004_extended_player_stats.sql"
    ]) db.exec(readFileSync(new URL(path,import.meta.url),"utf8"));

    const source={
      playerStats:{
        alice:{displayName:"Alice",gamesPlayed:12,wins:5,bestScore:900,totalScore:4200,totalCorrect:55,totalSabotagesUsed:3,bestStreakEver:7,lastPlayed:1790000000000,categoryCounts:{Historie:4,Věda:2},rivalries:{bob:{displayName:"Bob",games:8,wins:5,losses:2,ties:1}}},
        bob:{displayName:"Bob",gamesPlayed:8,wins:2,bestScore:700,totalScore:2100,totalCorrect:31,totalSabotagesUsed:1,bestStreakEver:4,categoryCounts:{Sport:3},rivalries:{alice:{displayName:"Alice",games:8,wins:2,losses:5,ties:1}}}
      }
    };
    const bytes=Buffer.from(JSON.stringify(source));
    const built=buildMigrationSql(source,bytes);
    db.exec(built.sql);

    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM players").get().n,2);
    assert.equal(db.prepare("SELECT games_played AS n FROM player_stats s JOIN players p ON p.id=s.player_id WHERE p.display_name='Alice'").get().n,12);
    assert.equal(db.prepare("SELECT total_correct AS n FROM player_stats s JOIN players p ON p.id=s.player_id WHERE p.display_name='Alice'").get().n,55);
    assert.equal(db.prepare("SELECT played AS n FROM player_category_stats c JOIN players p ON p.id=c.player_id WHERE p.display_name='Alice' AND category='Historie'").get().n,4);
    const rivalry=db.prepare("SELECT games_together,low_wins,high_wins,draws FROM rivalries").get();
    const aliceId="legacy_"+(await import("node:crypto")).createHash("sha256").update("player:alice").digest("hex").slice(0,32);\n    const lowWins=aliceId < "legacy_"+(await import("node:crypto")).createHash("sha256").update("player:bob").digest("hex").slice(0,32) ? 5 : 2;\n    assert.deepEqual({...rivalry},{games_together:8,low_wins:lowWins,high_wins:7-lowWins,draws:1});
    assert.equal(db.prepare("SELECT status FROM migration_imports WHERE id=?").get(built.importId).status,"completed");

    // Reapplying the exact same export must not double-import or double-count.
    db.exec(built.sql);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM players").get().n,2);
    assert.equal(db.prepare("SELECT games_played AS n FROM player_stats s JOIN players p ON p.id=s.player_id WHERE p.display_name='Alice'").get().n,12);
  } finally {
    db.close();
  }
});

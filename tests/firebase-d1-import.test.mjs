import test from "node:test";
import assert from "node:assert/strict";
import { buildMigrationSql } from "../scripts/firebase-d1-import.mjs";
import { createHash } from "node:crypto";

test("maps legacy player stats, categories and rivalries into D1 with idempotent import ledger",()=>{
  const source={
    alice:{displayName:"Alice",gamesPlayed:12,wins:5,bestScore:900,totalScore:4200,totalCorrect:55,totalSabotagesUsed:3,bestStreakEver:7,lastPlayed:1790000000000,categoryCounts:{Historie:4,Věda:2},rivalries:{bob:{displayName:"Bob",games:8,wins:5,losses:2,ties:1}}},
    bob:{displayName:"Bob",gamesPlayed:8,wins:2,bestScore:700,totalScore:2100,totalCorrect:31,totalSabotagesUsed:1,bestStreakEver:4,categoryCounts:{Sport:3},rivalries:{alice:{displayName:"Alice",games:8,wins:2,losses:5,ties:1}}}
  };
  const bytes=Buffer.from(JSON.stringify({playerStats:source}));
  const out=buildMigrationSql({playerStats:source},bytes);
  assert.equal(out.profiles,2);
  assert.equal(out.placeholderRivals,0);
  assert.equal(out.rivalries,1);
  assert.match(out.sql,/firebase:playerStats/);
  assert.match(out.sql,/games_played/);
  assert.match(out.sql,/player_category_stats/);
  assert.match(out.sql,/INSERT INTO rivalries/);
  assert.match(out.sql,/status='completed'/);
  assert.match(out.sql,/INSERT OR IGNORE INTO migration_imports/);
  assert.equal(out.checksum,createHash("sha256").update(bytes).digest("hex"));
});

test("creates a placeholder profile when a rivalry points to a player absent from playerStats",()=>{
  const source={alice:{displayName:"Alice",rivalries:{ghost:{displayName:"Ghost",games:2,wins:1,losses:1,ties:0}}}};
  const out=buildMigrationSql(source,Buffer.from(JSON.stringify(source)));
  assert.equal(out.profiles,1);
  assert.equal(out.placeholderRivals,1);
  assert.equal(out.rivalries,1);
  assert.match(out.sql,/Ghost/);
});

test("rejects malformed exports and normalized-name collisions",()=>{
  assert.throws(()=>buildMigrationSql([],Buffer.from("[]")),/object/);
  assert.throws(()=>buildMigrationSql({a:{displayName:"Petr"},b:{displayName:"Petr"}},Buffer.from("{}")),/Duplicate normalized/);
});

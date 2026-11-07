import test from "node:test";
import assert from "node:assert/strict";
import { issueOrResolveIdentity, findIdentityByToken } from "../worker/identity.js";

function fakeDb(){
  const players=new Map(),identities=new Map(),stats=new Set();let playerTouchWrites=0;
  function statement(sql,args=[]){
    return {
      bind(...values){args=values;return this},
      async first(){
        if(sql.includes("FROM player_identities")) {
          const row=identities.get(args[0]);
          if(!row||row.revoked_at)return null;
          const p=players.get(row.player_id);
          return p?{playerId:p.id,displayName:p.display_name}:null;
        }
        return null;
      },
      async run(){
        if(sql.startsWith("INSERT INTO players"))players.set(args[0],{id:args[0],display_name:"Hráč",normalized_name:args[1]});
        else if(sql.startsWith("INSERT INTO player_stats"))stats.add(args[0]);
        else if(sql.startsWith("INSERT INTO player_identities"))identities.set(args[0],{player_id:args[1],revoked_at:null});
        else if(sql.startsWith("UPDATE player_identities")){const row=identities.get(args[0]);const changed=!!row&&row.last_seen_at!=="now";if(changed)row.last_seen_at="now";return {success:true,meta:{changes:changed?1:0}}}
        else if(sql.startsWith("UPDATE players")){const row=players.get(args[0]);if(row)row.last_seen_at="now";playerTouchWrites++;}
        return {success:true,meta:{changes:0}};
      }
    };
  }
  return {players,identities,stats,get playerTouchWrites(){return playerTouchWrites},prepare:sql=>statement(sql),batch:async statements=>{for(const s of statements)await s.run()}};
}

test("new browser identity creates a player, stats row and stores only a token hash",async()=>{
  const db=fakeDb();
  const result=await issueOrResolveIdentity(db);
  assert.equal(result.created,true);
  assert.match(result.identityToken,/^[a-f0-9]{64}$/);
  assert.ok(db.players.has(result.playerId));
  assert.ok(db.stats.has(result.playerId));
  assert.equal(db.identities.size,1);
  assert.equal(db.identities.has(result.identityToken),false);
});

test("same identity token resolves to the same stable player",async()=>{
  const db=fakeDb();
  const first=await issueOrResolveIdentity(db);
  const second=await issueOrResolveIdentity(db,first.identityToken);
  assert.equal(second.playerId,first.playerId);
  assert.equal(second.created,false);
  assert.equal(db.players.size,1);
  await findIdentityByToken(db,first.identityToken);
  assert.equal(db.playerTouchWrites,1,"repeat polls should not write last_seen_at more than once per minute");
});

test("unknown and malformed identity tokens are rejected",async()=>{
  const db=fakeDb();
  assert.equal(await findIdentityByToken(db,"bad-token"),null);
  assert.equal(await findIdentityByToken(db,"a".repeat(64)),null);
});

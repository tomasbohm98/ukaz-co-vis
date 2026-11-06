import test from "node:test";
import assert from "node:assert/strict";
import Worker,{LegacyDatabase} from "../worker/legacy-worker.js";
function makeDO(){
 const values=new Map();let alarmAt=null;
 const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,structuredClone(v)),setAlarm:async t=>{alarmAt=t},deleteAll:async()=>values.clear()};
 const ctx={storage,blockConcurrencyWhile:fn=>fn()};
 return {db:new LegacyDatabase(ctx),values,get alarmAt(){return alarmAt}};
}
test("legacy database stores and reads nested Realtime Database values",async()=>{
 const {db}=makeDO();
 await db.fetch(new Request("https://do/db/meta",{method:"PUT",body:JSON.stringify({phase:"lobby",round:1})}));
 const r=await db.fetch(new Request("https://do/db/meta"));
 assert.deepEqual((await r.json()).value,{phase:"lobby",round:1});
});
test("PATCH merges child fields and DELETE removes a path",async()=>{
 const {db}=makeDO();
 await db.fetch(new Request("https://do/db/players",{method:"PUT",body:JSON.stringify({a:{name:"A",score:2}})}));
 await db.fetch(new Request("https://do/db/players/a",{method:"PATCH",body:JSON.stringify({score:9})}));
 let r=await db.fetch(new Request("https://do/db/players/a"));
 assert.deepEqual((await r.json()).value,{name:"A",score:9});
 await db.fetch(new Request("https://do/db/players/a",{method:"DELETE"}));
 r=await db.fetch(new Request("https://do/db/players"));
 assert.deepEqual((await r.json()).value,{});
});
test("push generates a Firebase-style child key",async()=>{
 const {db}=makeDO();
 const r=await db.fetch(new Request("https://do/db/reactions",{method:"POST",body:JSON.stringify({emoji:"🔥"})}));
 const data=await r.json();assert.ok(data.name.startsWith("-"));
 const read=await db.fetch(new Request("https://do/db/reactions"));
 assert.equal(Object.keys((await read.json()).value).length,1);
});
test("transactions use compare-and-set versioning",async()=>{
 const {db}=makeDO();
 let r=await db.fetch(new Request("https://do/db/meta"));let d=await r.json();
 const first=await db.fetch(new Request("https://do/tx/meta",{method:"POST",body:JSON.stringify({expectedVersion:d.version,value:{phase:"reveal"}})}));
 assert.equal((await first.json()).committed,true);
 const stale=await db.fetch(new Request("https://do/tx/meta",{method:"POST",body:JSON.stringify({expectedVersion:d.version,value:{phase:"bad"}})}));
 assert.equal(stale.status,409);
});
test("worker partitions each room into its own Durable Object",async()=>{
 const objects=new Map();
 const env={ALLOWED_ORIGINS:"https://test.pages.dev",LEGACY_DB:{idFromName:n=>n,get:id=>{if(!objects.has(id))objects.set(id,makeDO().db);const db=objects.get(id);return {fetch:(url,init)=>db.fetch(new Request(url,init))}}}};
 const put=await Worker.fetch(new Request("https://db.test/db/rooms/ABCD/meta",{method:"PUT",headers:{Origin:"https://test.pages.dev","content-type":"application/json"},body:JSON.stringify({phase:"playing"})}),env);
 assert.equal(put.status,200);assert.equal(put.headers.get("access-control-allow-origin"),"https://test.pages.dev");
 const get=await Worker.fetch(new Request("https://db.test/db/rooms/ABCD/meta"),env);
 assert.equal((await get.json()).value.phase,"playing");
 const other=await Worker.fetch(new Request("https://db.test/db/rooms/WXYZ/meta"),env);
 assert.equal((await other.json()).value,null);
});
test("worker answers CORS preflight",async()=>{
 const env={ALLOWED_ORIGINS:"https://test.pages.dev",LEGACY_DB:{}};
 const r=await Worker.fetch(new Request("https://db.test/db/rooms/ABCD/meta",{method:"OPTIONS",headers:{Origin:"https://test.pages.dev"}}),env);
 assert.equal(r.status,204);assert.equal(r.headers.get("access-control-allow-origin"),"https://test.pages.dev");
});

test("player statistics namespace is persistent while room data expires",async()=>{
 const objects=new Map();
 const env={ALLOWED_ORIGINS:"https://test.pages.dev",LEGACY_DB:{idFromName:n=>n,get:id=>{if(!objects.has(id))objects.set(id,makeDO());const x=objects.get(id);return {fetch:(url,init)=>x.db.fetch(new Request(url,init)),instance:x}}}};
 const put=await Worker.fetch(new Request("https://db.test/db/playerStats/alice",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({gamesPlayed:4})}),env);
 assert.equal(put.status,200);
 const stats=objects.get("stats");
 assert.equal(stats.alarmAt,null);
 const roomPut=await Worker.fetch(new Request("https://db.test/db/rooms/ROOM/meta",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({phase:"lobby"})}),env);
 assert.equal(roomPut.status,200);
 assert.ok(objects.get("room:ROOM").alarmAt);
});

test("migration can read complete namespace roots and keeps non-room roots persistent",async()=>{
 const objects=new Map();
 const env={ALLOWED_ORIGINS:"https://test.pages.dev",LEGACY_DB:{idFromName:n=>n,get:id=>{if(!objects.has(id))objects.set(id,makeDO());const x=objects.get(id);return {fetch:(url,init)=>x.db.fetch(new Request(url,init)),instance:x}}}};
 await Worker.fetch(new Request("https://db.test/db/playerStats/alice",{method:"PUT",body:JSON.stringify({gamesPlayed:2})}),env);
 const root=await Worker.fetch(new Request("https://db.test/db/playerStats"),env);
 const rootData=await root.json();
 assert.equal(root.status,200);
 assert.deepEqual(rootData.value,{alice:{gamesPlayed:2}});
 assert.equal(objects.get("stats").alarmAt,null);
 await Worker.fetch(new Request("https://db.test/db/appSettings",{method:"PUT",body:JSON.stringify({theme:"dark"})}),env);
 assert.equal(objects.get("misc").alarmAt,null);
});

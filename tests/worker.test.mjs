import test from "node:test";
import assert from "node:assert/strict";
import { GameRoom } from "../worker/worker.js";
import { QUESTIONS_BY_CAT } from "../worker/content.js";

function makeRoom() {
  const values = new Map();
  const alarms = [];
  const ctx = {
    storage: {
      get: async (key) => values.get(key),
      put: async (key, value) => values.set(key, structuredClone(value)),
      setAlarm: async (time) => alarms.push(time),
      getAlarm: async () => alarms.at(-1) ?? null,
      deleteAll: async () => values.clear(),
    },
    blockConcurrencyWhile: (fn) => fn(),
  };
  return { room: new GameRoom(ctx, {}), values, alarms };
}
function player(id="p1") {
  return { id, name:id, score:0, penalties:0, streak:0, bestStreak:0, correctCount:0, powerReady:false, powerPlayActive:false, riskStake:0 };
}
function state(overrides={}) {
  const p=player();
  return {
    code:"ABC234",status:"playing",mode:"quiz",settings:{rounds:5,timeLimit:20,riskPoints:false},
    phase:"playing",round:1,players:[p],hostPlayerId:p.id,usedQuestions:[],usedAnagrams:[],usedMaps:[],
    orderIds:[p.id],holderId:p.id,guesses:[],strokes:[],question:{id:"q1",q:"Question?",a:["yes","no"],correct:0},
    questionStartedAt:Date.now(),endsAt:Date.now()+20000,...overrides
  };
}

test("identity issuance limiter enforces its tighter per-key threshold", async () => {
  const {room}=makeRoom();
  assert.equal(await room.limited("identity",2),false);
  assert.equal(await room.limited("identity",2),false);
  assert.equal(await room.limited("identity",2),true);
});

test("host token resolves to host player's UUID and retains host permissions", async () => {
  const {room}=makeRoom(), token="a".repeat(64), hash=await room.hash(token);
  const r=state(); r.hostHash=hash;
  const identity=await room.identity(new Request("https://room/state",{headers:{Authorization:`Bearer ${token}`}}),r);
  assert.deepEqual(identity,{id:"p1",role:"host"});
  assert.ok(room.player(r,identity.id)); assert.equal(room.host(identity),true);
});
test("unknown and malformed bearer tokens are rejected", async () => {
  const {room}=makeRoom(), r=state(); r.hostHash="0".repeat(64);
  assert.equal(await room.identity(new Request("https://room/state",{headers:{Authorization:`Bearer ${"b".repeat(64)}`}}),r),null);
  assert.equal(await room.identity(new Request("https://room/state",{headers:{Authorization:"Bearer invalid"}}),r),null);
});
test("correct quiz answer charges special ability even when risk points are disabled", async () => {
  const {room}=makeRoom(), r=state();
  for(let n=0;n<3;n++) {
    r.phase="playing"; r.answers={}; r.question={id:`q${n}`,q:"Q",a:["yes","no"],correct:0}; r.endsAt=Date.now()+20000;
    const result=await room.act(r,{id:"p1",role:"host"},{type:"answer",answerIndex:0});
    assert.equal(result.error,undefined);
    if(n<2) { r.phase="playing"; r.round++; }
  }
  assert.equal(r.players[0].powerReady,true);
  assert.equal(r.players[0].powerCharge,3);
});
test("special ability doubles score once and is consumed", async () => {
  const {room}=makeRoom(), p=player(); p.powerPlayActive=true;
  const r=state({players:[p]});
  await room.act(r,{id:p.id,role:"host"},{type:"answer",answerIndex:0});
  assert.equal(p.score,600);
  assert.equal(p.powerPlayActive,false);
  assert.equal(p.powerCharge,undefined);
});
test("risk stake is deducted from score on a wrong answer", async () => {
  const {room}=makeRoom(), p=player(); p.score=250; p.riskStake=100;
  const r=state({players:[p],settings:{rounds:5,timeLimit:20,riskPoints:true}});
  const result=await room.act(r,{id:p.id,role:"host"},{type:"answer",answerIndex:1});
  assert.equal(result.result.result.results[0].gained,-100); assert.equal(p.score,150); assert.equal(p.riskStake,0);
});
test("map guess validates coordinates and prevents a second guess in the same round", async () => {
  const {room}=makeRoom(), p=player(), other=player("p2");
  const r=state({mode:"blind_map",players:[p,other],mapTarget:{name:"Target",coords:[50,14]},guesses:[]});
  const invalid=await room.act(r,{id:p.id,role:"host"},{type:"map-guess",lat:95,lng:14});
  assert.equal(invalid.error,"INVALID_COORDINATES");
  const first=await room.act(r,{id:p.id,role:"host"},{type:"map-guess",lat:50,lng:14});
  assert.equal(first.error,undefined);
  const second=await room.act(r,{id:p.id,role:"host"},{type:"map-guess",lat:50,lng:14});
  assert.equal(second.error,"ALREADY_GUESSED");
});
test("drawing canvas can only be cleared by the selected drawer", async () => {
  const {room}=makeRoom(), p=player(), other=player("p2");
  const r=state({mode:"drawing",players:[p,other],drawerId:p.id,strokes:[{points:[{x:0,y:0}]}]});
  assert.equal((await room.act(r,{id:other.id,role:"player"},{type:"clear-strokes"})).error,"NOT_DRAWER");
  const cleared=await room.act(r,{id:p.id,role:"host"},{type:"clear-strokes"});
  assert.equal(cleared.result.cleared,true); assert.deepEqual(r.strokes,[]);
});

test("drawing strokes are restricted to the selected drawer and bounded", async () => {
  const {room}=makeRoom(), p=player(), other=player("p2");
  const r=state({mode:"drawing",players:[p,other],drawerId:p.id});
  assert.equal((await room.act(r,{id:other.id,role:"player"},{type:"stroke",points:[{x:0,y:0}]})).error,"NOT_DRAWER");
  const ok=await room.act(r,{id:p.id,role:"host"},{type:"stroke",points:[{x:2,y:-1}]});
  assert.equal(ok.error,undefined); assert.deepEqual(r.strokes[0].points,[{x:1,y:0}]);
});
test("anagram and drawing guesses reject empty and late submissions", async () => {
  const {room}=makeRoom(), p=player();
  const r=state({mode:"anagram",answer:"ŽLUTÝ DŮM"});
  assert.equal((await room.act(r,{id:p.id,role:"host"},{type:"anagram-guess",text:"  "})).error,"EMPTY_GUESS");
  r.endsAt=Date.now()-1;
  assert.equal((await room.act(r,{id:p.id,role:"host"},{type:"anagram-guess",text:"žlutý dům"})).error,"TIME_EXPIRED");
});
test("host-only controls reject ordinary players", async () => {
  const {room}=makeRoom(), host=player(), guest=player("guest");
  const r=state({players:[host,guest]});
  assert.equal((await room.act(r,{id:guest.id,role:"player"},{type:"next"})).error,"HOST_ONLY");
  assert.equal((await room.act(r,{id:guest.id,role:"player"},{type:"kick",playerId:host.id})).error,"HOST_ONLY");
  assert.equal((await room.act(r,{id:guest.id,role:"player"},{type:"end"})).error,"HOST_ONLY");
});
test("Bomba mode requires at least two active players before start", async () => {
  const {room}=makeRoom(), host=player("host");
  const r=state({status:"waiting",phase:"lobby",mode:null,players:[host],hostPlayerId:host.id,question:null,endsAt:null});
  const result=await room.act(r,{id:host.id,role:"host"},{type:"start",mode:"bomb",settings:{rounds:8,timeLimit:60}});
  assert.equal(result.error,"NEED_TWO_PLAYERS");
  assert.equal(r.phase,"lobby");
});

test("bomb mode can advance from exploded phase and schedules the next deadline", async () => {
  const {room,alarms}=makeRoom(), p=player();
  const r=state({mode:"bomb",phase:"exploded",round:1,players:[p],settings:{rounds:5,timeLimit:20,riskPoints:false}});
  const result=await room.act(r,{id:p.id,role:"host"},{type:"next"});
  assert.equal(result.error,undefined); assert.equal(r.phase,"playing"); assert.equal(r.round,2);
  assert.ok(r.question); assert.ok(r.detonateAt>Date.now()); assert.equal(alarms.length,1);
});
test("bomb rejects answers from a player who does not hold the bomb", async () => {
  const {room}=makeRoom(), a=player("a"), b=player("b");
  const r=state({mode:"bomb",players:[a,b],holderId:a.id,orderIds:[a.id,b.id]});
  assert.equal((await room.act(r,{id:b.id,role:"player"},{type:"answer",answerIndex:0})).error,"NOT_BOMB_HOLDER");
});
test("room state never exposes quiz answer key while a round is playing", async () => {
  const {room,values}=makeRoom(), p=player(), token="c".repeat(64);
  const r=state({players:[p]}); r.hostPlayerId=p.id; r.hostHash=await room.hash(token);
  values.set("room",r);
  const response=await room.fetch(new Request("https://room/state",{headers:{Authorization:`Bearer ${token}`}}));
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.question.question,"Question?");
  assert.equal(Object.hasOwn(body.question,"correct"),false);
  assert.equal(Object.hasOwn(body.question,"answer"),false);
});


test("room state reveals the correct answer in each viewer's shuffled order only after reveal", async () => {
  const {room,values}=makeRoom(), p=player(), token="f".repeat(64);
  const r=state({players:[p],phase:"playing"});
  r.hostHash=await room.hash(token);
  p.answerOrder=[1,0];p.answerOrderRound=1;p.lastAnsweredRound=1;p.lastChoice=0;
  values.set("room",r);

  const playingResponse=await room.fetch(new Request("https://room/state",{headers:{Authorization:`Bearer ${token}`}}));
  const playing=await playingResponse.json();
  assert.equal(Object.hasOwn(playing.question,"correctIndex"),false);
  assert.deepEqual(playing.question.answers,["no","yes"]);

  r.phase="reveal";r.lastResult={correctIndex:0,answer:"yes",results:[]};values.set("room",r);
  const revealResponse=await room.fetch(new Request("https://room/state",{headers:{Authorization:`Bearer ${token}`}}));
  const revealed=await revealResponse.json();
  assert.equal(revealed.question.correctIndex,1);
  assert.equal(revealed.players[0].lastChoice,1);
});

test("quiz waits for every active player and then scores all submissions together", async () => {
  const {room}=makeRoom(), a=player("a"), b=player("b");
  const r=state({players:[a,b],hostPlayerId:a.id});
  const first=await room.act(r,{id:a.id,role:"host"},{type:"answer",answerIndex:0});
  assert.deepEqual(first.result,{accepted:true,waiting:true,answered:1,required:2});
  assert.equal(r.phase,"playing"); assert.equal(a.score,0); assert.equal(b.score,0);
  const duplicate=await room.act(r,{id:a.id,role:"host"},{type:"answer",answerIndex:0});
  assert.equal(duplicate.error,"ALREADY_ANSWERED");
  const second=await room.act(r,{id:b.id,role:"player"},{type:"answer",answerIndex:1});
  assert.equal(second.result.waiting,false); assert.equal(r.phase,"reveal");
  assert.equal(a.score>0,true); assert.equal(b.score,0);
  assert.equal(r.lastResult.results.length,2);
});
test("quiz deadline resolves submitted answers and excludes players who did not answer", async () => {
  const {room,values}=makeRoom(), a=player("a"), b=player("b");
  const r=state({players:[a,b],hostPlayerId:a.id,answers:{a:{answerIndex:0,at:Date.now()-1000}},endsAt:Date.now()-1});
  values.set("room",r);
  await room.alarm();
  const saved=values.get("room");
  assert.equal(saved.phase,"reveal");
  assert.equal(saved.lastResult.results.length,2);
  assert.equal(saved.lastResult.results[0].playerId,"a");
  assert.equal(saved.lastResult.results[1].answered,false);
  assert.equal(saved.players[1].score,0);
});
test("malformed action JSON is rejected with a client error", async () => {
  const {room,values}=makeRoom(), p=player(), token="d".repeat(64);
  const r=state({players:[p]}); r.hostPlayerId=p.id; r.hostHash=await room.hash(token);
  values.set("room",r);
  const response=await room.fetch(new Request("https://room/action",{method:"POST",body:"{",headers:{Authorization:`Bearer ${token}`,"content-type":"application/json"}}));
  assert.equal(response.status,400);
  assert.equal((await response.json()).error,"INVALID_ACTION");
});
test("room expiry alarm deletes abandoned room storage", async () => {
  const {room,values}=makeRoom();
  values.set("room",state({expiresAt:Date.now()-1}));
  await room.alarm();
  assert.equal(values.has("room"),false);
});
test("malformed drawing stroke points are rejected safely", async () => {
  const {room}=makeRoom(), p=player();
  const r=state({mode:"drawing",drawerId:p.id});
  const result=await room.act(r,{id:p.id,role:"host"},{type:"stroke",points:[null]});
  assert.equal(result.error,"INVALID_STROKE");
});


test("HTTP API supports create, join, authenticated state and malformed JSON rejection", async () => {
  const worker=(await import("../worker/worker.js")).default;
  const objects=new Map();
  const env={ALLOWED_ORIGINS:"https://ukazcovis.netlify.app",GAME_ROOMS:{
    idFromName(name){return name},
    get(id){
      if(!objects.has(id)){
        const storage=new Map(),alarms=[];
        const ctx={storage:{
          get:async k=>storage.get(k),put:async(k,v)=>storage.set(k,structuredClone(v)),
          setAlarm:async t=>alarms.push(t),deleteAll:async()=>storage.clear()
        },blockConcurrencyWhile:fn=>fn()};
        objects.set(id,new GameRoom(ctx,{}));
      }
      const room=objects.get(id);
      return {fetch:(url,init={})=>room.fetch(new Request(url,init))};
    }
  }};
  const created=await worker.fetch(new Request("https://game.test/api/rooms",{method:"POST",headers:{"content-type":"application/json","CF-Connecting-IP":"192.0.2.1"},body:JSON.stringify({name:"Host"})}),env);
  assert.equal(created.status,200);
  const c=await created.json(); assert.equal(c.ok,true); assert.equal(c.roomCode.length,6);
  const join=await worker.fetch(new Request(`https://game.test/api/rooms/${c.roomCode}/join`,{method:"POST",headers:{"content-type":"application/json","CF-Connecting-IP":"192.0.2.2"},body:JSON.stringify({name:"Guest"})}),env);
  assert.equal(join.status,200); const j=await join.json();
  const stateResponse=await worker.fetch(new Request(`https://game.test/api/rooms/${c.roomCode}/state`,{headers:{Authorization:`Bearer ${c.hostToken}`}}),env);
  assert.equal(stateResponse.status,200);
  const stateBody=await stateResponse.json(); assert.equal(stateBody.players.length,2);
  assert.equal(typeof c.displayToken,"string"); assert.equal(c.displayToken.length,64);
  const displayState=await worker.fetch(new Request(`https://game.test/api/rooms/${c.roomCode}/state`,{headers:{Authorization:`Bearer ${c.displayToken}`}}),env);
  assert.equal(displayState.status,200);
  const displayBody=await displayState.json(); assert.equal(displayBody.viewer.role,"display");
  const displayAction=await worker.fetch(new Request(`https://game.test/api/rooms/${c.roomCode}/action`,{method:"POST",headers:{Authorization:`Bearer ${c.displayToken}`,"content-type":"application/json"},body:JSON.stringify({type:"start",mode:"quiz"})}),env);
  assert.equal(displayAction.status,403);
  assert.equal((await displayAction.json()).error,"DISPLAY_READ_ONLY");
  const malformed=await worker.fetch(new Request(`https://game.test/api/rooms/${c.roomCode}/action`,{method:"POST",headers:{Authorization:`Bearer ${j.playerToken}`,"content-type":"application/json"},body:"{"}),env);
  assert.equal(malformed.status,400);
});


test("public player state exposes only the current player's gameplay meters needed by the UI", async () => {
  const {room,values}=makeRoom(), p=player(), token="e".repeat(64);
  p.powerReady=true; p.powerCharge=3; p.riskStake=40; p.streak=2;
  const r=state({players:[p]}); r.hostPlayerId=p.id; r.hostHash=await room.hash(token);
  values.set("room",r);
  const response=await room.fetch(new Request("https://room/state",{headers:{Authorization:`Bearer ${token}`}}));
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.players[0].powerReady,true);
  assert.equal(body.players[0].powerCharge,3);
  assert.equal(body.players[0].riskStake,40);
  assert.equal(body.players[0].streak,2);
  assert.equal(Object.hasOwn(body.players[0],"tokenHash"),false);
});


test("category voting accepts one valid vote per player and resolves on the server", async () => {
  const {room}=makeRoom(), p1=player("p1"), p2=player("p2");
  const r=state({players:[p1,p2],phase:"vote",voteOptions:["Auta","Historie"],votes:{},voteDeadline:Date.now()+15000,settings:{rounds:5,timeLimit:20,riskPoints:false,categoryVote:true}});
  const vote=await room.act(r,{id:p1.id,role:"host"},{type:"vote-category",category:"Auta"});
  assert.equal(vote.error,undefined);
  assert.equal((await room.act(r,{id:p1.id,role:"host"},{type:"vote-category",category:"Historie"})).error,"ALREADY_VOTED");
  assert.equal((await room.act(r,{id:p2.id,role:"player"},{type:"vote-category",category:"Auta"})).error,undefined);
  const resolved=await room.act(r,{id:p1.id,role:"host"},{type:"resolve-vote"});
  assert.equal(resolved.error,undefined);
  assert.equal(resolved.result.category,"Auta");
  assert.equal(r.phase,"playing");
  assert.equal(r.question.cat,"Auta");
  assert.deepEqual(r.votes,{});
});

test("category voting rejects categories outside the server-issued options", async () => {
  const {room}=makeRoom(), p=player();
  const r=state({phase:"vote",voteOptions:["Auta","Historie"],votes:{},voteDeadline:Date.now()+15000});
  assert.equal((await room.act(r,{id:p.id,role:"host"},{type:"vote-category",category:"Neexistující"})).error,"INVALID_CATEGORY");
});

test("host pause and resume preserve remaining quiz time", async () => {
  const {room}=makeRoom(), p=player(), r=state({players:[p]});
  const before=r.endsAt-Date.now();
  const paused=await room.act(r,{id:p.id,role:"host"},{type:"pause"});
  assert.equal(paused.error,undefined);
  assert.equal(r.phase,"paused");
  assert.equal(r.endsAt,null);
  assert.ok(r.remainingMs>0 && r.remainingMs<=before);
  const resumed=await room.act(r,{id:p.id,role:"host"},{type:"resume"});
  assert.equal(resumed.error,undefined);
  assert.equal(r.phase,"playing");
  assert.ok(r.endsAt>Date.now());
  assert.equal(r.remainingMs,null);
});

test("non-host cannot pause or resume a room", async () => {
  const {room}=makeRoom(), host=player("host"), p=player("p2"), r=state({players:[host,p]});
  assert.equal((await room.act(r,{id:p.id,role:"player"},{type:"pause"})).error,"HOST_ONLY");
  r.phase="paused";
  assert.equal((await room.act(r,{id:p.id,role:"player"},{type:"resume"})).error,"HOST_ONLY");
});


test("heartbeat restores a disconnected player without changing their identity", async () => {
  const {room}=makeRoom(), p=player("reconnect-me");
  p.connected=false;
  const r=state({players:[p]});
  const result=await room.act(r,{id:p.id,role:"player"},{type:"heartbeat"});
  assert.equal(result.error,undefined);
  assert.equal(p.connected,true);
  assert.ok(p.lastSeenAt>0);
});

test("leave and kick preserve the player record but remove them from active answer quorum", async () => {
  const {room}=makeRoom(), host=player("host"), guest=player("guest");
  const r=state({players:[host,guest],hostPlayerId:host.id});
  const left=await room.act(r,{id:guest.id,role:"player"},{type:"leave"});
  assert.equal(left.result.left,true);
  assert.equal(guest.connected,false);
  assert.equal(r.players.length,2);
  const kicked=await room.act(r,{id:host.id,role:"host"},{type:"kick",playerId:guest.id});
  assert.equal(kicked.result.kicked,true);
  assert.equal(guest.connected,false);
  assert.equal(r.orderIds.includes(guest.id),false);
});

test("host can leave safely by transferring moderation to an active player", async () => {
  const {room}=makeRoom(), host=player("host"), guest=player("guest");guest.tokenHash="b".repeat(64);
  const r=state({players:[host,guest],hostPlayerId:host.id,hostHash:"a".repeat(64)});
  const left=await room.act(r,{id:host.id,role:"host"},{type:"leave"});
  assert.equal(left.result.hostTransferred,true);
  assert.equal(r.hostPlayerId,guest.id);
  assert.equal(r.hostHash,"b".repeat(64));
  assert.equal(guest.tokenHash,null);
  assert.equal((await room.act(r,{id:guest.id,role:"player"},{type:"kick",playerId:host.id})).error,"HOST_ONLY");
});


test("sabotage requires an earned server-side charge and schedules exactly once", async () => {
  const {room}=makeRoom(), host=player("host"), guest=player("guest");
  const r=state({players:[host,guest],hostPlayerId:host.id,mode:"quiz",phase:"playing",round:1,hazards:{}});
  const denied=await room.act(r,{id:host.id,role:"host"},{type:"set-hazard",target:guest.id,hazardType:"shuffle",round:2});
  assert.equal(denied.error,"POWER_NOT_READY");
  host.powerReady=true; host.powerCharge=3;
  const self=await room.act(r,{id:host.id,role:"host"},{type:"set-hazard",target:host.id,hazardType:"shuffle",round:2});
  assert.equal(self.error,"INVALID_HAZARD_TARGET");
  const scheduled=await room.act(r,{id:host.id,role:"host"},{type:"set-hazard",target:guest.id,hazardType:"shuffle",round:2});
  assert.equal(scheduled.result.scheduled,true);
  assert.equal(host.powerReady,false);
  assert.equal(host.powerCharge,0);
  assert.equal(host.sabotagesUsed,1);
  assert.equal(r.hazards[2].length,1);
  const repeated=await room.act(r,{id:host.id,role:"host"},{type:"set-hazard",target:guest.id,hazardType:"shuffle",round:2});
  assert.equal(repeated.error,"POWER_NOT_READY");
});

test("power play consumes the full three-answer charge", async () => {
  const {room}=makeRoom(), p=player("p1");
  p.powerReady=true; p.powerCharge=3;
  const r=state({players:[p]});
  const result=await room.act(r,{id:p.id,role:"host"},{type:"activate-power"});
  assert.equal(result.error,undefined);
  assert.equal(p.powerReady,false);
  assert.equal(p.powerCharge,0);
  assert.equal(p.powerPlayActive,true);
});

test("blind-map round reveals only after every connected player has guessed", async () => {
  const {room}=makeRoom(), a=player("a"), b=player("b"), disconnected=player("offline");
  disconnected.connected=false;
  const r=state({mode:"blind_map",players:[a,b,disconnected],mapTarget:{name:"Target",coords:[50,14]},guesses:[]});
  const first=await room.act(r,{id:a.id,role:"host"},{type:"map-guess",lat:50.1,lng:14.1});
  assert.equal(first.result.waiting,true);
  assert.equal(first.result.revealed,false);
  assert.equal(r.phase,"playing");
  const second=await room.act(r,{id:b.id,role:"player"},{type:"map-guess",lat:50.2,lng:14.2});
  assert.equal(second.result.waiting,false);
  assert.equal(second.result.revealed,true);
  assert.equal(r.phase,"reveal");
  assert.equal(r.lastMessage,"Všichni hráči odpověděli");
});

test("legacy classic room metadata writes are disabled", async () => {
  const {room}=makeRoom(), host=player("host"), guest=player("guest");
  const r=state({players:[host,guest],hostPlayerId:host.id});
  const meta={phase:"question",round:2,currentQuestion:{q:"Question?",a:["A","B"],correct:1}};
  assert.equal((await room.act(r,{id:guest.id,role:"player"},{type:"classic-meta",meta})).error,"LEGACY_CLIENT_STATE_DISABLED");
  assert.equal((await room.act(r,{id:host.id,role:"host"},{type:"classic-meta",meta})).error,"LEGACY_CLIENT_STATE_DISABLED");
  assert.equal(r.classicMeta,undefined);
});

test("legacy classic player state writes are disabled", async () => {
  const {room}=makeRoom(), host=player("host"), guest=player("guest");
  const r=state({players:[host,guest],hostPlayerId:host.id});
  const saved=await room.act(r,{id:guest.id,role:"player"},{type:"classic-player",data:{name:"Guest",avatar:"🚀",score:125,lastAnsweredRound:1}});
  assert.equal(saved.error,"LEGACY_CLIENT_STATE_DISABLED");
  assert.equal(guest.classicData,undefined);
  assert.equal(host.classicData,undefined);
});

test("classic room preview is public but exposes only join phase and game mode", async () => {
  const {room,values}=makeRoom();
  values.set("room",state({status:"waiting",phase:"lobby",mode:"blind_map",classicMeta:{phase:"map_question",gameMode:"map_online",target:{name:"secret target"}}}));
  const response=await room.fetch(new Request("https://room/preview"));
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.phase,"lobby");
  assert.equal(body.mode,"blind_map");
  assert.equal(Object.hasOwn(body,"classicMeta"),false);
});

test("classic rooms reject joins after their lobby phase", async () => {
  const {room,values}=makeRoom();
  values.set("room",state({status:"playing",phase:"playing",classicMeta:{phase:"lobby"}}));
  const response=await room.fetch(new Request("https://room/join",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"Late player"})}));
  assert.equal(response.status,409);
  const body=await response.json();
  assert.equal(body.error,"ROOM_NOT_JOINABLE");
});


test("host reveal resolves submitted quiz answers and applies server scoring", async () => {
  const {room}=makeRoom(), a=player("a"), b=player("b");
  const r=state({players:[a,b],hostPlayerId:a.id,answers:{b:{answerIndex:0,at:Date.now()-1000}}});
  const result=await room.act(r,{id:a.id,role:"host"},{type:"reveal"});
  assert.equal(result.error,undefined);
  assert.equal(r.phase,"reveal");
  assert.equal(r.lastResult.results.length,2);
  assert.equal(r.lastResult.results[0].playerId,"a");
  assert.equal(r.lastResult.results[1].playerId,"b");
  assert.equal(b.score>0,true);
  assert.equal(a.score,0);
  assert.equal(r.lastMessage,"Kolo ukončeno moderátorem");
});

test("wrong quiz answer resets the complete special-ability charge", async () => {
  const {room}=makeRoom(), p=player();
  p.powerCharge=2; p.powerReady=false; p.powerPlayActive=true;
  const r=state({players:[p]});
  await room.act(r,{id:p.id,role:"host"},{type:"answer",answerIndex:1});
  assert.equal(p.powerCharge,0);
  assert.equal(p.powerReady,false);
  assert.equal(p.powerPlayActive,false);
});

test("quiz-only risk and power actions are rejected in other modes", async () => {
  const {room}=makeRoom(), p=player();
  p.powerReady=true; p.powerCharge=3;
  const r=state({players:[p],mode:"anagram",settings:{rounds:5,timeLimit:20,riskPoints:true}});
  assert.equal((await room.act(r,{id:p.id,role:"host"},{type:"set-risk",stake:10})).error,"RISK_DISABLED");
  assert.equal((await room.act(r,{id:p.id,role:"host"},{type:"activate-power"})).error,"POWER_NOT_READY");
  assert.equal(p.powerReady,true);
});


test("quiz category allowlist is enforced by the Worker for every selected question", async () => {
  const {room}=makeRoom(), r=state({status:"waiting",phase:"lobby",mode:null,question:null,answers:{}});
  const allowed=Object.keys(QUESTIONS_BY_CAT).find(category=>Array.isArray(QUESTIONS_BY_CAT[category])&&QUESTIONS_BY_CAT[category].length>0);
  const result=await room.act(r,{id:r.hostPlayerId,role:"host"},{type:"start",mode:"quiz",settings:{categories:[allowed,"<invalid>"],rounds:4,timeLimit:25}});
  assert.equal(result.error,undefined);
  assert.deepEqual(r.settings.categories,[allowed]);
  assert.equal(r.question.cat,allowed);
  assert.equal(r.question.correct>=0,true);
  assert.equal(r.question.correct<r.question.a.length,true);
});


test("concurrent room actions are serialized and cannot submit the same answer twice", async () => {
  const {room,values}=makeRoom(), p=player("host"), token="f".repeat(64);
  const r=state({players:[p],hostPlayerId:p.id,hostHash:await room.hash(token),answers:{}});
  values.set("room",r);
  const makeRequest=()=>new Request("https://room/action",{method:"POST",headers:{Authorization:`Bearer ${token}`,"content-type":"application/json"},body:JSON.stringify({type:"answer",answerIndex:0})});
  const [first,second]=await Promise.all([room.fetch(makeRequest()),room.fetch(makeRequest())]);
  const statuses=[first.status,second.status].sort((a,b)=>a-b);
  assert.deepEqual(statuses,[200,409]);
  const saved=values.get("room");
  assert.equal(Object.keys(saved.answers).length,1);
  assert.equal(saved.phase,"reveal");
});

test("shuffled answer order is mapped back to the server answer key", async () => {
  const {room}=makeRoom(), p=player("p1");
  const r=state({players:[p],question:{id:"q",q:"Q",a:["correct","wrong"],correct:0}});
  p.answerOrder=[1,0];p.answerOrderRound=1;
  const result=await room.act(r,{id:p.id,role:"host"},{type:"answer",answerIndex:1});
  assert.equal(result.error,undefined);
  assert.equal(r.lastResult.results[0].correct,true);
});

test("server rejects a hidden half-sabotage answer even if a modified client submits it", async () => {
  const {room}=makeRoom(), p=player("p1");
  const r=state({players:[p],question:{id:"q",q:"Q",a:["correct","wrong A","wrong B","wrong C"],correct:0}});
  p.halfHiddenRound=1;p.halfHiddenIndices=[2];
  const result=await room.act(r,{id:p.id,role:"host"},{type:"answer",answerIndex:2});
  assert.equal(result.error,"HIDDEN_ANSWER");
});

test("freeze challenge enforces a minimum interval between taps", async () => {
  const {room}=makeRoom(), p=player("p1");
  const r=state({players:[p]});p.freezeRound=1;
  const first=await room.act(r,{id:p.id,role:"host"},{type:"freeze-tap"});
  const second=await room.act(r,{id:p.id,role:"host"},{type:"freeze-tap"});
  assert.equal(first.error,undefined);
  assert.equal(second.error,"TAP_TOO_FAST");
});

test("bomb handoff follows the original turn order when the holder has already left", async () => {
  const {room}=makeRoom(), a=player("a"), b=player("b"), c=player("c");
  b.connected=false;
  const r=state({players:[a,b,c],orderIds:["a","b","c"],holderId:"b",mode:"bomb"});
  const next=await room.passBomb(r,"b");
  assert.equal(next,"c");
});

test("stale host is marked disconnected but moderator privileges are not silently transferred", async () => {
  const {room}=makeRoom(), host=player("host"), guest=player("guest");
  const originalHostHash="a".repeat(64), guestTokenHash="b".repeat(64);
  const r=state({players:[host,guest],hostPlayerId:host.id,hostHash:originalHostHash,updatedAt:Date.now()-60000});
  host.lastSeenAt=Date.now()-60000;guest.lastSeenAt=Date.now();
  guest.tokenHash=guestTokenHash;
  room.refreshPresence(r);
  assert.equal(host.connected,false);
  assert.equal(r.hostPlayerId,host.id);
  assert.equal(r.hostHash,originalHostHash);
  assert.equal(guest.tokenHash,guestTokenHash);
  const restored=await room.act(r,{id:host.id,role:"host"},{type:"heartbeat"});
  assert.equal(restored.error,undefined);
  assert.equal(host.connected,true);
  assert.equal(r.hostPlayerId,host.id);
});

test("blind-map prompts are public but coordinates stay hidden until reveal", async () => {
  const {room,values}=makeRoom(), p=player("host"), token="c".repeat(64);
  const r=state({status:"waiting",phase:"lobby",mode:null,players:[p],hostPlayerId:p.id,question:null,endsAt:null,hostHash:await room.hash(token)});
  values.set("room",r);
  const started=await room.act(r,{id:p.id,role:"host"},{type:"start",mode:"blind_map",settings:{rounds:2,timeLimit:20,mapCategory:"mesta"}});
  assert.equal(started.error,undefined);
  const playing=await room.fetch(new Request("https://room/state",{headers:{Authorization:`Bearer ${token}`}}));
  const playingState=await playing.json();
  assert.ok(playingState.mapPrompt?.name);
  assert.equal(playingState.mapTarget,null);
  const [lat,lng]=r.mapTarget.coords;
  const guessed=await room.act(r,{id:p.id,role:"host"},{type:"map-guess",lat,lng});
  assert.equal(guessed.result.revealed,true);
  const revealed=await room.fetch(new Request("https://room/state",{headers:{Authorization:`Bearer ${token}`}}));
  const revealedState=await revealed.json();
  assert.equal(revealedState.mapTarget.name,r.mapTarget.name);
  assert.equal(revealedState.guesses[0].points,200);
});


test("Blind Map is server-scored, counts missed rounds, and completes a solo game", async () => {
  const {room}=makeRoom(), p=player();
  const r=state({status:"waiting",mode:null,phase:"lobby",players:[p],hostPlayerId:p.id,usedMaps:[],guesses:[]});
  const started=await room.act(r,{id:p.id,role:"host"},{type:"start",mode:"blind_map",settings:{rounds:2,timeLimit:60,mapCategory:"mesta"}});
  assert.equal(started.error,undefined);
  assert.equal(r.mode,"blind_map");
  assert.ok(r.mapTarget?.id);
  const firstId=r.mapTarget.id;
  const [lat,lng]=r.mapTarget.coords;
  const guess=await room.act(r,{id:p.id,role:"host"},{type:"map-guess",lat,lng,points:999999});
  assert.equal(guess.error,undefined);
  assert.equal(p.score,200);
  assert.equal(p.mapPointsThisGame,200);
  assert.equal(p.mapHitsThisGame,1);
  assert.equal(p.mapRoundsThisGame,1);
  assert.equal(r.phase,"reveal");
  const next=await room.act(r,{id:p.id,role:"host"},{type:"next"});
  assert.equal(next.error,undefined);
  assert.equal(r.round,2);
  assert.notEqual(r.mapTarget.id,firstId);
  r.phase="timeout";
  const finished=await room.act(r,{id:p.id,role:"host"},{type:"next"});
  assert.equal(finished.error,undefined);
  assert.equal(r.status,"finished");
  assert.equal(r.phase,"end");
  assert.equal(p.mapRoundsThisGame,2);
  assert.equal(p.mapPointsThisGame,200);
  assert.equal(r.roundHistory.length,2);
  assert.equal(r.roundHistory[1].answered,false);
});

test("Blind Map rejects unknown categories before choosing a target", async () => {
  const {room}=makeRoom(), p=player();
  const r=state({status:"waiting",mode:null,phase:"lobby",players:[p],hostPlayerId:p.id,usedMaps:[]});
  const result=await room.act(r,{id:p.id,role:"host"},{type:"start",mode:"blind_map",settings:{rounds:2,timeLimit:20,mapCategory:"not-a-category"}});
  assert.equal(result.error,"INVALID_MAP_CATEGORY");
});

test("Blind Map ignores client-supplied scores and rejects late guesses", async () => {
  const {room}=makeRoom(), p=player();
  const r=state({mode:"blind_map",players:[p],mapTarget:{id:"target",name:"Target",coords:[50,14]},guesses:[]});
  const result=await room.act(r,{id:p.id,role:"host"},{type:"map-guess",lat:0,lng:0,points:500000});
  assert.equal(result.error,undefined);
  assert.equal(p.score,0);
  r.round=2;r.mapTarget={id:"target-2",name:"Target 2",coords:[50,14]};r.mapGuessedRound=null;r.phase="playing";r.endsAt=Date.now()-1;
  const late=await room.act(r,{id:p.id,role:"host"},{type:"map-guess",lat:50,lng:14});
  assert.equal(late.error,"TIME_EXPIRED");
});


test("readiness endpoint verifies the live D1 schema and Durable Object binding", async () => {
  const worker = (await import("../worker/worker.js")).default;
  const requiredTables = [
    "players", "player_identities", "player_stats", "player_category_stats", "games", "game_players",
    "game_round_results", "rivalries", "custom_questions", "achievements",
    "player_achievements", "question_usage", "migration_imports", "game_completion_events"
  ];
  const requiredColumns = [
    "player_id", "games_played", "games_won", "total_points", "best_score",
    "current_streak", "best_streak", "total_correct", "total_sabotages_used",
    "total_rounds", "map_games_played", "map_best_points", "map_best_hits",
    "map_total_hits", "map_total_points", "updated_at"
  ];
  const db = {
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
  };
  const objects = new Map();
  const env = {
    DB: db,
    GAME_ROOMS: {
      idFromName(name) { return name; },
      get(id) {
        if (!objects.has(id)) {
          const storage = new Map();
          const ctx = {
            storage: {
              get: async key => storage.get(key),
              put: async (key, value) => storage.set(key, structuredClone(value)),
              setAlarm: async () => {},
              deleteAll: async () => storage.clear()
            },
            blockConcurrencyWhile: callback => callback()
          };
          objects.set(id, new GameRoom(ctx, {}));
        }
        const room = objects.get(id);
        return { fetch: (url, init = {}) => room.fetch(new Request(url, init)) };
      }
    }
  };

  const response = await worker.fetch(new Request("https://game.test/api/health/ready"), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.status, "ready");
  assert.equal(body.checks.d1.status, "ok");
  assert.equal(body.checks.durableObjects.status, "ok");
});

test("readiness endpoint fails closed when the D1 schema is incomplete", async () => {
  const worker = (await import("../worker/worker.js")).default;
  const env = {
    DB: {
      prepare(sql) {
        return {
          async first() { return { ok: 1 }; },
          async all() {
            if (sql.includes("sqlite_master")) return { results: [{ name: "players" }] };
            if (sql.includes("PRAGMA table_info")) return { results: [{ name: "player_id" }] };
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
  assert.equal(body.status, "not_ready");
  assert.equal(body.checks.d1.error, "D1_SCHEMA_INCOMPLETE");
  assert.equal(body.checks.durableObjects.status, "ok");
});


test("readiness endpoint requires the persistent identity table", async () => {
  const worker = (await import("../worker/worker.js")).default;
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


test("anagram correct guess records server-side result and increments persistent correct count", async () => {
  const { room } = makeRoom();
  const p = player("guess");
  const r = state({
    mode: "anagram",
    phase: "playing",
    players: [p],
    answer: "ŽLUTÝ DŮM",
    category: "Všeobecné",
    endsAt: Date.now() + 20000,
    guesses: [],
    roundHistory: []
  });
  const result = await room.act(r, { id: p.id, role: "player" }, {
    type: "anagram-guess",
    text: "zluty dum"
  });
  assert.equal(result.error, undefined);
  assert.equal(p.score, 100);
  assert.equal(p.correctCount, 1);
  assert.equal(p.roundsPlayed, 1);
  assert.equal(r.phase, "reveal");
  assert.equal(r.winnerName, p.name);
  assert.deepEqual(r.roundHistory[0], {
    round: 1,
    mode: "anagram",
    playerId: p.id,
    category: "Všeobecné",
    questionId: "anagram|zlutydum",
    answered: true,
    correct: true,
    pointsDelta: 100
  });
});

test("drawing correct guess records both guesser and drawer points in the game ledger", async () => {
  const { room } = makeRoom();
  const drawer = player("drawer");
  const guesser = player("guesser");
  const r = state({
    mode: "drawing",
    phase: "playing",
    players: [drawer, guesser],
    drawerId: drawer.id,
    answer: "PRAHA",
    category: "Města",
    endsAt: Date.now() + 20000,
    guesses: [],
    roundHistory: []
  });
  const result = await room.act(r, { id: guesser.id, role: "player" }, {
    type: "drawing-guess",
    text: "Praha"
  });
  assert.equal(result.error, undefined);
  assert.equal(guesser.score, 100);
  assert.equal(guesser.correctCount, 1);
  assert.equal(drawer.score, 50);
  assert.equal(drawer.correctCount, 0);
  assert.equal(r.winnerName, guesser.name);
  assert.equal(r.roundHistory.length, 2);
  assert.deepEqual(r.roundHistory.map(x => [x.playerId, x.pointsDelta, x.correct]), [
    [guesser.id, 100, true],
    [drawer.id, 50, false]
  ]);
});


test("quiz answer index rejects coercible non-number values", async () => {
  const {room}=makeRoom(), p=player(), r=state({players:[p]});
  for (const answerIndex of [null, "", "0", true, 0.5]) {
    const result=await room.act(r,{id:p.id,role:"host"},{type:"answer",answerIndex});
    assert.equal(result.error,"INVALID_ANSWER",String(answerIndex));
  }
  assert.equal(p.score,0);
  assert.equal(Object.keys(r.answers||{}).length,0);
});

test("Blind Map rejects coercible non-number coordinates", async () => {
  const {room}=makeRoom(), p=player();
  const r=state({mode:"blind_map",players:[p],mapTarget:{name:"Target",coords:[50,14]},guesses:[]});
  for (const [lat,lng] of [[null,14],["50",14],[50,"14"],[true,14],["",14]]) {
    const result=await room.act(r,{id:p.id,role:"host"},{type:"map-guess",lat,lng});
    assert.equal(result.error,"INVALID_COORDINATES");
  }
  assert.equal(r.guesses.length,0);
  assert.equal(p.score,0);
});

test("risk stake rejects coercible and fractional values", async () => {
  const {room}=makeRoom(), p=player(); p.score=200;
  const r=state({players:[p],settings:{rounds:5,timeLimit:20,riskPoints:true}});
  for (const stake of [null,"50",true,10.5,-1,201]) {
    const result=await room.act(r,{id:p.id,role:"host"},{type:"set-risk",stake});
    assert.equal(result.error,"INVALID_STAKE",String(stake));
  }
  assert.equal(p.riskStake,0);
  const valid=await room.act(r,{id:p.id,role:"host"},{type:"set-risk",stake:50});
  assert.equal(valid.error,undefined);
  assert.equal(p.riskStake,50);
});

test("drawing strokes reject coercible coordinate and width values", async () => {
  const {room}=makeRoom(), p=player();
  const r=state({mode:"drawing",players:[p],drawerId:p.id});
  for (const points of [[{x:"0.5",y:0.5}],[{x:0.5,y:null}],[{x:true,y:0.5}],[{x:NaN,y:0.5}]]) {
    const result=await room.act(r,{id:p.id,role:"host"},{type:"stroke",points});
    assert.equal(result.error,"INVALID_STROKE");
  }
  assert.equal((await room.act(r,{id:p.id,role:"host"},{type:"stroke",points:[{x:0.5,y:0.5}],width:"4"})).error,"INVALID_STROKE");
  assert.equal(r.strokes.length,0);
  const valid=await room.act(r,{id:p.id,role:"host"},{type:"stroke",points:[{x:0.5,y:0.5}],width:4});
  assert.equal(valid.error,undefined);
});

test("drawing drawer cannot guess and other players have a three-attempt limit", async () => {
  const {room}=makeRoom(), drawer=player("drawer"), guesser=player("guesser");
  const r=state({mode:"drawing",players:[drawer,guesser],drawerId:drawer.id,answer:"PRAHA",endsAt:Date.now()+20000,guesses:[]});
  assert.equal((await room.act(r,{id:drawer.id,role:"host"},{type:"drawing-guess",text:"PRAHA"})).error,"DRAWER_CANNOT_GUESS");
  for(let i=0;i<3;i++)assert.equal((await room.act(r,{id:guesser.id,role:"player"},{type:"drawing-guess",text:"wrong "+i})).error,undefined);
  assert.equal((await room.act(r,{id:guesser.id,role:"player"},{type:"drawing-guess",text:"PRAHA"})).error,"GUESS_ATTEMPTS_EXHAUSTED");
  assert.equal(guesser.score,0);
});

test("anagram limits guesses to three and awards a correct answer only once", async () => {
  const {room}=makeRoom(), p=player();
  const r=state({mode:"anagram",players:[p],answer:"ŽLUTÝ DŮM",endsAt:Date.now()+20000,guesses:[]});
  for(let i=0;i<3;i++)assert.equal((await room.act(r,{id:p.id,role:"host"},{type:"anagram-guess",text:"wrong "+i})).error,undefined);
  assert.equal((await room.act(r,{id:p.id,role:"host"},{type:"anagram-guess",text:"zluty dum"})).error,"GUESS_ATTEMPTS_EXHAUSTED");
  assert.equal(p.score,0);
  const r2=state({mode:"anagram",players:[p],answer:"ŽLUTÝ DŮM",endsAt:Date.now()+20000,guesses:[]});
  const correct=await room.act(r2,{id:p.id,role:"host"},{type:"anagram-guess",text:"zluty dum"});
  assert.equal(correct.error,undefined);
  assert.equal(p.score,100);
  assert.equal((await room.act(r2,{id:p.id,role:"host"},{type:"anagram-guess",text:"zluty dum"})).error,"BAD_PHASE");
  assert.equal(p.score,100);
});

test("drawing and anagram private prompts are visible only to the authorized drawer or after reveal", async () => {
  const {room,values}=makeRoom(), drawer=player("drawer"), other=player("other");
  const drawerToken="d".repeat(64), otherToken="e".repeat(64);
  drawer.tokenHash=await room.hash(drawerToken); other.tokenHash=await room.hash(otherToken);
  const r=state({mode:"drawing",phase:"playing",players:[drawer,other],drawerId:drawer.id,answer:"SECRET PROMPT",scrambled:"PROMPT SECRET"});
  values.set("room",r);
  const drawerState=await (await room.fetch(new Request("https://room/state",{headers:{Authorization:"Bearer "+drawerToken}}))).json();
  const otherState=await (await room.fetch(new Request("https://room/state",{headers:{Authorization:"Bearer "+otherToken}}))).json();
  assert.equal(drawerState.privatePrompt,"SECRET PROMPT");
  assert.equal(drawerState.modeState.prompt,"SECRET PROMPT");
  assert.equal(otherState.privatePrompt,null);
  assert.equal(otherState.modeState.prompt,null);
  assert.equal(otherState.revealedAnswer,null);
  assert.equal(otherState.modeState.answer,null);
});

test("display token is read-only for every mutation action", async () => {
  const {room,values}=makeRoom(), p=player("host"), hostToken="f".repeat(64), displayToken="9".repeat(64);
  const r=state({players:[p],hostPlayerId:p.id,hostHash:await room.hash(hostToken),displayHash:await room.hash(displayToken)});
  values.set("room",r);
  for(const type of ["start","answer","map-guess","drawing-guess","anagram-guess","stroke","next","end","kick","pause","resume"]) {
    const response=await room.fetch(new Request("https://room/action",{method:"POST",headers:{Authorization:"Bearer "+displayToken,"content-type":"application/json"},body:JSON.stringify({type,answerIndex:0,lat:50,lng:14,points:[{x:0,y:0}],text:"answer"})}));
    assert.equal(response.status,403,type);
    assert.equal((await response.json()).error,"DISPLAY_READ_ONLY",type);
  }
  assert.equal(r.phase,"playing");
  assert.equal(p.score,0);
});

test("bomb wrong answers keep the original detonation deadline and correct answers pass the bomb", async () => {
  const {room}=makeRoom(), a=player("a"), b=player("b");
  const detonateAt=Date.now()+60000;
  const r=state({mode:"bomb",players:[a,b],holderId:a.id,orderIds:[a.id,b.id],detonateAt,endsAt:detonateAt});
  const wrongIndex=r.question.correct===0?1:0;
  const wrong=await room.act(r,{id:a.id,role:"player"},{type:"answer",answerIndex:wrongIndex});
  assert.equal(wrong.error,undefined);
  assert.equal(r.holderId,a.id);
  assert.equal(r.detonateAt,detonateAt);
  assert.equal(r.endsAt,detonateAt);
  const nextQuestion=r.question;
  const correct=await room.act(r,{id:a.id,role:"player"},{type:"answer",answerIndex:nextQuestion.correct});
  assert.equal(correct.error,undefined);
  assert.equal(r.holderId,b.id);
  assert.equal(r.detonateAt,detonateAt);
  assert.equal(r.endsAt,detonateAt);
});

test("Blind Map hides submitted coordinates and earned points from other players until reveal", async () => {
  const {room,values}=makeRoom(), a=player("a"), b=player("b");
  const tokenA="a".repeat(64), tokenB="b".repeat(64);
  a.tokenHash=await room.hash(tokenA); b.tokenHash=await room.hash(tokenB);
  const r=state({mode:"blind_map",players:[a,b],mapTarget:{id:"target",name:"Target",coords:[50,14]},guesses:[],endsAt:Date.now()+20000});
  values.set("room",r);
  const guess=await room.act(r,{id:a.id,role:"player"},{type:"map-guess",lat:50,lng:14});
  assert.equal(guess.error,undefined);
  const before=await (await room.fetch(new Request("https://room/state",{headers:{Authorization:"Bearer "+tokenB}}))).json();
  assert.equal(before.mapTarget,null);
  assert.equal(Object.hasOwn(before.guesses[0],"lat"),false);
  assert.equal(Object.hasOwn(before.guesses[0],"lng"),false);
  assert.equal(Object.hasOwn(before.guesses[0],"points"),false);
  assert.equal(before.players.find(x=>x.id==="a").score,0);
  await room.act(r,{id:b.id,role:"player"},{type:"map-guess",lat:50.1,lng:14.1});
  r.phase="reveal";
  const after=await (await room.fetch(new Request("https://room/state",{headers:{Authorization:"Bearer "+tokenB}}))).json();
  assert.equal(after.mapTarget.name,"Target");
  assert.equal(typeof after.guesses[0].lat,"number");
  assert.equal(typeof after.guesses[0].points,"number");
  assert.ok(after.players.find(x=>x.id==="a").score>0);
});

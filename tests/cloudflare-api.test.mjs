import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function loadApi() {
  const calls=[];
  const token="a".repeat(64);
  const window={UKAZ_CLOUDFLARE_API_URL:"https://worker.example///"};
  const localStorage={
    getItem(key){return key==="ukaz-player-identity-v1"?token:null;},
    setItem(){},
    removeItem(){}
  };
  const sessionStorage={getItem(){return null;},setItem(){},removeItem(){}};
  const fetch=async(url,init)=>{
    calls.push({url,init});
    return {ok:true,status:200,json:async()=>url.endsWith("/api/identity")?{ok:true,identityToken:token}:{ok:true,questions:[]}};
  };
  const source=fs.readFileSync("frontend/legacy/cloudflare-api.js","utf8");
  vm.runInNewContext(source,{window,localStorage,sessionStorage,fetch,console});
  return {api:window.ukazCloudflareAPI,calls,token};
}

test("legacy API normalizes trailing slashes and exposes a working health request",async()=>{
  const {api,calls}=loadApi();
  assert.equal(api.connected,true);
  await api.health();
  assert.equal(calls[0].url,"https://worker.example/api/health");
});

test("concurrent profile and custom-question requests share one identity issuance",async()=>{
  const {api,calls}=loadApi();
  await Promise.all([api.profile.me(),api.customQuestions.list()]);
  assert.equal(calls.filter(call=>call.url.endsWith("/api/identity")).length,1);
});

test("custom-question domain methods use identity auth and encoded resource paths",async()=>{
  const {api,calls,token}=loadApi();
  await api.customQuestions.list("Česká historie");
  await api.customQuestions.create({category:"Historie",question:"Kdy?",answers:["A","B","C","D"],correctIndex:0});
  await api.customQuestions.update("id/1",{category:"Historie",question:"Kdy?",answers:["A","B","C","D"],correctIndex:0});
  await api.customQuestions.remove("id/1");

  const requests=calls.filter(x=>!x.url.endsWith("/api/identity"));
  assert.deepEqual(requests.map(x=>x.url),[
    "https://worker.example/api/custom-questions?category=%C4%8Cesk%C3%A1%20historie",
    "https://worker.example/api/custom-questions",
    "https://worker.example/api/custom-questions/id%2F1",
    "https://worker.example/api/custom-questions/id%2F1"
  ]);
  for(const call of requests) assert.equal(call.init.headers.Authorization,"Bearer "+token);
  assert.equal(requests[0].init.method,"GET");
  assert.equal(requests[1].init.method,"POST");
  assert.equal(requests[2].init.method,"PUT");
  assert.equal(requests[3].init.method,"DELETE");
});

test("classic room API uses per-room tokens and exposes preview without auth",async()=>{
  const {api,calls}=loadApi();
  api.setRoom("ABC234","b".repeat(64));
  await api.room.setClassicMeta({phase:"lobby"},"ABC234");
  api.setRoom("DEF345","c".repeat(64));
  await api.room.updateClassicPlayer({name:"Karel",score:10},"ABC234");
  await api.room.classicMeta("ABC234");
  await api.room.preview("GHI456");
  const actions=calls.filter(x=>x.url.includes("/action"));
  assert.equal(actions.length,2);
  assert.equal(actions[0].init.headers.Authorization,"Bearer "+"b".repeat(64));
  assert.equal(actions[1].init.headers.Authorization,"Bearer "+"b".repeat(64));
  const stateCall=calls.find(x=>x.url.endsWith("/ABC234/state"));
  assert.equal(stateCall.init.headers.Authorization,"Bearer "+"b".repeat(64));
  const previewCall=calls.find(x=>x.url.endsWith("/GHI456/preview"));
  assert.equal(previewCall.init.headers.Authorization,undefined);
});

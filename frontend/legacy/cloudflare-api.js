/* Explicit domain API for the legacy game UI. No Firebase-style paths or generic data writes. */
(function(){
  "use strict";
  const configured=(window.UKAZ_CLOUDFLARE_API_URL||window.UKAZ_CLOUDFLARE_DB_URL||"").trim();
  const API=configured&&!configured.includes("__")&&/^https?:\/\//i.test(configured)?configured.replace(/\/+$/,""):"";
  const IDENTITY_KEY="ukaz-player-identity-v1";
  let identityToken=null, identityPromise=null, roomToken=null, roomCode=null, roomTokens={}, displayTokens={};
  const subscriptions=new Map();

  async function request(path,{method="GET",body,token=roomToken}={}){
    if(!API)throw new Error("Chybí URL Cloudflare Workeru.");
    const headers={Accept:"application/json"};
    if(body!==undefined)headers["Content-Type"]="application/json";
    if(token)headers.Authorization="Bearer "+token;
    let response;
    try{response=await fetch(API+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});}
    catch(error){throw new Error("Nelze se spojit s herním serverem.");}
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data.ok===false){const error=new Error(data.error||("HTTP "+response.status));error.code=data.error;error.status=response.status;throw error;}
    return data;
  }
  async function ensureIdentity(){
    if(identityToken)return identityToken;
    if(identityPromise)return identityPromise;
    identityPromise=(async()=>{
      let saved=null;try{saved=localStorage.getItem(IDENTITY_KEY)}catch{}
      if(saved){
        try{const resolved=await request("/api/identity",{method:"POST",token:saved});identityToken=resolved.identityToken;return identityToken;}
        catch(error){if(!["INVALID_IDENTITY","UNAUTHORIZED"].includes(error.code))throw error;try{localStorage.removeItem(IDENTITY_KEY)}catch{}}
      }
      const created=await request("/api/identity",{method:"POST",token:null});
      identityToken=created.identityToken;try{localStorage.setItem(IDENTITY_KEY,identityToken)}catch{}
      return identityToken;
    })();
    try{return await identityPromise;}
    finally{identityPromise=null;}
  }
  function setRoom(code,token,display=null){roomCode=code;roomToken=token;if(code&&token)roomTokens[code]=token;if(code&&display)displayTokens[code]=display;try{sessionStorage.setItem("ukaz-room-session-v1",JSON.stringify({code,token,rooms:roomTokens,displays:displayTokens}));}catch{}}
  function tokenFor(code){return roomTokens[code]||(code===roomCode?roomToken:null)}
  function restoreRoom(){try{const s=JSON.parse(sessionStorage.getItem("ukaz-room-session-v1")||"null");if(s&&s.rooms&&typeof s.rooms==="object")roomTokens=s.rooms;if(s&&s.displays&&typeof s.displays==="object")displayTokens=s.displays;if(s&&s.code&&s.token){roomCode=s.code;roomToken=s.token;roomTokens[s.code]=s.token;}}catch{}}
  restoreRoom();

  const api={
    get connected(){return !!API;},
    async health(){return request("/api/health",{token:null});},
    async createRoom(name,mode="quiz",settings={}){
      const identity=await ensureIdentity();
      await api.profile.update({displayName:name});
      const created=await request("/api/rooms",{method:"POST",body:{name},token:identity});
      setRoom(created.roomCode,created.hostToken,created.displayToken);
      if(mode!=="quiz")await api.room.action("start",{mode,settings});
      return created;
    },
    async joinRoom(code,name){
      const identity=await ensureIdentity();
      await api.profile.update({displayName:name});
      const joined=await request("/api/rooms/"+encodeURIComponent(code)+"/join",{method:"POST",body:{name},token:identity});
      setRoom(code,joined.playerToken);
      return joined;
    },
    setRoom,
    clearRoom(code=roomCode){if(code){delete roomTokens[code];delete displayTokens[code];}if(code===roomCode){roomCode=null;roomToken=null;}try{sessionStorage.setItem("ukaz-room-session-v1",JSON.stringify({code:roomCode,token:roomToken,rooms:roomTokens,displays:displayTokens}));}catch{}},
    get roomCode(){return roomCode;},
    async statsMe(){const identity=await ensureIdentity();return request("/api/stats/me",{token:identity});},
    async recordMapResult(){return {recorded:false,serverAuthoritative:true};},
    async leaderboard(limit=20){const identity=await ensureIdentity();return request("/api/stats/leaderboard?limit="+encodeURIComponent(limit),{token:identity});},
    async mapLeaderboard(limit=20){const identity=await ensureIdentity();return request("/api/stats/leaderboard?mode=map&limit="+encodeURIComponent(limit),{token:identity});},
    profile:{
      async me(){const identity=await ensureIdentity();return request("/api/profile/me",{token:identity});},
      async update(profile){const identity=await ensureIdentity();return request("/api/profile/me",{method:"PATCH",body:profile,token:identity});}
    },
    customQuestions:{
      async list(category){
        const identity=await ensureIdentity();
        const query=category?"?category="+encodeURIComponent(category):"";
        return request("/api/custom-questions"+query,{token:identity});
      },
      async create(question){
        const identity=await ensureIdentity();
        return request("/api/custom-questions",{method:"POST",body:question,token:identity});
      },
      async update(id,question){
        const identity=await ensureIdentity();
        return request("/api/custom-questions/"+encodeURIComponent(id),{method:"PUT",body:question,token:identity});
      },
      async remove(id){
        const identity=await ensureIdentity();
        return request("/api/custom-questions/"+encodeURIComponent(id),{method:"DELETE",token:identity});
      }
    },
    room:{
      async preview(code){if(!code)throw new Error("Chybí kód místnosti.");return request("/api/rooms/"+encodeURIComponent(code)+"/preview",{token:null});},
      async state(code=roomCode){if(!code)throw new Error("Není vybraná herní místnost.");return request("/api/rooms/"+encodeURIComponent(code)+"/state",{token:tokenFor(code)});},
      async displayState(code=roomCode){if(!code||!displayTokens[code])throw new Error("Pro tuto místnost není uložený TV přístupový token.");return request("/api/rooms/"+encodeURIComponent(code)+"/state",{token:displayTokens[code]});},
      async action(type,extra={},code=roomCode){if(!code)throw new Error("Není vybraná herní místnost.");return request("/api/rooms/"+encodeURIComponent(code)+"/action",{method:"POST",body:{type,...extra},token:tokenFor(code)});},
      async classicMeta(code=roomCode){const state=await api.room.state(code);return state.classicMeta||null;},
      async setClassicMeta(meta,code=roomCode){return api.room.action("classic-meta",{meta},code);},
      async updateClassicPlayer(data,code=roomCode){const profile={};if(typeof data?.name==="string")profile.name=data.name;if(typeof data?.avatar==="string")profile.avatar=data.avatar;return api.room.action("profile",profile,code);},
      async start(mode,settings={},category){return api.room.action("start",{mode,settings,category});},
      async answer(answerIndex){return api.room.action("answer",{answerIndex});},
      async next(category){return api.room.action("next",category?{category}:{});},
      async reveal(){return api.room.action("reveal");},
      async end(){return api.room.action("end");},
      async pause(){return api.room.action("pause");},
      async resume(){return api.room.action("resume");},
      async voteCategory(category){return api.room.action("vote-category",{category});},
      async resolveVote(){return api.room.action("resolve-vote");},
      async mapGuess(lat,lng){return api.room.action("map-guess",{lat,lng});},
      async drawingGuess(text){return api.room.action("drawing-guess",{text});},
      async anagramGuess(text){return api.room.action("anagram-guess",{text});},
      async addStroke(stroke){return api.room.action("stroke",stroke);},
      async clearStrokes(){return api.room.action("clear-strokes");},
      async reaction(emoji){return api.room.action("reaction",{emoji});},
      async heartbeat(){return api.room.action("heartbeat");},
      async leave(){return api.room.action("leave");},
      async kick(playerId){return api.room.action("kick",{playerId});},
      async setHazard(round,target,data={}){return api.room.action("set-hazard",{round,target,hazardType:data.type});},
      async hazards(){const state=await api.room.state();return state.hazards||[];},
      async setRisk(stake){return api.room.action("set-risk",{stake});},
      async activatePower(){return api.room.action("activate-power");},
      watch(callback,{interval=900,code=roomCode}={}){
        if(!code)throw new Error("Není vybraná herní místnost.");
        const id=Symbol("room-watch");let stopped=false,busy=false,last="",lastHeartbeat=0;
        const poll=async()=>{if(stopped||busy)return;busy=true;try{if(Date.now()-lastHeartbeat>=5000){await api.room.action("heartbeat",{},code);lastHeartbeat=Date.now();}const state=await api.room.state(code);const signature=JSON.stringify(state);if(signature!==last){last=signature;callback(state,null);}}catch(error){callback(null,error)}finally{busy=false;}};
        poll();const timer=setInterval(poll,Math.max(400,interval));
        const stop=()=>{if(stopped)return;stopped=true;clearInterval(timer);subscriptions.delete(id)};
        subscriptions.set(id,stop);return stop;
      },
      stopAll(){for(const stop of [...subscriptions.values()])stop();}
    }
  };
  window.ukazCloudflareAPI=api;
  window.cloudflareReady=!!API;
})();

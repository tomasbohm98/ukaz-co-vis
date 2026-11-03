/* Temporary Firebase Realtime Database compatibility bridge.
 * It preserves the recovered legacy UI while data is moved to Cloudflare.
 * IMPORTANT: this bridge is for isolated testing only. It does not make the
 * legacy client-side scoring/permissions server-authoritative.
 */
(function(){
  "use strict";
  const API=(window.UKAZ_LEGACY_DB_URL||localStorage.getItem("ukaz-legacy-db-url")||"").replace(/\/+$/,"");
  const POLL_MS=900;
  if(!API){console.error("Chybí URL Cloudflare legacy DB. Nastav window.UKAZ_LEGACY_DB_URL.");}
  const listeners=new Set();
  function pathJoin(a,b){return [a,b].filter(Boolean).join("/").replace(/\/+/g,"/")}
  function snap(value,key){return {val:()=>value===undefined?null:value,exists:()=>value!==undefined&&value!==null,key:key||null,child:p=>snap(get(value,p),p.split("/").at(-1))}}
  function get(root,p){return p?p.split("/").reduce((v,k)=>v==null?undefined:v[k],root):root}
  async function request(path,method="GET",body,headers={}){if(!API)throw new Error("Cloudflare DB URL is not configured");const r=await fetch(API+"/"+(path.startsWith("tx/")?"tx/":"db/")+path.replace(/^tx\//,"").split("/").map(encodeURIComponent).join("/"),{method,headers:{"content-type":"application/json",...headers},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});const d=await r.json().catch(()=>({}));if(r.status===409)return d;if(!r.ok)throw new Error(d.error||("Cloudflare DB HTTP "+r.status));return d}
  class Ref{
    constructor(path){this.path=path||"";this._subs=new Set()}
    child(p){return new Ref(pathJoin(this.path,p))}
    get key(){return this.path.split("/").at(-1)||null}
    async get(){if(this.path===".info/connected")return snap(true,this.key);const d=await request(this.path);return snap(d.value,this.key)}
    async set(value){await request(this.path,"PUT",value);return null}
    async update(value){await request(this.path,"PATCH",value);return null}
    async remove(){await request(this.path,"DELETE");return null}
    push(value){const key="-"+Date.now().toString(36)+Math.random().toString(36).slice(2,9);const promise=value===undefined?Promise.resolve():request(pathJoin(this.path,key),"PUT",value);promise.key=key;promise.then=promise.then.bind(promise);return promise}
    async transaction(updateFn){for(let attempt=0;attempt<6;attempt++){const d=await request(this.path);const next=updateFn(d.value===undefined?null:structuredClone(d.value));if(next===undefined)return {committed:false,snapshot:snap(d.value,this.key)};const r=await request("tx/"+this.path,"POST",{expectedVersion:d.version,value:next});if(r.committed)return {committed:true,snapshot:snap(next,this.key)}}throw new Error("TRANSACTION_CONFLICT")}
    on(event,callback){const sub={event,callback,active:true,known:new Set(),last:Symbol("initial"),timer:null};this._subs.add(sub);listeners.add(sub);const poll=async()=>{if(!sub.active)return;try{if(this.path===".info/connected"){if(sub.last!==true){sub.last=true;callback(snap(true,this.key))}return}const d=await request(this.path);const value=d.value;if(event==="value"){const signature=JSON.stringify(value===undefined?null:value);if(signature!==sub.last){sub.last=signature;callback(snap(value,this.key))}}else if(event==="child_added"){if(value&&typeof value==="object")for(const [key,v] of Object.entries(value)){if(!sub.known.has(key)){sub.known.add(key);callback(snap(v,key))}}}}catch(e){console.warn("Cloudflare listener:",e.message)}};poll();sub.timer=setInterval(poll,POLL_MS);return callback}
    off(event,callback){for(const sub of [...this._subs])if((!event||sub.event===event)&&(!callback||sub.callback===callback)){sub.active=false;clearInterval(sub.timer);this._subs.delete(sub);listeners.delete(sub)}}
  }
  class Database{ref(path){return new Ref(path||"")}}
  window.firebase=window.firebase||{};window.firebase.initializeApp=()=>({});window.firebase.database=()=>new Database();
  window.firebaseReady=true;
  window.addEventListener("pagehide",()=>{for(const sub of listeners){sub.active=false;clearInterval(sub.timer)}listeners.clear()});
})();

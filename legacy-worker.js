const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const MAX_BODY=256*1024, MAX_PATH=1024, TTL=6*60*60*1000;
function json(data,status=200,extra={}){return new Response(JSON.stringify(data),{status,headers:{...HEADERS,...extra}})}
function cors(req,env){const origin=req.headers.get("Origin"),allowed=(env.ALLOWED_ORIGINS||"").split(",").map(x=>x.trim()).filter(Boolean),h={"access-control-allow-methods":"GET,POST,PUT,PATCH,DELETE,OPTIONS","access-control-allow-headers":"content-type,if-match","access-control-max-age":"86400","vary":"Origin"};if(origin&&allowed.includes(origin))h["access-control-allow-origin"]=origin;return h}
function cleanPath(raw){let p=decodeURIComponent(raw||"").replace(/^\/+|\/+$/g,"");if(!p||p.length>MAX_PATH||p.split("/").some(x=>!x||x==="."||x===".."||/[.#$\[\]]/.test(x)))return null;return p}
function partition(path){const a=path.split("/");if(a[0]==="rooms"&&a[1])return {id:"room:"+a[1],relative:a.slice(2).join("/")};if(a[0]==="playerStats")return {id:"stats",relative:a.slice(1).join("/")};return {id:"misc",relative:path}}
async function readBody(req){const raw=await req.text();if(new TextEncoder().encode(raw).length>MAX_BODY)throw new Error("BODY_TOO_LARGE");try{return JSON.parse(raw)}catch{throw new Error("INVALID_JSON")}}
function getAt(root,path){if(!path)return root;return path.split("/").reduce((v,k)=>v==null?undefined:v[k],root)}
function setAt(root,path,value){if(!path)return value;const parts=path.split("/");let cur=root;for(let i=0;i<parts.length-1;i++){const k=parts[i];if(!cur[k]||typeof cur[k]!=="object"||Array.isArray(cur[k]))cur[k]={};cur=cur[k]}if(value===null)delete cur[parts.at(-1)];else cur[parts.at(-1)]=value;return root}
function clone(v){return v===undefined?null:structuredClone(v)}
export class LegacyDatabase {
 constructor(ctx){this.ctx=ctx;this.ready=ctx.blockConcurrencyWhile(async()=>{if(await ctx.storage.get("tree")===undefined)await ctx.storage.put("tree",{});if(await ctx.storage.get("version")===undefined)await ctx.storage.put("version",0)})}
 async fetch(req){await this.ready;const u=new URL(req.url),method=req.method.toUpperCase();if(u.pathname==="/health")return json({ok:true,service:"ukaz-co-vis-legacy-db",status:"online"});const path=cleanPath(u.pathname.replace(/^\/db\/?/,""));if(path===null)return json({ok:false,error:"INVALID_PATH"},400);if(method==="OPTIONS")return new Response(null,{status:204});let tree=await this.ctx.storage.get("tree")||{},version=await this.ctx.storage.get("version")||0;try{
  if(method==="GET"){const value=getAt(tree,path);return json({value:clone(value),version,exists:value!==undefined})}
  if(method==="PUT"){const value=await readBody(req);tree=setAt(tree,path,value);version++;await this.save(tree,version);return json({ok:true,version})}
  if(method==="PATCH"){const patch=await readBody(req);if(!patch||typeof patch!=="object"||Array.isArray(patch))return json({ok:false,error:"INVALID_PATCH"},400);const current=getAt(tree,path);const merged={...(current&&typeof current==="object"&&!Array.isArray(current)?current:{}),...patch};tree=setAt(tree,path,merged);version++;await this.save(tree,version);return json({ok:true,version})}
  if(method==="DELETE"){tree=setAt(tree,path,null);version++;await this.save(tree,version);return json({ok:true,version})}
  if(method==="POST"){const value=await readBody(req),key="-"+Date.now().toString(36)+Math.random().toString(36).slice(2,9);tree=setAt(tree,path?path+"/"+key:key,value);version++;await this.save(tree,version);return json({name:key,version})}
  if(method==="POST"&&u.searchParams.has("transaction"))return json({ok:false,error:"UNSUPPORTED"},400);
  return json({ok:false,error:"METHOD_NOT_ALLOWED"},405)
 }catch(e){return json({ok:false,error:e.message==="BODY_TOO_LARGE"?"BODY_TOO_LARGE":e.message==="INVALID_JSON"?"INVALID_JSON":"DB_ERROR"},e.message==="BODY_TOO_LARGE"?413:400)}
 }
 async save(tree,version){await this.ctx.storage.put("tree",tree);await this.ctx.storage.put("version",version);await this.ctx.storage.setAlarm(Date.now()+TTL)}
 async alarm(){await this.ctx.storage.deleteAll()}
}
export default {async fetch(req,env){const u=new URL(req.url);if(u.pathname==="/health")return json({ok:true,service:"ukaz-co-vis-legacy-db",status:"online"});if(u.pathname==="/api/health")return json({ok:true,service:"ukaz-co-vis-legacy-db",status:"online"});if(u.pathname.startsWith("/db/")){const raw=u.pathname.slice(4);const p=cleanPath(raw);if(p===null)return json({ok:false,error:"INVALID_PATH"},400);const part=partition(p);const stub=env.LEGACY_DB.get(env.LEGACY_DB.idFromName(part.id));const path="/db/"+encodeURIComponent(part.relative);const response=await stub.fetch(new Request("https://legacy.internal"+path,{method:req.method,headers:req.headers,body:["GET","HEAD"].includes(req.method)?undefined:req.body}));const headers=new Headers(response.headers);for(const [k,v] of Object.entries(cors(req,env)))headers.set(k,v);return new Response(response.body,{status:response.status,headers})}return json({ok:false,error:"NOT_FOUND"},404)}};

import { findIdentityByToken } from "./identity.js";

const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:HEADERS});
const tokenOf=req=>(req.headers.get("Authorization")||"").match(/^Bearer ([a-f0-9]{64})$/i)?.[1]||null;
async function readJson(req){const length=Number(req.headers.get("content-length")||0);if(length>16_384)return null;try{const raw=await req.text();if(new TextEncoder().encode(raw).length>16_384)return null;return JSON.parse(raw)}catch{return null}}

export async function handleProfileRequest(req,env){
  const url=new URL(req.url);
  if(!url.pathname.startsWith("/api/profile"))return null;
  if(!env.DB)return reply({ok:false,error:"PROFILE_STORAGE_UNAVAILABLE"},503);
  const token=tokenOf(req),identity=token?await findIdentityByToken(env.DB,token):null;
  if(!identity)return reply({ok:false,error:"UNAUTHORIZED"},401);

  if(url.pathname==="/api/profile/me"&&req.method==="GET"){
    const row=await env.DB.prepare("SELECT id,display_name AS displayName,avatar_url AS avatarUrl,created_at AS createdAt,last_seen_at AS lastSeenAt FROM players WHERE id=?1 LIMIT 1").bind(identity.playerId).first();
    return row?reply({ok:true,profile:row}):reply({ok:false,error:"PROFILE_NOT_FOUND"},404);
  }
  if(url.pathname==="/api/profile/me"&&req.method==="PATCH"){
    const body=await readJson(req);if(!body||typeof body!=="object"||Array.isArray(body))return reply({ok:false,error:"INVALID_JSON"},400)
    const displayName=String(body?.displayName??"").trim().replace(/[<>]/g,"").slice(0,24);
    if(!displayName)return reply({ok:false,error:"NAME_REQUIRED"},400);
    if(body.avatarUrl!=null&&(typeof body.avatarUrl!=="string"||body.avatarUrl.length>500||!/^https:\/\//i.test(body.avatarUrl.trim())))return reply({ok:false,error:"INVALID_AVATAR"},400);
    const hasAvatar=Object.prototype.hasOwnProperty.call(body,"avatarUrl");
    const avatarUrl=hasAvatar?(body.avatarUrl==null?null:String(body.avatarUrl).trim()):null;
    await env.DB.prepare("UPDATE players SET display_name=?2,avatar_url=CASE WHEN ?3=1 THEN ?4 ELSE avatar_url END,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1").bind(identity.playerId,displayName,hasAvatar?1:0,avatarUrl).run();
    const saved=await env.DB.prepare("SELECT avatar_url AS avatarUrl FROM players WHERE id=?1 LIMIT 1").bind(identity.playerId).first();
    return reply({ok:true,profile:{playerId:identity.playerId,displayName,avatarUrl:saved?.avatarUrl??null}});
  }
  return reply({ok:false,error:"NOT_FOUND"},404);
}

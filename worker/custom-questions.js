import { findIdentityByToken } from "./identity.js";

const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS})}
async function readJson(req){
  const length=Number(req.headers.get("content-length")||0);
  if(length>16384)return null;
  try{const raw=await req.text();if(new TextEncoder().encode(raw).length>16384)return null;return JSON.parse(raw)}catch{return null}
}
async function owner(req,env){
  const token=(req.headers.get("Authorization")||"").match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if(!token||!env.DB)return null;
  return findIdentityByToken(env.DB,token);
}
function validQuestion(b){
  return b&&typeof b.category==="string"&&b.category.trim().length>0&&b.category.trim().length<=60&&
    typeof b.question==="string"&&b.question.trim().length>0&&b.question.trim().length<=500&&
    Array.isArray(b.answers)&&b.answers.length===4&&b.answers.every(x=>typeof x==="string"&&x.trim().length>0&&x.length<=120)&&
    Number.isInteger(b.correctIndex)&&b.correctIndex>=0&&b.correctIndex<4&&
    (b.explanation==null||(typeof b.explanation==="string"&&b.explanation.length<=500));
}

export async function handleCustomQuestionRequest(req,env){
  const u=new URL(req.url);
  if(!u.pathname.startsWith("/api/custom-questions"))return null;
  if(!env.DB)return reply({ok:false,error:"QUESTION_STORAGE_UNAVAILABLE"},503);

  if(u.pathname==="/api/custom-questions"&&req.method==="GET"){
    const identity=await owner(req,env);
    const category=(u.searchParams.get("category")||"").trim().slice(0,60);
    const rows=identity
      ? await env.DB.prepare(`SELECT id,category,question,answers_json AS answers,correct_index AS correctIndex,
          explanation,is_public AS isPublic,created_at AS createdAt,updated_at AS updatedAt
          FROM custom_questions WHERE owner_player_id=?1 AND (?2='' OR category=?2)
          ORDER BY updated_at DESC LIMIT 200`).bind(identity.playerId,category).all()
      : await env.DB.prepare(`SELECT id,category,question,answers_json AS answers,
          NULL AS correctIndex,NULL AS explanation,is_public AS isPublic,created_at AS createdAt
          FROM custom_questions WHERE is_public=1 AND (?1='' OR category=?1)
          ORDER BY created_at DESC LIMIT 100`).bind(category).all();
    return reply({ok:true,questions:(rows.results||[]).map(q=>({...q,answers:JSON.parse(q.answers)}))});
  }

  if(u.pathname==="/api/custom-questions"&&req.method==="POST"){
    const identity=await owner(req,env);
    if(!identity)return reply({ok:false,error:"UNAUTHORIZED"},401);
    const b=await readJson(req);
    if(!validQuestion(b))return reply({ok:false,error:"INVALID_QUESTION"},400);
    const id=crypto.randomUUID();
    const inserted=await env.DB.prepare(`INSERT INTO custom_questions
      (id,owner_player_id,category,question,answers_json,correct_index,explanation,is_public)
      SELECT ?1,?2,?3,?4,?5,?6,?7,?8
      WHERE (SELECT COUNT(*) FROM custom_questions WHERE owner_player_id=?2)<100`)
      .bind(id,identity.playerId,b.category.trim(),b.question.trim(),JSON.stringify(b.answers.map(x=>x.trim())),
        b.correctIndex,b.explanation?.trim()||null,b.isPublic===true?1:0).run();
    if(!inserted.meta?.changes)return reply({ok:false,error:"QUESTION_QUOTA_REACHED",limit:100},429);
    return reply({ok:true,id},201);
  }

  const match=u.pathname.match(/^\/api\/custom-questions\/([a-f0-9-]{36})$/i);
  if(!match)return reply({ok:false,error:"NOT_FOUND"},404);
  if(!["PUT","DELETE"].includes(req.method))return reply({ok:false,error:"METHOD_NOT_ALLOWED"},405);
  const identity=await owner(req,env);
  if(!identity)return reply({ok:false,error:"UNAUTHORIZED"},401);
  const id=match[1];
  const existing=await env.DB.prepare("SELECT id FROM custom_questions WHERE id=?1 AND owner_player_id=?2").bind(id,identity.playerId).first();
  if(!existing)return reply({ok:false,error:"QUESTION_NOT_FOUND"},404);
  if(req.method==="DELETE"){
    await env.DB.prepare("DELETE FROM custom_questions WHERE id=?1 AND owner_player_id=?2").bind(id,identity.playerId).run();
    return reply({ok:true,deleted:true});
  }
  const b=await readJson(req);
  if(!validQuestion(b))return reply({ok:false,error:"INVALID_QUESTION"},400);
  await env.DB.prepare(`UPDATE custom_questions SET category=?3,question=?4,answers_json=?5,
    correct_index=?6,explanation=?7,is_public=?8,
    updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE id=?1 AND owner_player_id=?2`)
    .bind(id,identity.playerId,b.category.trim(),b.question.trim(),JSON.stringify(b.answers.map(x=>x.trim())),
      b.correctIndex,b.explanation?.trim()||null,b.isPublic===true?1:0).run();
  return reply({ok:true,updated:true});
}

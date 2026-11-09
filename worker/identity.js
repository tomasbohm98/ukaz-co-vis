const TOKEN_RE=/^[a-f0-9]{64}$/i;
async function hashToken(token){
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
function newToken(){
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
}
export async function findIdentityByToken(db,token){
  if(typeof token!=="string"||!TOKEN_RE.test(token))return null;
  const tokenHash=await hashToken(token);
  const row=await db.prepare(`SELECT i.player_id AS playerId,p.display_name AS displayName
    FROM player_identities i JOIN players p ON p.id=i.player_id
    WHERE i.token_hash=?1 AND i.revoked_at IS NULL LIMIT 1`).bind(tokenHash).first();
  if(!row)return null;
  const touched=await db.prepare("UPDATE player_identities SET last_seen_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE token_hash=?1 AND (last_seen_at IS NULL OR last_seen_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-60 seconds'))").bind(tokenHash).run();
  if(Number(touched?.meta?.changes||touched?.changes||0)>0)await db.prepare("UPDATE players SET last_seen_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?1").bind(row.playerId).run();
  return row;
}
export async function issueOrResolveIdentity(db,existingToken=null){
  if(existingToken){
    const found=await findIdentityByToken(db,existingToken);
    if(!found)throw new Error("INVALID_IDENTITY");
    return {identityToken:existingToken,playerId:found.playerId,displayName:found.displayName,created:false};
  }
  const identityToken=newToken(),tokenHash=await hashToken(identityToken),playerId=crypto.randomUUID();
  const statements=[
    db.prepare("INSERT INTO players (id,display_name,normalized_name,last_seen_at) VALUES (?1,'Hráč',?2,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(playerId,"player:"+playerId),
    db.prepare("INSERT INTO player_stats (player_id) VALUES (?1)").bind(playerId),
    db.prepare("INSERT INTO player_identities (token_hash,player_id,last_seen_at) VALUES (?1,?2,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(tokenHash,playerId)
  ];
  await db.batch(statements);
  return {identityToken,playerId,displayName:"Hráč",created:true};
}

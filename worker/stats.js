const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS})}
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));

export async function handleStatsRequest(req,env){
  const u=new URL(req.url);
  if(req.method!=="GET")return null;
  if(!u.pathname.startsWith("/api/players/")&&u.pathname!=="/api/leaderboard")return null;
  if(!env.DB)return reply({ok:false,error:"STATS_STORAGE_UNAVAILABLE"},503);

  if(u.pathname==="/api/leaderboard"){
    const limit=clamp(Number.parseInt(u.searchParams.get("limit")||"20",10)||20,1,100);
    const result=await env.DB.prepare(`SELECT p.id,p.display_name AS displayName,
      s.games_played AS gamesPlayed,s.games_won AS gamesWon,
      s.total_points AS totalPoints,s.best_score AS bestScore,
      s.best_streak AS bestStreak
      FROM player_stats s JOIN players p ON p.id=s.player_id
      WHERE s.games_played>0
      ORDER BY s.games_won DESC,s.total_points DESC,s.best_score DESC
      LIMIT ?1`).bind(limit).all();
    return reply({ok:true,players:result.results||[]});
  }

  const match=u.pathname.match(/^\/api\/players\/([a-f0-9-]{36})\/(stats|history|rivalries)$/i);
  if(!match)return reply({ok:false,error:"NOT_FOUND"},404);
  const [,playerId,resource]=match;
  const player=await env.DB.prepare("SELECT id,display_name AS displayName,created_at AS createdAt FROM players WHERE id=?1").bind(playerId).first();
  if(!player)return reply({ok:false,error:"PLAYER_NOT_FOUND"},404);

  if(resource==="stats"){
    const stats=await env.DB.prepare(`SELECT games_played AS gamesPlayed,games_won AS gamesWon,
      total_points AS totalPoints,best_score AS bestScore,current_streak AS currentStreak,
      best_streak AS bestStreak,updated_at AS updatedAt
      FROM player_stats WHERE player_id=?1`).bind(playerId).first();
    const categories=await env.DB.prepare(`SELECT category,played,correct,points
      FROM player_category_stats WHERE player_id=?1 ORDER BY played DESC,points DESC LIMIT 50`).bind(playerId).all();
    return reply({ok:true,player,stats:stats||{gamesPlayed:0,gamesWon:0,totalPoints:0,bestScore:0,currentStreak:0,bestStreak:0},categories:categories.results||[]});
  }

  if(resource==="history"){
    const limit=clamp(Number.parseInt(u.searchParams.get("limit")||"20",10)||20,1,50);
    const offset=clamp(Number.parseInt(u.searchParams.get("offset")||"0",10)||0,0,10000);
    const result=await env.DB.prepare(`SELECT g.id,g.room_code AS roomCode,g.mode,g.started_at AS startedAt,
      g.finished_at AS finishedAt,gp.placement,gp.score,gp.correct_answers AS correctAnswers,
      gp.rounds_played AS roundsPlayed
      FROM game_players gp JOIN games g ON g.id=gp.game_id
      WHERE gp.player_id=?1 AND g.status='completed'
      ORDER BY g.finished_at DESC,g.id DESC LIMIT ?2 OFFSET ?3`).bind(playerId,limit,offset).all();
    return reply({ok:true,player,history:result.results||[],limit,offset});
  }

  const rivalries=await env.DB.prepare(`SELECT
    CASE WHEN r.player_low_id=?1 THEN r.player_high_id ELSE r.player_low_id END AS opponentId,
    p.display_name AS opponentName,r.games_together AS gamesTogether,
    CASE WHEN r.player_low_id=?1 THEN r.low_wins ELSE r.high_wins END AS wins,
    CASE WHEN r.player_low_id=?1 THEN r.high_wins ELSE r.low_wins END AS losses,
    r.draws
    FROM rivalries r JOIN players p
      ON p.id=CASE WHEN r.player_low_id=?1 THEN r.player_high_id ELSE r.player_low_id END
    WHERE r.player_low_id=?1 OR r.player_high_id=?1
    ORDER BY r.games_together DESC LIMIT 50`).bind(playerId).all();
  return reply({ok:true,player,rivalries:rivalries.results||[]});
}

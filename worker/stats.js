import { findIdentityByToken } from "./identity.js";

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS });

function bearer(req) {
  return (req.headers.get("Authorization") || "").match(/^Bearer ([a-f0-9]{64})$/i)?.[1] || null;
}

async function currentPlayer(req, env) {
  if (!env.DB) return null;
  const token = bearer(req);
  return token ? findIdentityByToken(env.DB, token) : null;
}

function mapStats(row, categories, rivalries) {
  const categoryCounts = {};
  for (const item of categories || []) categoryCounts[item.category] = item.played;
  const rivalryMap = {};
  for (const item of rivalries || []) {
    rivalryMap[item.displayName] = {
      displayName: item.displayName,
      games: item.games,
      wins: item.wins,
      losses: item.losses,
      ties: item.ties
    };
  }
  return {
    displayName: row.display_name,
    gamesPlayed: row.games_played || 0,
    bestScore: row.best_score || 0,
    totalScore: row.total_points || 0,
    totalCorrect: row.total_correct || 0,
    totalSabotagesUsed: row.total_sabotages_used || 0,
    mapGamesPlayed: row.map_games_played || 0,
    mapBestPoints: row.map_best_points || 0,
    mapBestHits: row.map_best_hits || 0,
    mapTotalHits: row.map_total_hits || 0,
    mapTotalPoints: row.map_total_points || 0,
    wins: row.games_won || 0,
    bestStreakEver: row.best_streak || 0,
    categoryCounts,
    rivalries: rivalryMap,
    lastPlayed: row.updated_at || null
  };
}

export async function handleStatsRequest(req, env) {
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/api/stats/")) return null;
  if (req.method !== "GET" && !(url.pathname === "/api/stats/map" && req.method === "POST")) return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
  const player = await currentPlayer(req, env);
  if (!player) return json({ ok: false, error: "UNAUTHORIZED" }, 401);

  if (url.pathname === "/api/stats/me") {
    const row = await env.DB.prepare(`
      SELECT p.display_name, s.games_played, s.games_won, s.total_points,
             s.best_score, s.best_streak, s.total_correct, s.total_sabotages_used,
             s.map_games_played, s.map_best_points, s.map_best_hits,
             s.map_total_hits, s.map_total_points, s.updated_at
      FROM players p LEFT JOIN player_stats s ON s.player_id = p.id
      WHERE p.id = ?1 LIMIT 1
    `).bind(player.playerId).first();
    if (!row) return json({ ok: false, error: "PLAYER_NOT_FOUND" }, 404);

    const [categories, rivals] = await Promise.all([
      env.DB.prepare(`SELECT category, played FROM player_category_stats
        WHERE player_id = ?1 ORDER BY played DESC`).bind(player.playerId).all(),
      env.DB.prepare(`SELECT CASE WHEN r.player_low_id = ?1 THEN hi.display_name ELSE lo.display_name END AS displayName,
        r.games_together AS games,
        CASE WHEN r.player_low_id = ?1 THEN r.low_wins ELSE r.high_wins END AS wins,
        CASE WHEN r.player_low_id = ?1 THEN r.high_wins ELSE r.low_wins END AS losses,
        r.draws AS ties
        FROM rivalries r
        JOIN players lo ON lo.id = r.player_low_id
        JOIN players hi ON hi.id = r.player_high_id
        WHERE r.player_low_id = ?1 OR r.player_high_id = ?1
        ORDER BY r.games_together DESC LIMIT 100`).bind(player.playerId).all()
    ]);
    return json({ ok: true, stats: mapStats(row, categories.results, rivals.results) });
  }

  if (url.pathname === "/api/stats/map" && req.method === "POST") {
    const body = await req.json().catch(() => null);
    const hits = Math.trunc(Number(body?.hits));
    const points = Math.trunc(Number(body?.points));
    const category = typeof body?.category === "string" ? body.category.trim().slice(0,60) : "";
    if (!Number.isInteger(hits) || hits < 0 || hits > 10 ||
        !Number.isInteger(points) || points < 0 || points > 2000) {
      return json({ ok: false, error: "INVALID_MAP_RESULT" }, 400);
    }
    const current = await env.DB.prepare("SELECT id FROM player_stats WHERE player_id=?1")
      .bind(player.playerId).first();
    if (!current) return json({ ok: false, error: "PLAYER_NOT_FOUND" }, 404);
    await env.DB.prepare(`UPDATE player_stats SET
      map_games_played=map_games_played+1,
      map_best_points=MAX(map_best_points,?2),
      map_best_hits=MAX(map_best_hits,?3),
      map_total_hits=map_total_hits+?3,
      map_total_points=map_total_points+?2,
      updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE player_id=?1`).bind(player.playerId, points, hits).run();
    if (category) {
      await env.DB.prepare(`INSERT INTO player_category_stats(player_id,category,played,points)
        VALUES(?1,?2,1,?3) ON CONFLICT(player_id,category) DO UPDATE SET
        played=played+1,points=points+excluded.points`)
        .bind(player.playerId, category, points).run();
    }
    return json({ ok: true, recorded: true });
  }

  if (url.pathname === "/api/stats/leaderboard") {
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 20));
    const result = await env.DB.prepare(`
      SELECT p.id, p.display_name AS name, COALESCE(s.games_played,0) AS gamesPlayed,
        COALESCE(s.games_won,0) AS wins, COALESCE(s.best_score,0) AS bestScore,
        COALESCE(s.total_points,0) AS totalScore
      FROM players p LEFT JOIN player_stats s ON s.player_id = p.id
      ORDER BY totalScore DESC, bestScore DESC, name COLLATE NOCASE ASC LIMIT ?1
    `).bind(limit).all();
    return json({ ok: true, players: result.results || [] });
  }

  return json({ ok: false, error: "NOT_FOUND" }, 404);
}

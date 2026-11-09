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
    rivalryMap[item.playerId || item.displayName] = {
      playerId: item.playerId || null,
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
  if (url.pathname === "/api/stats/map") {
    return json({ ok: false, error: "SERVER_AUTHORITATIVE_ONLY" }, 410);
  }
  if (req.method !== "GET") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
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
      env.DB.prepare(`SELECT CASE WHEN r.player_low_id = ?1 THEN r.player_high_id ELSE r.player_low_id END AS playerId,
        CASE WHEN r.player_low_id = ?1 THEN hi.display_name ELSE lo.display_name END AS displayName,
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


  if (url.pathname === "/api/stats/leaderboard") {
    const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 20));
    const mode = url.searchParams.get("mode") || "quiz";
    if (mode === "map") {
      const result = await env.DB.prepare(`
        SELECT p.id, p.display_name AS name,
          COALESCE(s.map_games_played,0) AS gamesPlayed,
          COALESCE(s.map_best_points,0) AS bestScore,
          COALESCE(s.map_best_hits,0) AS bestHits,
          COALESCE(s.map_total_points,0) AS totalScore,
          COALESCE(s.map_total_hits,0) AS totalHits
        FROM players p LEFT JOIN player_stats s ON s.player_id = p.id
        WHERE COALESCE(s.map_games_played,0) > 0
        ORDER BY bestScore DESC, bestHits DESC, totalScore DESC,
          name COLLATE NOCASE ASC LIMIT ?1
      `).bind(limit).all();
      return json({ ok: true, mode: "map", players: result.results || [] });
    }
    if (mode !== "quiz") return json({ ok: false, error: "INVALID_LEADERBOARD_MODE" }, 400);
    const result = await env.DB.prepare(`
      SELECT p.id, p.display_name AS name, COALESCE(s.games_played,0) AS gamesPlayed,
        COALESCE(s.games_won,0) AS wins, COALESCE(s.best_score,0) AS bestScore,
        COALESCE(s.total_points,0) AS totalScore
      FROM players p LEFT JOIN player_stats s ON s.player_id = p.id
      ORDER BY totalScore DESC, bestScore DESC, name COLLATE NOCASE ASC LIMIT ?1
    `).bind(limit).all();
    return json({ ok: true, mode: "quiz", players: result.results || [] });
  }

  return json({ ok: false, error: "NOT_FOUND" }, 404);
}

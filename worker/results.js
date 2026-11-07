/**
 * Durable game completion persistence.
 *
 * Durable Objects remain authoritative during play. This module is called
 * only after a room reaches its terminal state. A completion ledger makes
 * aggregate-stat updates idempotent across retries.
 *
 * The caller must pass only D1-backed player IDs. Anonymous legacy players
 * without a D1 identity are intentionally omitted rather than creating
 * unlinked or unverifiable profiles.
 */
function normalizePlayers(players, totalRounds = 0) {
  if (!Array.isArray(players)) return [];
  return players
    .filter(p => p && !p.kickedAt && p.connected !== false && typeof p.id === "string" && p.id.length <= 80)
    .map(p => ({
      id: p.id,
      score: Number.isFinite(Number(p.score)) ? Math.trunc(Number(p.score)) : 0,
      correctAnswers: Math.max(0, Math.trunc(Number(p.correctCount) || 0)),
      sabotagesUsed: Math.max(0, Math.trunc(Number(p.sabotagesUsed) || 0)),
      roundsPlayed: Math.max(0, Math.trunc(Number.isFinite(Number(p.roundsPlayed)) ? Number(p.roundsPlayed) : (Number(totalRounds) || 0))),
      mapPoints: Math.max(0, Math.trunc(Number(p.mapPointsThisGame) || 0)),
      mapHits: Math.max(0, Math.trunc(Number(p.mapHitsThisGame) || 0)),
      mapRounds: Math.max(0, Math.trunc(Number(p.mapRoundsThisGame) || 0))
    }));
}

export async function persistCompletedGame(db, room) {
  if (!db || !room || room.status !== "finished" || !room.code) {
    return { persisted: false, reason: "NOT_COMPLETED" };
  }

  const allPlayers = normalizePlayers(room.players, room.round);
  if (!allPlayers.length) return { persisted: false, reason: "NO_PLAYERS" };

  const ids = allPlayers.map(p => p.id);
  const placeholders = ids.map((_, i) => `?${i + 1}`).join(",");
  const known = await db.prepare(
    `SELECT id FROM players WHERE id IN (${placeholders})`
  ).bind(...ids).all();
  const knownIds = new Set((known.results || []).map(row => row.id));
  const players = allPlayers.filter(p => knownIds.has(p.id));
  if (!players.length) return { persisted: false, reason: "NO_PERSISTENT_PLAYERS" };

  const gameId = `room:${room.code}:${room.createdAt}`;
  const finishedAt = new Date(room.updatedAt || Date.now()).toISOString();
  const mode = String(room.mode || "unknown").slice(0, 40);
  const hostId = knownIds.has(room.hostPlayerId) ? room.hostPlayerId : null;
  const ordered = [...players].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const placements = new Map(ordered.map((p, i) => [p.id, i + 1]));
  const winnerScore = ordered[0]?.score ?? null;
  const winners = winnerScore === null ? [] : ordered.filter(p => p.score === winnerScore);
  const winnerIds = new Set(winners.map(p => p.id));

  const statements = [
    db.prepare(`INSERT OR IGNORE INTO games
      (id,room_code,host_player_id,status,mode,settings_json,started_at,finished_at)
      VALUES (?1,?2,?3,'completed',?4,?5,?6,?7)`)
      .bind(gameId, room.code, hostId, mode, JSON.stringify(room.settings || {}),
        new Date(room.createdAt || Date.now()).toISOString(), finishedAt),
    db.prepare("INSERT OR IGNORE INTO game_completion_events (game_id) VALUES (?1)").bind(gameId)
  ];

  const roundHistory = Array.isArray(room.roundHistory) ? room.roundHistory : [];
  for (const item of roundHistory) {
    if (!item || !knownIds.has(item.playerId) || !Number.isInteger(item.round)) continue;
    const roundResultId = `${gameId}:round:${item.round}:player:${item.playerId}`;
    statements.push(db.prepare(`INSERT OR IGNORE INTO game_round_results
      (id,game_id,round_number,player_id,mode,category,question_id,answer_json,is_correct,points_delta)
      SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10
      WHERE EXISTS (SELECT 1 FROM game_completion_events WHERE game_id=?11 AND applied_at IS NULL)`)
      .bind(roundResultId, gameId, item.round, item.playerId, String(item.mode || mode).slice(0,40),
        item.category || null, item.questionId || null,
        JSON.stringify({answered:!!item.answered,answerIndex:item.answerIndex??null,correctIndex:item.correctIndex??null}),
        item.correct ? 1 : 0, Math.trunc(Number(item.pointsDelta)||0), gameId));
    if (item.mode === "quiz" && typeof item.category === "string" && item.category.length) {
      statements.push(db.prepare(`INSERT INTO player_category_stats
        (player_id,category,played,correct,points)
        SELECT ?1,?2,1,?3,?4
        WHERE EXISTS (SELECT 1 FROM game_completion_events WHERE game_id=?5 AND applied_at IS NULL)
        ON CONFLICT(player_id,category) DO UPDATE SET
          played=played+excluded.played,
          correct=correct+excluded.correct,
          points=points+excluded.points`)
        .bind(item.playerId, item.category, item.correct ? 1 : 0,
          Math.trunc(Number(item.pointsDelta)||0), gameId));
    }
  }

  for (const p of players) {
    statements.push(db.prepare(`INSERT OR IGNORE INTO game_players
      (game_id,player_id,placement,score,correct_answers,rounds_played)
      VALUES (?1,?2,?3,?4,?5,?6)`)
      .bind(gameId, p.id, placements.get(p.id), p.score, p.correctAnswers, p.roundsPlayed));
  }

  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i], b = players[j];
      const low = a.id < b.id ? a : b;
      const high = a.id < b.id ? b : a;
      const lowWins = low.score > high.score ? 1 : 0;
      const highWins = high.score > low.score ? 1 : 0;
      const draws = low.score === high.score ? 1 : 0;
      statements.push(db.prepare(`INSERT INTO rivalries
        (player_low_id,player_high_id,games_together,low_wins,high_wins,draws)
        SELECT ?1,?2,1,?3,?4,?5
        WHERE EXISTS (SELECT 1 FROM game_completion_events WHERE game_id=?6 AND applied_at IS NULL)
        ON CONFLICT(player_low_id,player_high_id) DO UPDATE SET
          games_together=games_together+1,
          low_wins=low_wins+excluded.low_wins,
          high_wins=high_wins+excluded.high_wins,
          draws=draws+excluded.draws,
          updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
        .bind(low.id, high.id, lowWins, highWins, draws, gameId));
    }
  }

  // These updates run only for the transaction that first creates the ledger row.
  // The final ledger delete/reinsert guard below is avoided: a unique event row
  // is inserted with a pending marker in migration 0003's extended schema.
  for (const p of players) {
    statements.push(db.prepare(`INSERT INTO player_stats
      (player_id,games_played,games_won,total_points,best_score,current_streak,best_streak,total_correct,total_sabotages_used,total_rounds)
      SELECT ?1,1,?2,?3,?4,?5,?5,?6,?7,?8
      WHERE EXISTS (SELECT 1 FROM game_completion_events WHERE game_id=?12 AND applied_at IS NULL)
      ON CONFLICT(player_id) DO UPDATE SET
        games_played=games_played+1,
        games_won=games_won+excluded.games_won,
        total_points=total_points+excluded.total_points,
        best_score=MAX(best_score,excluded.best_score),
        current_streak=CASE WHEN excluded.games_won=1 THEN current_streak+1 ELSE 0 END,
        best_streak=MAX(best_streak,CASE WHEN excluded.games_won=1 THEN current_streak+1 ELSE 0 END),
        total_correct=total_correct+excluded.total_correct,
        total_sabotages_used=total_sabotages_used+excluded.total_sabotages_used,
        total_rounds=total_rounds+excluded.total_rounds,
        map_games_played=map_games_played+CASE WHEN ?9=1 AND excluded.total_rounds>0 THEN 1 ELSE 0 END,
        map_best_points=MAX(map_best_points,?10),
        map_best_hits=MAX(map_best_hits,?11),
        map_total_hits=map_total_hits+?11,
        map_total_points=map_total_points+?10,
        updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
      .bind(p.id, winnerIds.has(p.id) ? 1 : 0, p.score, p.score,
        winnerIds.has(p.id) ? 1 : 0, p.correctAnswers, p.sabotagesUsed, p.roundsPlayed,
        mode === "blind_map" ? 1 : 0, p.mapPoints, p.mapHits, gameId));
  }

  statements.push(db.prepare(`UPDATE game_completion_events
    SET applied_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE game_id=?1 AND applied_at IS NULL`).bind(gameId));

  await db.batch(statements);
  return { persisted: true, gameId, players: players.length };
}

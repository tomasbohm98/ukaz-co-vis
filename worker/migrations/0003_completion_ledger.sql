-- Idempotent completion ledger: stats must never be applied twice.
-- NULL means the match has been recorded but aggregate stats are not yet applied.
CREATE TABLE IF NOT EXISTS game_completion_events (
  game_id TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
  applied_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_rivalries_low ON rivalries(player_low_id, games_together DESC);
CREATE INDEX IF NOT EXISTS idx_rivalries_high ON rivalries(player_high_id, games_together DESC);

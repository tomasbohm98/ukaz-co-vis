-- Extended counters needed to preserve the legacy game's profile and blind-map records.
-- Additive migration: existing player identities, results and statistics remain intact.
ALTER TABLE player_stats ADD COLUMN total_correct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN total_sabotages_used INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN total_rounds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN map_games_played INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN map_best_points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN map_best_hits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN map_total_hits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_stats ADD COLUMN map_total_points INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_game_players_mode_lookup ON game_players(player_id, game_id);

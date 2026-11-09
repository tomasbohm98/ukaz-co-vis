-- Stable anonymous browser identities. Raw bearer tokens are never stored.
CREATE TABLE IF NOT EXISTS player_identities (
  token_hash TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_player_identities_player ON player_identities(player_id);

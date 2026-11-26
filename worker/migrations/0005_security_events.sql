-- Security event trail. Never store bearer tokens or raw client IP addresses.
CREATE TABLE IF NOT EXISTS security_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL CHECK (length(event_type) <= 64),
  ip_hash TEXT,
  path TEXT NOT NULL CHECK (length(path) <= 160),
  user_agent TEXT,
  cf_ray TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_ip_created ON security_events(ip_hash,created_at DESC);

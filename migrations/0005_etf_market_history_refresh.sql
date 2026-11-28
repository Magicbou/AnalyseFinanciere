-- Cursor for a bounded daily refresh of ETF listings already archived in D1.
CREATE TABLE IF NOT EXISTS etf_market_history_refresh_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_key TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO etf_market_history_refresh_state (id, last_key, updated_at)
VALUES (1, '', CURRENT_TIMESTAMP);

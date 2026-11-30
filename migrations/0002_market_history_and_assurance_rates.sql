PRAGMA foreign_keys = ON;

-- Daily market history collected after the ISIN/ticker pair is matched to the
-- official Amundi catalogue. Keep adjusted and raw closes in separate fields.
CREATE TABLE IF NOT EXISTS etf_market_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  isin TEXT NOT NULL,
  ticker TEXT NOT NULL,
  yahoo_symbol TEXT NOT NULL,
  observation_date TEXT NOT NULL,
  close_value REAL NOT NULL CHECK (close_value > 0),
  raw_close REAL,
  open_value REAL,
  high_value REAL,
  low_value REAL,
  volume INTEGER,
  currency TEXT,
  exchange_name TEXT,
  price_basis TEXT NOT NULL CHECK (price_basis IN ('adjusted_close', 'close')),
  source_url TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_retrieved_at TEXT NOT NULL,
  collected_at TEXT NOT NULL,
  UNIQUE (isin, observation_date, yahoo_symbol)
);

CREATE INDEX IF NOT EXISTS idx_etf_market_history_isin_symbol_date
  ON etf_market_history (isin, yahoo_symbol, observation_date DESC);

CREATE INDEX IF NOT EXISTS idx_etf_market_history_refresh
  ON etf_market_history (isin, ticker, yahoo_symbol);

-- The scheduled cursor must always have its singleton row. Without this seed,
-- UPDATE ... WHERE id = 1 silently affects zero rows and the same batch repeats.
CREATE TABLE IF NOT EXISTS etf_market_history_refresh_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_key TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO etf_market_history_refresh_state (id, last_key, updated_at)
VALUES (1, '', CURRENT_TIMESTAMP);

-- Public annual euro-fund rate snapshots, separate from daily market history.
CREATE TABLE IF NOT EXISTS assurance_euro_rates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contract_slug TEXT NOT NULL,
  fund_name TEXT,
  rate_year INTEGER NOT NULL,
  rate_pct REAL NOT NULL CHECK (rate_pct > -100 AND rate_pct < 1000),
  source_url TEXT NOT NULL,
  source_checked_at TEXT,
  collected_date TEXT NOT NULL,
  collected_at TEXT NOT NULL,
  UNIQUE (contract_slug, rate_year, source_url, collected_date)
);

CREATE INDEX IF NOT EXISTS idx_assurance_euro_rates_slug_year_collected
  ON assurance_euro_rates (contract_slug, rate_year, collected_at);

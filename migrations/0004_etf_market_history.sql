-- Daily ETF market-price history, separate from issuer NAV and insurance-contract performance.
CREATE TABLE IF NOT EXISTS etf_market_history (
  isin TEXT NOT NULL CHECK (length(isin) = 12),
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
  PRIMARY KEY (isin, observation_date, yahoo_symbol)
);
CREATE INDEX IF NOT EXISTS idx_etf_market_history_isin_date
  ON etf_market_history (isin, observation_date DESC);
CREATE INDEX IF NOT EXISTS idx_etf_market_history_symbol_date
  ON etf_market_history (yahoo_symbol, observation_date DESC);

-- The composite primary key already begins with (isin, observation_date),
-- so this secondary index duplicated the same lookup prefix and amplified
-- every insert/update without adding a distinct access path.
DROP INDEX IF EXISTS idx_etf_market_history_isin_date;

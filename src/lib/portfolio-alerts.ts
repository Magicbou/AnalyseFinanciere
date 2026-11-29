export type ThresholdSide = "below" | "inside" | "above";

export interface PortfolioThresholds {
  lower: number | null;
  upper: number | null;
}

export interface ThresholdEvaluation {
  previousSide: ThresholdSide | null;
  currentSide: ThresholdSide;
  crossed: "lower" | "upper" | null;
  shouldNotify: boolean;
}

function validThreshold(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

export function classifyThresholdSide(
  quote: number,
  thresholds: PortfolioThresholds
): ThresholdSide {
  if (!Number.isFinite(quote) || quote <= 0) {
    throw new Error("La cotation doit être un nombre positif et fini.");
  }
  if (validThreshold(thresholds.lower) && quote < thresholds.lower) return "below";
  if (validThreshold(thresholds.upper) && quote > thresholds.upper) return "above";
  return "inside";
}

/**
 * Emits an alert only when a newly observed quote enters a different
 * out-of-range state. Repeated quotes on the same side are silent.
 * Returning inside rearms the next lower/upper crossing.
 */
export function evaluateThresholdCrossing(
  quote: number,
  thresholds: PortfolioThresholds,
  previousSide: ThresholdSide | null
): ThresholdEvaluation {
  if (validThreshold(thresholds.lower) && validThreshold(thresholds.upper)
    && thresholds.lower >= thresholds.upper) {
    throw new Error("Le seuil bas doit être strictement inférieur au seuil haut.");
  }

  const currentSide = classifyThresholdSide(quote, thresholds);
  const crossed = currentSide === "below" && previousSide !== "below"
    ? "lower"
    : currentSide === "above" && previousSide !== "above"
      ? "upper"
      : null;

  return {
    previousSide,
    currentSide,
    crossed,
    shouldNotify: crossed !== null
  };
}


/**
 * Portfolio alerts must use the unadjusted market close and the quote currency
 * reported by the market-data provider. Never fall back to adjusted close.
 */
export function resolvePortfolioRawQuote(
  rawClose: unknown,
  currency: unknown
): { price: number; currency: string } | null {
  const normalizedCurrency = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  if (typeof rawClose !== "number" || !Number.isFinite(rawClose) || rawClose <= 0) return null;
  if (!/^[A-Z]{3}$/.test(normalizedCurrency)) return null;
  return { price: rawClose, currency: normalizedCurrency };
}


/** True only for a valid, unadjusted quote with a usable observation date. */
export function isFreshRawPortfolioQuote(
  quoteBasis: unknown,
  rawClose: unknown,
  quoteDate: unknown,
  now = Date.now()
): boolean {
  if (quoteBasis !== "raw_close" || typeof rawClose !== "number" || !Number.isFinite(rawClose) || rawClose <= 0) return false;
  if (typeof quoteDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(quoteDate)) return false;
  const quoteDay = Date.parse(quoteDate + "T00:00:00Z");
  if (!Number.isFinite(quoteDay) || new Date(quoteDay).toISOString().slice(0, 10) !== quoteDate) return false;
  const ageDays = (now - quoteDay) / 86400000;
  return Number.isFinite(ageDays) && ageDays >= -1 && ageDays <= 7;
}


export interface GlobalPortfolioPositionQuote {
  marketCurrency: unknown;
  quoteBasis: unknown;
  lastQuote: unknown;
  lastQuoteDate: unknown;
  quantity: unknown;
}

export interface GlobalPortfolioValue {
  value: number;
  currency: "EUR";
  quoteDate: string;
}

/**
 * A global value is usable only when every position has a fresh raw EUR close
 * from the same observation date. Mixed dates are not silently combined.
 */
export function resolveGlobalPortfolioValue(
  positions: GlobalPortfolioPositionQuote[],
  now = Date.now()
): GlobalPortfolioValue | null {
  if (!positions.length) return null;
  const quoteDate = positions[0].lastQuoteDate;
  if (typeof quoteDate !== "string") return null;

  let value = 0;
  for (const position of positions) {
    if (position.marketCurrency !== "EUR"
      || !isFreshRawPortfolioQuote(position.quoteBasis, position.lastQuote, position.lastQuoteDate, now)
      || position.lastQuoteDate !== quoteDate
      || typeof position.quantity !== "number"
      || !Number.isFinite(position.quantity)
      || position.quantity <= 0) {
      return null;
    }
    value += (position.lastQuote as number) * position.quantity;
  }

  return Number.isFinite(value) && value > 0
    ? { value, currency: "EUR", quoteDate }
    : null;
}

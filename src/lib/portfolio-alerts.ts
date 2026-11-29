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

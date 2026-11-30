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
  return Number.isFinite(ageDays) && ageDays >= 0 && ageDays <= 7;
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


export interface PortfolioProductForPosition {
  isin: string;
  ticker: string;
  name: string;
  currency?: string | null;
}

export interface PortfolioPositionDraft {
  isin: string;
  quantity: string;
  lower: string;
  upper: string;
}

export type PortfolioPositionDraftValidation =
  | { ok: true; quantity: number; lower: number | null; upper: number | null }
  | { ok: false; error: string };

function parsePositiveAmount(raw: string, required: boolean): number | null | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return required ? undefined : null;
  if (!/^\d+(?:[.,]\d+)?$/.test(trimmed)) return undefined;
  const value = Number(trimmed.replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

export function validatePortfolioPositionDraft(
  product: PortfolioProductForPosition | undefined,
  draft: PortfolioPositionDraft,
  existingIsins: string[]
): PortfolioPositionDraftValidation {
  if (!product || !product.ticker?.trim() || !product.isin?.trim()) {
    return { ok: false, error: "Sélectionne un ETF du catalogue vérifié avec un ticker." };
  }
  if (product.isin.toUpperCase() !== draft.isin.trim().toUpperCase()) {
    return { ok: false, error: "L'ETF sélectionné n'est plus disponible. Recharge le catalogue puis réessaie." };
  }
  const quantity = parsePositiveAmount(draft.quantity, true);
  if (quantity === undefined || quantity === null) {
    return { ok: false, error: "La quantité doit être un nombre strictement positif." };
  }
  const lower = parsePositiveAmount(draft.lower, false);
  if (lower === undefined) return { ok: false, error: "Le seuil bas doit être un prix positif." };
  const upper = parsePositiveAmount(draft.upper, false);
  if (upper === undefined) return { ok: false, error: "Le seuil haut doit être un prix positif." };
  if (lower !== null && upper !== null && lower >= upper) {
    return { ok: false, error: "Le seuil bas doit être inférieur au seuil haut." };
  }
  if (existingIsins.some(isin => isin.trim().toUpperCase() === product.isin.toUpperCase())) {
    return { ok: false, error: "Cet ISIN est déjà présent dans le portefeuille." };
  }
  return { ok: true, quantity, lower, upper };
}

export function calculateSharesFromInvestment(amount: number, executionPrice: number): number | null {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(executionPrice) || executionPrice <= 0) return null;
  const shares = amount / executionPrice;
  return Number.isFinite(shares) && shares > 0 ? shares : null;
}

export function validateDcaPlan(amount: number, startDate: string): boolean {
  if (!Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return false;
  const parsed = new Date(startDate + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === startDate;
}


export type ExecutedPurchase = { id: string; date: string; amount: number; executionPrice: number; fees: number };

export function validateExecutedPurchase(purchase: Omit<ExecutedPurchase, "id">): boolean {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(purchase.date)) return false;
  const parsed = new Date(purchase.date + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === purchase.date
    && Number.isFinite(purchase.amount) && purchase.amount > 0
    && Number.isFinite(purchase.executionPrice) && purchase.executionPrice > 0
    && Number.isFinite(purchase.fees) && purchase.fees >= 0;
}

export function summarizeExecutedPurchases(purchases: ExecutedPurchase[]): { shares: number; invested: number } {
  return purchases.reduce((total, purchase) => {
    const shares = calculateSharesFromInvestment(purchase.amount, purchase.executionPrice);
    if (!shares || !validateExecutedPurchase(purchase)) return total;
    return { shares: total.shares + shares, invested: total.invested + purchase.amount + purchase.fees };
  }, { shares: 0, invested: 0 });
}

import { normalizeOfficialPerformancePct } from "./official-performance";
import { isCompleteAmundiFinderPayload } from "./amundi-parser";

export type AmundiPerformanceFields = {
  performanceYtd: string | null;
  performance1y: string | null;
  performance3y: string | null;
  performance5y: string | null;
  performance10y: string | null;
};

export type AmundiPerformanceProduct = { isin: string } & AmundiPerformanceFields;

export type AmundiFinderProduct = { isin: string } & Partial<AmundiPerformanceFields>;

export type AmundiFinderPayload = {
  status?: string;
  completeness?: string | null;
  sourceTotal?: number | null;
  productCount?: number | null;
  failedPageCount?: number | null;
  paginationTruncated?: boolean | null;
  products?: AmundiFinderProduct[];
};

export type AmundiPerformanceResolution<T extends AmundiPerformanceProduct> = {
  products: T[];
  status: "ok" | "unavailable";
  coverage: number;
  sourceTotal: number | null;
};

const PERIOD_KEYS = [
  "performanceYtd", "performance1y", "performance3y", "performance5y", "performance10y"
] as const;

function fromFinder(value: unknown): string | null {
  const normalized = normalizeOfficialPerformancePct(value, null);
  return normalized === null ? null : String(normalized);
}

/**
 * The public Amundi ETF finder is the source of truth for the performance
 * columns displayed in the catalogue. MAPI metrics are deliberately not used
 * as a fallback: a present but conflicting MAPI value is not proof of accuracy.
 * An incomplete finder response invalidates all issuer performance fields.
 */
export function resolveAmundiOfficialPerformances<T extends AmundiPerformanceProduct>(
  products: readonly T[],
  payload: AmundiFinderPayload
): AmundiPerformanceResolution<T> {
  const empty = (product: T): T => ({
    ...product,
    performanceYtd: null,
    performance1y: null,
    performance3y: null,
    performance5y: null,
    performance10y: null
  });
  if (!isCompleteAmundiFinderPayload(payload) || !Array.isArray(payload.products)) {
    return { products: products.map(empty), status: "unavailable", coverage: 0, sourceTotal: null };
  }

  const publishedByIsin = new Map(
    payload.products.map(product => [String(product.isin ?? "").trim().toUpperCase(), product])
  );
  const resolved = products.map(product => {
    const published = publishedByIsin.get(product.isin.trim().toUpperCase());
    if (!published) return empty(product);
    return {
      ...product,
      performanceYtd: fromFinder(published.performanceYtd),
      performance1y: fromFinder(published.performance1y),
      performance3y: fromFinder(published.performance3y),
      performance5y: fromFinder(published.performance5y),
      performance10y: fromFinder(published.performance10y)
    };
  });
  const coverage = resolved.filter(product =>
    PERIOD_KEYS.some(key => product[key] !== null)
  ).length;
  return {
    products: resolved,
    status: "ok",
    coverage,
    sourceTotal: payload.sourceTotal ?? null
  };
}

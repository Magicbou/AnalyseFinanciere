import { isValidIsin } from "./etf-product";

type BlackRockValue = string | { d?: string; r?: number | null } | null | undefined;
type BlackRockRecord = Record<string, unknown>;

export type IsharesPublicProduct = {
  issuer: "iShares";
  name: string;
  ticker: string | null;
  isin: string;
  baseCurrency: string | null;
  domicile: string | null;
  terPct: number | null;
  assetsUnderManagement: string | null;
  aumDate: string | null;
  distributionType: string | null;
  sourceUrl: string;
  productUrl: string | null;
};

function isRecord(value: unknown): value is BlackRockRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function textValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return !text || text === "-" ? null : text;
}

function displayValue(value: BlackRockValue): string | null {
  if (typeof value === "string") return textValue(value);
  return value && typeof value.d === "string" ? textValue(value.d) : null;
}

function numericValue(value: unknown): number | null {
  if (!isRecord(value) || typeof value.r !== "number" || !Number.isFinite(value.r)) return null;
  return value.r;
}

/**
 * Parses the public BlackRock/iShares product-screener JSON.
 * Only rows explicitly tagged in productView as "ishares", with an ETF name
 * and a valid ISIN, are retained. Mutual funds, ETCs, ETNs and invalid rows
 * are deliberately excluded.
 */
export function parseIsharesPublicProducts(payload: unknown, sourceUrl: string): IsharesPublicProduct[] {
  if (!isRecord(payload)) return [];
  const products = new Map<string, IsharesPublicProduct>();

  for (const raw of Object.values(payload)) {
    if (!isRecord(raw)) continue;
    const views = Array.isArray(raw.productView) ? raw.productView : [];
    if (!views.some(view => typeof view === "string" && view.toLowerCase() === "ishares")) continue;

    const name = textValue(raw.fundName);
    const isin = typeof raw.isin === "string" ? raw.isin.trim().toUpperCase() : "";
    if (!name || !/\bETF\b/i.test(name) || /\b(?:ETC|ETN)\b/i.test(name) || !isValidIsin(isin)) continue;

    const productPath = textValue(raw.productPageUrl);
    let productUrl: string | null = null;
    if (productPath) {
      try {
        const candidate = new URL(productPath, "https://www.blackrock.com");
        if (candidate.hostname === "www.blackrock.com" && candidate.pathname.startsWith("/fr/particuliers/products/")) {
          productUrl = candidate.toString();
        }
      } catch {
        productUrl = null;
      }
    }
    const ticker = textValue(raw.localExchangeTicker);
    const baseCurrency = textValue(raw.seriesBaseCurrency);
    const domicile = textValue(raw.domicile);
    const terPct = numericValue(raw.ter);
    const aumValue = displayValue(raw.totalFundSizeInMillions as BlackRockValue);
    const aumDate = displayValue(raw.totalFundSizeInMillionsAsOf as BlackRockValue);
    const distributionType = textValue(raw.distributionFrequency);

    products.set(isin, {
      issuer: "iShares",
      name,
      ticker,
      isin,
      baseCurrency,
      domicile,
      terPct,
      assetsUnderManagement: aumValue ? `${aumValue} M` : null,
      aumDate,
      distributionType,
      sourceUrl,
      productUrl
    });
  }

  return [...products.values()];
}

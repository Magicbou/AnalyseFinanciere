/** Canonical ETF model shared by issuer connectors. ISIN identifies the fund/share class;
 * a listing is a separately traded instrument and must never be collapsed by ISIN alone.
 */
export type EtfIssuer = "Amundi" | "BNP Paribas" | "HSBC" | "iShares" | "SPDR" | "Xtrackers" | "Other";

export type EtfSourceEvidence = {
  sourceUrl: string;
  retrievedAt: string;
  documentDate: string | null;
  evidenceType: "official_catalogue" | "official_product_page" | "official_factsheet" | "official_kid";
};

export type EtfListing = {
  /** Stable identity of one exchange listing, not of the fund. */
  listingId: string;
  ticker: string;
  mic: string | null;
  exchangeName: string | null;
  tradingCurrency: string | null;
  sourceEvidence: EtfSourceEvidence;
};

export type EtfProduct = {
  isin: string;
  issuer: EtfIssuer;
  name: string;
  shareClassName: string | null;
  shareCurrency: string | null;
  ongoingChargesPct: number | null;
  listings: EtfListing[];
  identityEvidence: EtfSourceEvidence;
};

const ISIN_PATTERN = /^[A-Z]{2}[A-Z0-9]{10}$/;
const MIC_PATTERN = /^[A-Z0-9]{4}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export function isValidIsin(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const isin = value.trim().toUpperCase();
  if (!ISIN_PATTERN.test(isin)) return false;
  const expanded = [...isin].map(char => /[A-Z]/.test(char) ? String(char.charCodeAt(0) - 55) : char).join("");
  let sum = 0;
  for (let index = 0; index < expanded.length; index++) {
    let digit = Number(expanded[expanded.length - 1 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/** Build a listing only when the source provides a ticker and explicit evidence.
 * MIC and trading currency remain null when the issuer has not published them.
 */
export function createEtfListing(input: {
  ticker: string;
  mic?: string | null;
  exchangeName?: string | null;
  tradingCurrency?: string | null;
  sourceEvidence: EtfSourceEvidence;
}): EtfListing | null {
  const ticker = input.ticker.trim();
  if (!ticker || !input.sourceEvidence?.sourceUrl || !input.sourceEvidence?.retrievedAt) return null;
  const mic = input.mic?.trim().toUpperCase() || null;
  const tradingCurrency = input.tradingCurrency?.trim().toUpperCase() || null;
  if (mic && !MIC_PATTERN.test(mic)) return null;
  if (tradingCurrency && !CURRENCY_PATTERN.test(tradingCurrency)) return null;
  const exchangeName = input.exchangeName?.trim() || null;
  // Include all listing-defining fields: same ticker on different MICs/currencies remains distinct.
  const listingId = [ticker.toUpperCase(), mic ?? "NO-MIC", tradingCurrency ?? "NO-CURRENCY"].join("|");
  return { listingId, ticker, mic, exchangeName, tradingCurrency, sourceEvidence: input.sourceEvidence };
}

/** Merge source rows into fund identities while retaining every distinct exchange listing. */
export function groupEtfListings<T extends {
  isin: string;
  issuer: EtfIssuer;
  name: string;
  shareClassName?: string | null;
  shareCurrency?: string | null;
  ongoingChargesPct?: number | null;
  listing: EtfListing;
  identityEvidence: EtfSourceEvidence;
}>(rows: readonly T[]): EtfProduct[] {
  const products = new Map<string, EtfProduct>();
  for (const row of rows) {
    const isin = row.isin.trim().toUpperCase();
    if (!isValidIsin(isin)) continue;
    const existing = products.get(isin);
    if (existing) {
      if (existing.issuer !== row.issuer) continue; // Conflicting issuer attribution is quarantined.
      if (!existing.listings.some(item => item.listingId === row.listing.listingId)) existing.listings.push(row.listing);
      continue;
    }
    products.set(isin, {
      isin,
      issuer: row.issuer,
      name: row.name.trim(),
      shareClassName: row.shareClassName?.trim() || null,
      shareCurrency: row.shareCurrency?.trim().toUpperCase() || null,
      ongoingChargesPct: typeof row.ongoingChargesPct === "number" && Number.isFinite(row.ongoingChargesPct) ? row.ongoingChargesPct : null,
      listings: [row.listing],
      identityEvidence: row.identityEvidence
    });
  }
  return [...products.values()];
}

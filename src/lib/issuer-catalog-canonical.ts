import type { IssuerCatalogRecord } from "./issuer-catalog";
import type { BnpEasyPublicProduct } from "./bnp-easy-parser";
import type { IsharesPublicProduct } from "./ishares-parser";
import type { XtrackersPublicProduct } from "./xtrackers-parser";
import { isValidIsin, type EtfIssuer, type EtfProduct, type EtfSourceEvidence } from "./etf-product";

export type UnresolvedListingCandidate = {
  ticker: string;
  sourceEvidence: EtfSourceEvidence;
  reason: "mic_not_verified";
};

export type CanonicalIssuerProduct = EtfProduct & {
  /** Tickers are not promoted to exchange listings until a MIC is evidenced. */
  unresolvedListingCandidates: UnresolvedListingCandidate[];
  /** Names seen in additional official records; the first accepted name remains canonical. */
  sourceNames: string[];
};

export type DistributorAvailability = {
  distributor: "Fortuneo";
  isin: string;
  name: string;
  underlyingProvider: string | null;
  instrumentType: "ETF" | "ETP";
  description: string | null;
  sourceUrl: string;
  productUrl: string | null;
  retrievedAt: string;
};

export type CanonicalizationIssue = {
  record: IssuerCatalogRecord;
  reason: "invalid_isin" | "missing_name" | "invalid_source_url" | "conflicting_issuer" | "conflicting_product_attributes";
  acceptedIssuer?: EtfIssuer;
};

export type CanonicalIssuerCatalogResult = {
  products: CanonicalIssuerProduct[];
  distributorAvailability: DistributorAvailability[];
  quarantined: CanonicalizationIssue[];
};

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function evidence(sourceUrl: string, retrievedAt: string, evidenceType: EtfSourceEvidence["evidenceType"]): EtfSourceEvidence {
  return { sourceUrl, retrievedAt, documentDate: null, evidenceType };
}

function issuerOf(record: Exclude<IssuerCatalogRecord, { issuer: "Fortuneo" }>): EtfIssuer {
  return record.issuer;
}

function recordTicker(record: Exclude<IssuerCatalogRecord, { issuer: "Fortuneo" }>): {
  ticker: string; sourceUrl: string; evidenceType: EtfSourceEvidence["evidenceType"]
} | null {
  if (record.issuer === "BNP Paribas") {
    return record.ticker?.trim() && record.tickerSourceUrl && isHttpsUrl(record.tickerSourceUrl)
      ? { ticker: record.ticker.trim(), sourceUrl: record.tickerSourceUrl, evidenceType: "official_product_page" }
      : null;
  }
  if (record.issuer === "iShares") {
    return record.ticker?.trim()
      ? { ticker: record.ticker.trim(), sourceUrl: record.sourceUrl, evidenceType: "official_catalogue" }
      : null;
  }
  return null;
}

/**
 * Converts existing partial issuer feeds into the canonical fund/share-class model.
 * Fortuneo rows are deliberately kept as distributor availability, never as an issuer.
 * A ticker without an evidenced MIC remains a candidate and is not promoted to a listing.
 */
export function canonicalizeIssuerCatalogRecords(
  records: readonly IssuerCatalogRecord[],
  retrievedAt: string
): CanonicalIssuerCatalogResult {
  const timestamp = Date.parse(retrievedAt);
  if (!Number.isFinite(timestamp)) throw new Error("retrievedAt must be a valid timestamp");
  const normalizedRetrievedAt = new Date(timestamp).toISOString();
  const products = new Map<string, CanonicalIssuerProduct>();
  const distributorAvailability: DistributorAvailability[] = [];
  const quarantined: CanonicalizationIssue[] = [];

  for (const record of records) {
    const isin = record.isin.trim().toUpperCase();
    if (!isValidIsin(isin)) {
      quarantined.push({ record, reason: "invalid_isin" });
      continue;
    }
    if (!record.name.trim()) {
      quarantined.push({ record, reason: "missing_name" });
      continue;
    }
    if (!isHttpsUrl(record.sourceUrl)) {
      quarantined.push({ record, reason: "invalid_source_url" });
      continue;
    }

    if (record.issuer === "Fortuneo") {
      distributorAvailability.push({
        distributor: "Fortuneo",
        isin,
        name: record.name.trim(),
        underlyingProvider: record.provider?.trim() || null,
        instrumentType: record.instrumentType,
        description: record.description,
        sourceUrl: record.sourceUrl,
        productUrl: record.productUrl,
        retrievedAt: normalizedRetrievedAt
      });
      continue;
    }

    const issuer = issuerOf(record);
    const existing = products.get(isin);
    if (existing && existing.issuer !== issuer) {
      quarantined.push({ record, reason: "conflicting_issuer", acceptedIssuer: existing.issuer });
      continue;
    }

    const identityEvidence: EtfSourceEvidence[] = [
      evidence(record.sourceUrl, normalizedRetrievedAt, "official_catalogue")
    ];
    if (record.productUrl && isHttpsUrl(record.productUrl) && record.productUrl !== record.sourceUrl) {
      identityEvidence.push(evidence(record.productUrl, normalizedRetrievedAt, "official_product_page"));
    }

    const ticker = recordTicker(record);
    const unresolvedListingCandidates: UnresolvedListingCandidate[] = ticker
      ? [{
          ticker: ticker.ticker,
          sourceEvidence: evidence(ticker.sourceUrl, normalizedRetrievedAt, ticker.evidenceType),
          reason: "mic_not_verified"
        }]
      : [];

    const shareCurrency = record.issuer === "Xtrackers" ? record.shareCurrency : null;
    const ongoingChargesPct =
      record.issuer === "iShares" || record.issuer === "Xtrackers" ? record.terPct : null;

    if (existing) {
      if (
        (existing.shareCurrency && shareCurrency && existing.shareCurrency !== shareCurrency) ||
        (existing.ongoingChargesPct !== null && ongoingChargesPct !== null &&
          Number.isFinite(ongoingChargesPct) && existing.ongoingChargesPct !== ongoingChargesPct)
      ) {
        quarantined.push({ record, reason: "conflicting_product_attributes", acceptedIssuer: existing.issuer });
        continue;
      }
      if (!existing.shareCurrency && shareCurrency) existing.shareCurrency = shareCurrency;
      if (existing.ongoingChargesPct === null && typeof ongoingChargesPct === "number" && Number.isFinite(ongoingChargesPct)) {
        existing.ongoingChargesPct = ongoingChargesPct;
      }
      for (const item of identityEvidence) {
        if (!existing.identityEvidence.some(current =>
          current.sourceUrl === item.sourceUrl && current.evidenceType === item.evidenceType
        )) existing.identityEvidence.push(item);
      }
      if (!existing.sourceNames.includes(record.name.trim())) existing.sourceNames.push(record.name.trim());
      for (const candidate of unresolvedListingCandidates) {
        if (!existing.unresolvedListingCandidates.some(current =>
          current.ticker === candidate.ticker && current.sourceEvidence.sourceUrl === candidate.sourceEvidence.sourceUrl
        )) existing.unresolvedListingCandidates.push(candidate);
      }
      continue;
    }

    products.set(isin, {
      isin,
      issuer,
      name: record.name.trim(),
      shareClassName: null,
      shareCurrency,
      ongoingChargesPct: typeof ongoingChargesPct === "number" && Number.isFinite(ongoingChargesPct)
        ? ongoingChargesPct
        : null,
      listings: [],
      identityEvidence,
      unresolvedListingCandidates,
      sourceNames: [record.name.trim()]
    });
  }

  return { products: [...products.values()], distributorAvailability, quarantined };
}


export type PublicIssuerFeedSnapshot = {
  retrievedAt: string;
  bnp?: readonly BnpEasyPublicProduct[];
  ishares?: readonly IsharesPublicProduct[];
  xtrackers?: readonly XtrackersPublicProduct[];
};

/**
 * Bridges the actual source-specific parser outputs into the canonical adapter.
 * Each feed's own retrieval timestamp and source URLs are retained. Fields such
 * as iShares base currency are deliberately not re-labelled as share currency.
 */
export function canonicalizePublicIssuerFeeds(
  feeds: PublicIssuerFeedSnapshot
): CanonicalIssuerCatalogResult {
  const records: IssuerCatalogRecord[] = [];
  for (const product of feeds.bnp ?? []) {
    records.push({
      issuer: "BNP Paribas",
      name: product.name,
      isin: product.isin,
      sourceUrl: product.sourceUrl,
      productUrl: product.productUrl,
      ticker: product.ticker ?? null,
      tickerSourceUrl: product.tickerSourceUrl ?? null
    });
  }
  for (const product of feeds.ishares ?? []) {
    records.push({
      issuer: "iShares",
      name: product.name,
      ticker: product.ticker,
      isin: product.isin,
      baseCurrency: product.baseCurrency,
      terPct: product.terPct,
      assetsUnderManagement: product.assetsUnderManagement,
      aumDate: product.aumDate,
      sourceUrl: product.sourceUrl,
      productUrl: product.productUrl
    });
  }
  for (const product of feeds.xtrackers ?? []) {
    records.push({
      issuer: "Xtrackers",
      name: product.name,
      isin: product.isin,
      assetClass: product.assetClass,
      terPct: product.terPct,
      shareCurrency: product.shareCurrency,
      assetsUnderManagement: product.assetsUnderManagement,
      sourceUrl: product.sourceUrl,
      productUrl: product.productUrl
    });
  }
  return canonicalizeIssuerCatalogRecords(records, feeds.retrievedAt);
}

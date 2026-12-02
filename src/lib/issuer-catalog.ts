import type { AmundiCatalogProduct } from "./catalog";

export type IssuerCatalogRecord =
  | { issuer: "BNP Paribas"; name: string; isin: string; sourceUrl: string; productUrl: string }
  | { issuer: "iShares"; name: string; ticker: string | null; isin: string; baseCurrency: string | null; terPct: number | null; assetsUnderManagement: string | null; aumDate: string | null; sourceUrl: string; productUrl: string | null }
  | { issuer: "Xtrackers"; name: string; isin: string; assetClass: string | null; terPct: number | null; shareCurrency: string | null; assetsUnderManagement: string | null; sourceUrl: string };

function baseProduct(input: {
  issuer: "BNP Paribas" | "iShares" | "Xtrackers";
  name: string;
  isin: string;
  ticker?: string | null;
  currency?: string | null;
  ongoingCharges?: string | null;
  assetsUnderManagement?: string | null;
  exposure?: string | null;
  sourceUrl: string;
  officialProductUrl?: string | null;
}): AmundiCatalogProduct {
  return {
    issuer: input.issuer,
    name: input.name,
    isin: input.isin.trim().toUpperCase(),
    ticker: input.ticker ?? "",
    wkn: "",
    currency: input.currency ?? "",
    ongoingCharges: input.ongoingCharges ?? null,
    assetsUnderManagement: input.assetsUnderManagement ?? null,
    sfdr: null,
    exposure: input.exposure ?? null,
    nav: null,
    navDate: null,
    performanceYtd: null,
    performance1y: null,
    performance3y: null,
    performance5y: null,
    performance10y: null,
    sourceUrl: input.sourceUrl,
    officialProductUrl: input.officialProductUrl ?? null,
    certificationStatus: "partial",
    certificationReason: "Identité issue d'une source publique de l'émetteur ; VL, performances, place et éligibilité non établies."
  };
}

/** Adapts issuer records to the existing catalogue row shape without fabricating market data. */
export function mapIssuerCatalogRecords(records: readonly IssuerCatalogRecord[]): AmundiCatalogProduct[] {
  return records.map(record => {
    if (record.issuer === "BNP Paribas") {
      return baseProduct({
        issuer: record.issuer, name: record.name, isin: record.isin,
        sourceUrl: record.sourceUrl, officialProductUrl: record.productUrl
      });
    }
    if (record.issuer === "iShares") {
      return baseProduct({
        issuer: record.issuer, name: record.name, isin: record.isin,
        ticker: record.ticker, currency: record.baseCurrency,
        ongoingCharges: record.terPct === null ? null : record.terPct.toLocaleString("fr-FR") + " %",
        assetsUnderManagement: record.assetsUnderManagement, sourceUrl: record.sourceUrl,
        officialProductUrl: record.productUrl
      });
    }
    return baseProduct({
      issuer: record.issuer, name: record.name, isin: record.isin,
      currency: record.shareCurrency,
      ongoingCharges: record.terPct === null ? null : record.terPct.toLocaleString("fr-FR") + " %",
      assetsUnderManagement: record.assetsUnderManagement,
      exposure: record.assetClass, sourceUrl: record.sourceUrl
    });
  });
}

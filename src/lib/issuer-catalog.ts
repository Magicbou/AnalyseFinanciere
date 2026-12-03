import type { AmundiCatalogProduct } from "./catalog";

type OfficialPerformanceFields = {
  performanceYtd?: string | null; performance1y?: string | null; performance3y?: string | null;
  performance5y?: string | null; performance10y?: string | null;
  performanceAsOf?: string | null; performanceSourceUrl?: string | null;
};
export type IssuerCatalogRecord =
  | ({ issuer: "BNP Paribas"; name: string; isin: string; sourceUrl: string; productUrl: string; ticker?: string | null; tickerSourceUrl?: string | null } & OfficialPerformanceFields)
  | ({ issuer: "Fortuneo"; name: string; isin: string; assetClass: string | null; provider: string | null; description: string | null; instrumentType: "ETF" | "ETP"; sourceUrl: string; productUrl: string | null })
  | ({ issuer: "iShares"; name: string; ticker: string | null; isin: string; baseCurrency: string | null; terPct: number | null; assetsUnderManagement: string | null; aumDate: string | null; sourceUrl: string; productUrl: string | null } & OfficialPerformanceFields)
  | ({ issuer: "Xtrackers"; name: string; isin: string; assetClass: string | null; terPct: number | null; shareCurrency: string | null; assetsUnderManagement: string | null; sourceUrl: string; productUrl: string | null } & OfficialPerformanceFields);

function baseProduct(input: {
  issuer: "BNP Paribas" | "Fortuneo" | "iShares" | "Xtrackers";
  name: string;
  isin: string;
  ticker?: string | null;
  currency?: string | null;
  ongoingCharges?: string | null;
  assetsUnderManagement?: string | null;
  exposure?: string | null;
  sourceUrl: string;
  officialProductUrl?: string | null;
  description?: string | null;
  provider?: string | null;
  instrumentType?: "ETF" | "ETP";
  performanceYtd?: string | null; performance1y?: string | null; performance3y?: string | null;
  performance5y?: string | null; performance10y?: string | null;
  performanceAsOf?: string | null; performanceSourceUrl?: string | null;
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
    performanceYtd: input.performanceYtd ?? null,
    performance1y: input.performance1y ?? null,
    performance3y: input.performance3y ?? null,
    performance5y: input.performance5y ?? null,
    performance10y: input.performance10y ?? null,
    sourceUrl: input.sourceUrl,
    officialProductUrl: input.officialProductUrl ?? null,
    description: input.description ?? null,
    provider: input.provider ?? null,
    instrumentType: input.instrumentType,
    certificationStatus: "partial",
    certificationReason: "Identité issue d'une source publique de l'émetteur ; VL, performances, place et éligibilité non établies."
  };
}

/** Adapts issuer records to the existing catalogue row shape without fabricating market data. */
export function mapIssuerCatalogRecords(records: readonly IssuerCatalogRecord[]): AmundiCatalogProduct[] {
  return records.map(record => {
    if (record.issuer === "BNP Paribas") {
      return baseProduct({
        issuer: record.issuer, name: record.name, isin: record.isin, ticker: record.ticker,
        sourceUrl: record.sourceUrl, officialProductUrl: record.productUrl,
        performanceYtd: record.performanceYtd, performance1y: record.performance1y,
        performance3y: record.performance3y, performance5y: record.performance5y,
        performance10y: record.performance10y, performanceAsOf: record.performanceAsOf,
        performanceSourceUrl: record.performanceSourceUrl
      });
    }
    if (record.issuer === "Fortuneo") {
      return baseProduct({
        issuer: record.issuer, name: record.name, isin: record.isin,
        exposure: record.assetClass, description: record.description, provider: record.provider, instrumentType: record.instrumentType,
        sourceUrl: record.sourceUrl, officialProductUrl: record.productUrl
      });
    }
    if (record.issuer === "iShares") {
      return baseProduct({
        issuer: record.issuer, name: record.name, isin: record.isin,
        ticker: record.ticker, currency: record.baseCurrency,
        ongoingCharges: record.terPct === null ? null : record.terPct.toLocaleString("fr-FR") + " %",
        assetsUnderManagement: record.assetsUnderManagement, sourceUrl: record.sourceUrl,
        officialProductUrl: record.productUrl,
        performanceYtd: record.performanceYtd, performance1y: record.performance1y,
        performance3y: record.performance3y, performance5y: record.performance5y,
        performance10y: record.performance10y, performanceAsOf: record.performanceAsOf,
        performanceSourceUrl: record.performanceSourceUrl
      });
    }
    return baseProduct({
      issuer: record.issuer, name: record.name, isin: record.isin,
      currency: record.shareCurrency,
      ongoingCharges: record.terPct === null ? null : record.terPct.toLocaleString("fr-FR") + " %",
      assetsUnderManagement: record.assetsUnderManagement,
      exposure: record.assetClass, sourceUrl: record.sourceUrl, officialProductUrl: record.productUrl,
      performanceYtd: record.performanceYtd, performance1y: record.performance1y,
      performance3y: record.performance3y, performance5y: record.performance5y,
      performance10y: record.performance10y, performanceAsOf: record.performanceAsOf,
      performanceSourceUrl: record.performanceSourceUrl
    });
  });
}

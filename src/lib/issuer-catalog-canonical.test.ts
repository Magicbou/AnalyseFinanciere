import { describe, expect, it } from "vitest";
import { canonicalizeIssuerCatalogRecords, canonicalizePublicIssuerFeeds } from "./issuer-catalog-canonical";
import type { IssuerCatalogRecord } from "./issuer-catalog";

const retrievedAt = "2026-12-05T13:30:00.000Z";
const sourceUrl = "https://issuer.example/catalogue";

describe("canonical issuer adapter", () => {
  it("keeps BNP product identity without inventing a listing, MIC or trading currency", () => {
    const records: IssuerCatalogRecord[] = [{ issuer: "BNP Paribas", name: "BNP Paribas Easy CAC 40 ESG UCITS ETF", isin: "FR0010150458", ticker: "ESE", sourceUrl, productUrl: "https://issuer.example/bnp-fund" }];
    const result = canonicalizeIssuerCatalogRecords(records, retrievedAt);
    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({ isin: "FR0010150458", issuer: "BNP Paribas", listings: [], shareCurrency: null, ongoingChargesPct: null, unresolvedListingCandidates: [] });
  });

  it("keeps Fortuneo as distributor availability, not an ETF issuer", () => {
    const records: IssuerCatalogRecord[] = [{ issuer: "Fortuneo", name: "Amundi MSCI World II UCITS ETF DIST", isin: "FR0010315770", provider: "Amundi", assetClass: "ACTIONS Monde", description: "Exposition actions monde", instrumentType: "ETF", sourceUrl: "https://www.fortuneo.fr/assurance-vie/etf", productUrl: "https://www.amundietf.fr/fr/produits/example" }];
    const result = canonicalizeIssuerCatalogRecords(records, retrievedAt);
    expect(result.products).toEqual([]);
    expect(result.distributorAvailability).toMatchObject([{ distributor: "Fortuneo", underlyingProvider: "Amundi", isin: "FR0010315770" }]);
  });

  it("rejects restricted iShares and Xtrackers feeds before copying their data", () => {
    const restricted: IssuerCatalogRecord[] = [
      { issuer: "iShares", name: "iShares Example", ticker: "CSPX", isin: "IE00B5BMR087", baseCurrency: "USD", terPct: 0.07, assetsUnderManagement: null, aumDate: null, sourceUrl: "https://www.blackrock.com/catalogue", productUrl: null },
      { issuer: "Xtrackers", name: "Xtrackers Example", isin: "IE00BJ0KDQ92", assetClass: "Equity", terPct: 0.19, shareCurrency: "USD", assetsUnderManagement: null, currencyExposure: "Global", distributionPolicy: "1D", launchDate: null, sourceUrl: "https://etf.deutsche-am.com/product-finder/", productUrl: null }
    ];
    for (const record of restricted) expect(() => canonicalizeIssuerCatalogRecords([record], retrievedAt)).toThrow(/source ingestion is disabled pending written reuse authorization/);
  });

  it("quarantines invalid ISINs and rejects non-HTTPS provenance", () => {
    const records: IssuerCatalogRecord[] = [
      { issuer: "BNP Paribas", name: "Invalid", isin: "FR0000000000", sourceUrl, productUrl: "https://issuer.example/fund" },
      { issuer: "BNP Paribas", name: "No provenance", isin: "FR0010150458", sourceUrl: "http://issuer.example/catalogue", productUrl: "https://issuer.example/fund" }
    ];
    const result = canonicalizeIssuerCatalogRecords(records, retrievedAt);
    expect(result.products).toEqual([]);
    expect(result.quarantined.map(item => item.reason)).toEqual(["invalid_isin", "invalid_source_url"]);
  });

  it("canonicalizes the authorized BNP parser contract and retains provenance time", () => {
    const result = canonicalizePublicIssuerFeeds({ retrievedAt: "2026-12-05T13:40:00.000Z", bnp: [{
      issuer: "BNP Paribas", name: "BNP Paribas Easy CAC 40 ESG UCITS ETF", isin: "FR0010150458",
      sourceUrl: "https://mabanque.bnpparibas/fr/epargner/fonds-investissement/investir-etf/",
      productUrl: "https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/example-fr0010150458/", ticker: "ESE FP",
      tickerSourceUrl: "https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/example-fr0010150458/"
    }] });
    expect(result.products).toHaveLength(1);
    expect(result.products[0].issuer).toBe("BNP Paribas");
    expect(result.products[0].listings).toEqual([]);
    expect(result.products[0].unresolvedListingCandidates).toMatchObject([{ ticker: "ESE FP", reason: "mic_not_verified" }]);
    expect(result.products[0].identityEvidence[0].retrievedAt).toBe("2026-12-05T13:40:00.000Z");
    expect(result.quarantined).toHaveLength(0);
  });

  it("requires a parseable retrieval timestamp", () => {
    expect(() => canonicalizeIssuerCatalogRecords([], "not-a-date")).toThrow("retrievedAt must be a valid timestamp");
  });
});

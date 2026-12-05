import { describe, expect, it } from "vitest";
import { canonicalizeIssuerCatalogRecords } from "./issuer-catalog-canonical";
import type { IssuerCatalogRecord } from "./issuer-catalog";

const retrievedAt = "2026-12-05T13:30:00.000Z";
const sourceUrl = "https://issuer.example/catalogue";

describe("canonical multi-issuer adapter", () => {
  it("keeps an issuer product canonical without inventing a listing, MIC or trading currency", () => {
    const records: IssuerCatalogRecord[] = [{
      issuer: "iShares", name: "iShares Core S&P 500 UCITS ETF", ticker: "CSPX",
      isin: "IE00B5BMR087", baseCurrency: "USD", terPct: 0.07,
      assetsUnderManagement: null, aumDate: null, sourceUrl, productUrl: "https://issuer.example/fund"
    }];
    const result = canonicalizeIssuerCatalogRecords(records, retrievedAt);
    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({
      isin: "IE00B5BMR087", issuer: "iShares", listings: [],
      shareCurrency: null, ongoingChargesPct: 0.07,
      unresolvedListingCandidates: [{ ticker: "CSPX", reason: "mic_not_verified" }]
    });
    expect(result.products[0].identityEvidence).toHaveLength(2);
    expect(result.quarantined).toHaveLength(0);
  });

  it("keeps a BNP ticker unresolved unless an official ticker source is supplied and never guesses a MIC", () => {
    const records: IssuerCatalogRecord[] = [{
      issuer: "BNP Paribas", name: "BNP Paribas Easy CAC 40 ESG UCITS ETF",
      isin: "FR0010150458", ticker: "ESE", sourceUrl, productUrl: "https://issuer.example/bnp-fund"
    }];
    const result = canonicalizeIssuerCatalogRecords(records, retrievedAt);
    expect(result.products[0].listings).toEqual([]);
    expect(result.products[0].unresolvedListingCandidates).toEqual([]);
  });

  it("does not mistake Fortuneo distributor availability for an ETF issuer", () => {
    const records: IssuerCatalogRecord[] = [{
      issuer: "Fortuneo", name: "Amundi MSCI World II UCITS ETF DIST",
      isin: "FR0010315770", provider: "Amundi", assetClass: "ACTIONS Monde",
      description: "Exposition actions monde", instrumentType: "ETF",
      sourceUrl: "https://www.fortuneo.fr/assurance-vie/etf",
      productUrl: "https://www.amundietf.fr/fr/produits/example"
    }];
    const result = canonicalizeIssuerCatalogRecords(records, retrievedAt);
    expect(result.products).toEqual([]);
    expect(result.distributorAvailability).toMatchObject([{
      distributor: "Fortuneo", underlyingProvider: "Amundi", isin: "FR0010315770"
    }]);
  });

  it("quarantines conflicting issuer claims for the same ISIN", () => {
    const records: IssuerCatalogRecord[] = [
      { issuer: "BNP Paribas", name: "BNP Example", isin: "FR0010150458", sourceUrl, productUrl: "https://issuer.example/fund" },
      { issuer: "iShares", name: "iShares Example", ticker: null, isin: "FR0010150458",
        baseCurrency: null, terPct: null, assetsUnderManagement: null, aumDate: null,
        sourceUrl, productUrl: "https://issuer.example/fund" }
    ];
    const result = canonicalizeIssuerCatalogRecords(records, retrievedAt);
    expect(result.products).toHaveLength(1);
    expect(result.products[0].issuer).toBe("BNP Paribas");
    expect(result.quarantined).toMatchObject([{ reason: "conflicting_issuer", acceptedIssuer: "BNP Paribas" }]);
  });

  it("merges repeated same-issuer evidence without duplicating products or tickers", () => {
    const records: IssuerCatalogRecord[] = [
      { issuer: "iShares", name: "iShares Core S&P 500 UCITS ETF", ticker: "CSPX",
        isin: "IE00B5BMR087", baseCurrency: "USD", terPct: 0.07,
        assetsUnderManagement: null, aumDate: null, sourceUrl, productUrl: "https://issuer.example/fund" },
      { issuer: "iShares", name: "iShares Core S&P 500 UCITS ETF", ticker: "CSPX",
        isin: "IE00B5BMR087", baseCurrency: "USD", terPct: 0.07,
        assetsUnderManagement: null, aumDate: null, sourceUrl, productUrl: "https://issuer.example/fund" }
    ];
    const result = canonicalizeIssuerCatalogRecords(records, retrievedAt);
    expect(result.products).toHaveLength(1);
    expect(result.products[0].unresolvedListingCandidates).toHaveLength(1);
    expect(result.products[0].identityEvidence).toHaveLength(1);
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


  it("quarantines contradictory TER claims instead of silently keeping the first value", () => {
    const records: IssuerCatalogRecord[] = [
      { issuer: "iShares", name: "iShares Example", ticker: null, isin: "IE00B5BMR087",
        baseCurrency: null, terPct: 0.07, assetsUnderManagement: null, aumDate: null,
        sourceUrl, productUrl: null },
      { issuer: "iShares", name: "iShares Example", ticker: null, isin: "IE00B5BMR087",
        baseCurrency: null, terPct: 0.12, assetsUnderManagement: null, aumDate: null,
        sourceUrl, productUrl: null }
    ];
    const result = canonicalizeIssuerCatalogRecords(records, retrievedAt);
    expect(result.products[0].ongoingChargesPct).toBe(0.07);
    expect(result.quarantined).toMatchObject([{ reason: "conflicting_product_attributes" }]);
  });

  it("requires a parseable retrieval timestamp", () => {
    expect(() => canonicalizeIssuerCatalogRecords([], "not-a-date")).toThrow("retrievedAt must be a valid timestamp");
  });
});

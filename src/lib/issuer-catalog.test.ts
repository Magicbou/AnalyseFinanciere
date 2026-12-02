import { describe, expect, it } from "vitest";
import { mapIssuerCatalogRecords } from "./issuer-catalog";

describe("multi-issuer catalogue adapters", () => {
  it("maps BNP Paribas products without inventing trading or performance data", () => {
    const [product] = mapIssuerCatalogRecords([{
      issuer: "BNP Paribas", name: "BNP Paribas Easy CAC 40 ESG UCITS ETF",
      isin: "FR0010150458", sourceUrl: "https://example.com/catalogue",
      productUrl: "https://example.com/fund"
    }]);
    expect(product).toMatchObject({
      issuer: "BNP Paribas", isin: "FR0010150458",
      officialProductUrl: "https://example.com/fund",
      ticker: "", currency: "", nav: null, navDate: null,
      performance1y: null, performance3y: null, performance5y: null,
      performance10y: null, certificationStatus: "partial"
    });
  });

  it("preserves only fields explicitly published by iShares", () => {
    const [product] = mapIssuerCatalogRecords([{
      issuer: "iShares", name: "iShares Core S&P 500 UCITS ETF",
      ticker: "CSPX", isin: "IE00B5BMR087", baseCurrency: "Euro",
      terPct: 0.07, assetsUnderManagement: "157 792,21 M", aumDate: "01-déc-2026",
      sourceUrl: "https://example.com/ishares", productUrl: "https://example.com/fund"
    }]);
    expect(product).toMatchObject({
      issuer: "iShares", ticker: "CSPX", currency: "Euro",
      officialProductUrl: "https://example.com/fund",
      assetsUnderManagement: "157 792,21 M", ongoingCharges: "0,07 %",
      nav: null, performance1y: null
    });
  });

  it("keeps Xtrackers TER and asset class but does not infer a listing", () => {
    const [product] = mapIssuerCatalogRecords([{
      issuer: "Xtrackers", name: "Xtrackers MSCI World UCITS ETF",
      isin: "IE00BJ0KDQ92", assetClass: "Equity", terPct: 0.19,
      shareCurrency: "USD", assetsUnderManagement: null,
      sourceUrl: "https://example.com/xtrackers", productUrl: null
    }]);
    expect(product).toMatchObject({
      issuer: "Xtrackers", ticker: "", currency: "USD",
      ongoingCharges: "0,19 %", exposure: "Equity",
      assetsUnderManagement: null, nav: null, performance1y: null
    });
  });
});



  it("maps Fortuneo-listed products with the underlying manager and official description, without inventing market data", () => {
    const [product] = mapIssuerCatalogRecords([{
      issuer: "Fortuneo", name: "Amundi MSCI World II UCITS ETF DIST", instrumentType: "ETF",
      isin: "FR0010315770", provider: "Amundi", assetClass: "ACTIONS Monde",
      description: "Investit sur les marchés actions mondiaux.",
      sourceUrl: "https://www.fortuneo.fr/assurance-vie/etf",
      productUrl: "https://www.amundietf.fr/fr/particuliers/produits/fiche"
    }]);
    expect(product).toMatchObject({
      issuer: "Fortuneo", isin: "FR0010315770", instrumentType: "ETF", provider: "Amundi",
      exposure: "ACTIONS Monde", description: "Investit sur les marchés actions mondiaux.",
      officialProductUrl: "https://www.amundietf.fr/fr/particuliers/produits/fiche",
      currency: "", ticker: "", ongoingCharges: null, nav: null, navDate: null,
      performance1y: null, performance3y: null, performance5y: null,
      performance10y: null, certificationStatus: "partial"
    });
  });

describe("official issuer performance passthrough", () => {
  it("preserves explicitly supplied periods and leaves unpublished periods empty", () => {
    const [product] = mapIssuerCatalogRecords([{
      issuer: "iShares", name: "iShares Example UCITS ETF", ticker: "EXM", isin: "IE00B5BMR087",
      baseCurrency: "USD", terPct: 0.1, assetsUnderManagement: null, aumDate: null,
      sourceUrl: "https://www.blackrock.com/catalogue", productUrl: "https://www.blackrock.com/fr/particuliers/products/example",
      performance1y: "12.34", performance3y: "35.67", performanceAsOf: "2026-11-30",
      performanceSourceUrl: "https://www.blackrock.com/fr/particuliers/products/example"
    }]);
    expect(product).toMatchObject({ performance1y: "12.34", performance3y: "35.67", performance5y: null, performance10y: null });
  });
});

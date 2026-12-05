import { describe, expect, it } from "vitest";
import { getProductQualityReport } from "../../src/lib/catalog-quality";
import type { AmundiCatalogProduct } from "../../src/lib/catalog";

const officialProduct = (overrides: Partial<AmundiCatalogProduct> = {}): AmundiCatalogProduct => ({
  issuer: "Amundi",
  sourceType: "amundi",
  sourceUrl: "https://www.amundietf.fr/fr/particuliers/produits-etf/recherche",
  name: "Amundi test ETF",
  isin: "LU1135865084",
  ticker: "SP5C FP",
  wkn: "",
  currency: "EUR",
  ongoingCharges: "0,05 %",
  assetsUnderManagement: null,
  sfdr: null,
  exposure: "Actions",
  nav: "5.2362",
  navDate: "25/11/2026",
  performanceYtd: "6,17 %",
  performance1y: "8,52 %",
  performance3y: "63,59 %",
  performance5y: "63,51 %",
  performance10y: "278,87 %",
  srri: "4",
  listings: [{ ticker: "SP5C FP", exchangePlace: "Euronext Paris", countryCodes: ["FR"] }],
  ...overrides
});

describe("field-level catalogue quality", () => {
  it("certifies only official identity and dated positive NAV, not unrelated fields", () => {
    const report = getProductQualityReport(officialProduct());
    expect(report.fiche.status).toBe("certified");
    expect(report.nav.status).toBe("certified");
    expect(report.srri.status).toBe("certified");
    expect(report.performances.every(item => item.status === "partial")).toBe(true);
    expect(report.listings.status).toBe("partial");
    expect(report.history.status).toBe("unverified");
  });

  it("does not certify a manual product even when it contains plausible values", () => {
    const report = getProductQualityReport(officialProduct({ sourceType: "manual" }));
    expect(report.fiche.status).toBe("unverified");
    expect(report.nav.status).toBe("unverified");
    expect(report.srri.status).toBe("unverified");
    expect(report.performances.every(item => item.status === "unverified")).toBe(true);
  });

  it("rejects invalid calendar NAV dates and unsupported source URLs", () => {
    expect(getProductQualityReport(officialProduct({ navDate: "31/02/2026" })).nav.status).toBe("unverified");
    expect(getProductQualityReport(officialProduct({
      sourceUrl: "https://example.com/fr/particuliers/produits-etf/recherche"
    })).fiche.status).toBe("unverified");
  });

  it("keeps listings partial until independent MIC verification and rejects unknown venues", () => {
    const valid = getProductQualityReport(officialProduct());
    expect(valid.listings.status).toBe("partial");
    expect(getProductQualityReport(officialProduct({
      listings: [{ ticker: "SP5C XX", exchangePlace: null, countryCodes: [] }]
    })).listings.status).toBe("unverified");
  });
});

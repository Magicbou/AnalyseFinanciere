import { describe, expect, it } from "vitest";
import { getProductQualityReport } from "./catalog-quality";
import type { AmundiCatalogProduct } from "./catalog";

const officialProduct: AmundiCatalogProduct = {
  ticker: "CW8 FP",
  wkn: "A2H59Q",
  name: "Amundi MSCI World UCITS ETF Acc",
  isin: "LU1681043599",
  currency: "EUR",
  ongoingCharges: "0.18 %",
  assetsUnderManagement: "125000000",
  sfdr: "Article 8",
  exposure: "MSCI World",
  nav: "520.12",
  navDate: "26/11/2026",
  performanceYtd: "7.5",
  performance1y: "12.3",
  performance3y: "8.4",
  performance5y: null,
  performance10y: "9.1",
  srri: "4",
  sourceUrl: "https://www.amundietf.fr/fr/particuliers/produits-etf/recherche",
  sourceType: "amundi",
  listings: [
    { ticker: "CW8 FP", exchangePlace: "Euronext Paris", countryCodes: ["FRA"] },
    { ticker: "CW8 GY", exchangePlace: "Xetra", countryCodes: ["DEU"] }
  ],
  declaredListingPlaces: ["Euronext Paris", "Xetra"],
  listingPlaceMismatch: false
};

describe("ETF catalogue quality statuses", () => {
  it("verifies an official Amundi fiche when the source, ISIN format and name are valid", () => {
    const report = getProductQualityReport(officialProduct);
    expect(report.fiche).toMatchObject({ status: "certified", label: "Vérifiée" });
    expect(report.fiche.detail).toContain("API officielle Amundi");
  });

  it("evaluates each performance horizon independently without downgrading available periods", () => {
    const report = getProductQualityReport(officialProduct);
    expect(report.performances).toHaveLength(5);
    expect(report.performances.map(item => [item.name, item.status, item.label])).toEqual([
      ["Perf. YTD", "partial", "Publiée"],
      ["Perf. 1 an", "partial", "Publiée"],
      ["Perf. 3 ans", "partial", "Publiée"],
      ["Perf. 5 ans", "unverified", "Non publiée"],
      ["Perf. 10 ans", "partial", "Publiée"]
    ]);
    expect(report.performances[3].detail).toContain("Aucune estimation ni interpolation");
  });

  it("does not certify manually entered values, even when they look numerically valid", () => {
    const report = getProductQualityReport({
      ...officialProduct,
      sourceType: "manual",
      sourceUrl: "https://example.com/product"
    });
    expect(report.fiche.status).toBe("unverified");
    expect(report.nav.status).toBe("unverified");
    expect(report.srri.status).toBe("unverified");
    expect(report.performances.every(item => item.status === "unverified")).toBe(true);
    expect(report.listings.status).toBe("unverified");
    expect(report.history.status).toBe("unverified");
  });

  it("does not validate a malformed publication date or impossible calendar date", () => {
    expect(getProductQualityReport({ ...officialProduct, navDate: "31/02/2026" }).nav.status).toBe("unverified");
    expect(getProductQualityReport({ ...officialProduct, navDate: "2026-11-26" }).nav.status).toBe("unverified");
  });

  it("keeps listings partial until the MIC is independently confirmed", () => {
    const report = getProductQualityReport(officialProduct);
    expect(report.listings).toMatchObject({ status: "partial", label: "MIC à confirmer" });
  });

  it("rejects unknown listing suffixes and mismatches with Amundi-declared venues", () => {
    expect(getProductQualityReport({
      ...officialProduct,
      listings: [{ ticker: "CW8 ZZ", exchangePlace: null, countryCodes: ["FRA"] }]
    }).listings.status).toBe("unverified");
    expect(getProductQualityReport({ ...officialProduct, listingPlaceMismatch: true }).listings.status).toBe("unverified");
  });

  it("does not trust an official-looking product from a non-Amundi host", () => {
    const report = getProductQualityReport({ ...officialProduct, sourceUrl: "https://amundi-fake.example/fr/particuliers/produits-etf/recherche" });
    expect(report.fiche.status).toBe("unverified");
    expect(report.performances.every(item => item.status === "unverified")).toBe(true);
  });

  it("supports zero and negative returns as published numeric performance values", () => {
    const report = getProductQualityReport({
      ...officialProduct, performanceYtd: "0", performance1y: "-4.25"
    });
    expect(report.performances[0]).toMatchObject({ status: "partial", label: "Publiée" });
    expect(report.performances[1]).toMatchObject({ status: "partial", label: "Publiée" });
  });
});

import { describe, expect, it } from "vitest";
import { getVerifiedEtfRiskIndicator } from "./etf-risk";
import etfRiskRegistry from "../../data/amundi-etf-risk-verified.json";
import insuranceRiskRegistry from "../../data/assurance-vie-uc-risk-verified.json";

describe("getVerifiedEtfRiskIndicator", () => {
  it("returns an official SRI entry for a normalized ISIN", () => {
    expect(getVerifiedEtfRiskIndicator({ "LU0000000001": { value: 5, type: "SRI", sourceUrl: "https://issuer.example/kid.pdf", documentDate: "2026-11-01", checkedAt: "2026-11-30" } }, "lu0000000001")).toEqual({ value: 5, type: "SRI", sourceUrl: "https://issuer.example/kid.pdf", documentDate: "2026-11-01", checkedAt: "2026-11-30" });
  });
  it("accepts SRRI without relabelling it as SRI", () => {
    expect(getVerifiedEtfRiskIndicator({ "LU0000000001": { value: 3, type: "SRRI", sourceUrl: "https://issuer.example/kiid.pdf", documentDate: "2026-11-01", checkedAt: "2026-11-30" } }, "LU0000000001")?.type).toBe("SRRI");
  });
  it("rejects invalid levels, insecure sources and future dates", () => {
    for (const entry of [
      { value: 8, type: "SRI", sourceUrl: "https://issuer.example/kid.pdf", documentDate: "2026-11-01", checkedAt: "2026-11-30" },
      { value: 4, type: "SRI", sourceUrl: "http://issuer.example/kid.pdf", documentDate: "2026-11-01", checkedAt: "2026-11-30" },
      { value: 4, type: "SRI", sourceUrl: "https://issuer.example/kid.pdf", documentDate: "2026-11-01", checkedAt: "2999-01-01" }
    ]) expect(getVerifiedEtfRiskIndicator({ "LU0000000001": entry }, "LU0000000001")).toBeNull();
  });
  it("returns null when the issuer document has not been verified", () => {
    expect(getVerifiedEtfRiskIndicator({}, "LU0000000001")).toBeNull();
  });
});


describe("verified risk data registries", () => {
  it("contains only valid, dated issuer risk entries for ETF ISINs", () => {
    const products = etfRiskRegistry.products as Record<string, unknown>;
    expect(Object.keys(products).length).toBeGreaterThan(0);
    for (const [isin, entry] of Object.entries(products)) {
      expect(isin).toMatch(/^[A-Z]{2}[A-Z0-9]{10}$/);
      expect(getVerifiedEtfRiskIndicator(products, isin)).not.toBeNull();
      expect(getVerifiedEtfRiskIndicator(products, isin)?.documentDate).toMatch(/^\\d{4}-\\d{2}-\\d{2}$/);
    }
  });

  it("keeps insurance support risk indicators attached to unique valid ISINs", () => {
    const contracts = insuranceRiskRegistry.contracts as Record<string, Array<Record<string, unknown>>>;
    for (const supports of Object.values(contracts)) {
      const isins = supports.map(support => support.isin);
      expect(new Set(isins).size).toBe(isins.length);
      for (const support of supports) {
        expect(support.isin).toMatch(/^[A-Z]{2}[A-Z0-9]{10}$/);
        expect(getVerifiedEtfRiskIndicator({ [String(support.isin)]: support }, String(support.isin))).not.toBeNull();
      }
    }
  });
});

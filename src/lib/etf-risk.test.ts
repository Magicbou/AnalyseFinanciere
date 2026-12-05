import { describe, expect, it } from "vitest";
import { getCatalogSrriValue, getVerifiedEtfRiskIndicator } from "./etf-risk";
import etfRiskRegistry from "../../data/amundi-etf-risk-verified.json";
import insuranceRiskRegistry from "../../data/assurance-vie-uc-risk-verified.json";

function isValidIsin(isin: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) return false;
  const expanded = [...isin].map(character =>
    /[A-Z]/.test(character) ? String(character.charCodeAt(0) - 55) : character
  ).join("");
  let sum = 0;
  let doubleDigit = false;
  for (let index = expanded.length - 1; index >= 0; index--) {
    let digit = Number(expanded[index]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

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
    for (const isin of Object.keys(products)) {
      expect(isValidIsin(isin)).toBe(true);
      expect(getVerifiedEtfRiskIndicator(products, isin)).not.toBeNull();
      expect(getVerifiedEtfRiskIndicator(products, isin)?.documentDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("keeps insurance support risk indicators attached to unique valid ISINs", () => {
    const contracts = insuranceRiskRegistry.contracts as Record<string, Array<Record<string, unknown>>>;
    for (const supports of Object.values(contracts)) {
      const isins = supports.map(support => support.isin);
      expect(new Set(isins).size).toBe(isins.length);
      for (const support of supports) {
        expect(isValidIsin(String(support.isin))).toBe(true);
        expect(getVerifiedEtfRiskIndicator({ [String(support.isin)]: support }, String(support.isin))).not.toBeNull();
      }
    }
  });
});

describe("catalogue SRRI values", () => {
  it("accepts only explicit integer classes from 1 to 7", () => {
    for (let value = 1; value <= 7; value++) {
      expect(getCatalogSrriValue(String(value))).toBe(value);
      expect(getCatalogSrriValue(value)).toBe(value);
    }
    for (const value of [null, undefined, "", "0", "8", "3.5", " 4 ", "SRRI 5", "unknown", Number.NaN]) {
      expect(getCatalogSrriValue(value)).toBeNull();
    }
  });
});

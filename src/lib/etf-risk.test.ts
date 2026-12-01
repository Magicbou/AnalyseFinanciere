import { describe, expect, it } from "vitest";
import { getVerifiedEtfRiskIndicator } from "./etf-risk";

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

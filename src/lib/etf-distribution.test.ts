import { describe, expect, it } from "vitest";
import { classifyDividendDistributionPolicy, dividendDistributionLabel } from "./etf-distribution";

describe("ETF dividend distribution policy", () => {
  it("recognizes explicit distributing policies", () => {
    expect(classifyDividendDistributionPolicy("Distribution")).toBe("yes");
    expect(classifyDividendDistributionPolicy("DIST")).toBe("yes");
    expect(classifyDividendDistributionPolicy({ label: "Distributing" })).toBe("yes");
  });
  it("recognizes explicit accumulating policies", () => {
    expect(classifyDividendDistributionPolicy("Accumulation")).toBe("no");
    expect(classifyDividendDistributionPolicy("ACC")).toBe("no");
    expect(classifyDividendDistributionPolicy({ value: "Capitalisation" })).toBe("no");
  });
  it("never infers the policy from missing or ambiguous data", () => {
    expect(classifyDividendDistributionPolicy(null)).toBe("unverified");
    expect(classifyDividendDistributionPolicy("")).toBe("unverified");
    expect(classifyDividendDistributionPolicy("Income")).toBe("unverified");
    expect(classifyDividendDistributionPolicy("DIST ETF name only")).toBe("unverified");
  });
  it("uses unambiguous French labels", () => {
    expect(dividendDistributionLabel("yes")).toBe("OUI");
    expect(dividendDistributionLabel("no")).toBe("NON");
    expect(dividendDistributionLabel("unverified")).toBe("NON VÉRIFIÉ");
  });
});

import { describe, expect, it } from "vitest";
import {
  filterByEligibility,
  getDocumentedAvIsins,
  getAvContractEvidence,
  matchesEligibility,
  isCtoOnlyEtf
} from "./etf-eligibility";

const avRegistry = {
  methodology: "Supports explicitement documentés",
  contracts: {
    "lucya-cnp": [{ isin: "FR0013380607", name: "ETF A" }],
    "fortuneo-vie": [{ isin: "IE00B4L5Y983", name: "ETF B" }],
    invalid: [{ isin: "not-an-isin" }, null]
  }
};

describe("ETF eligibility evidence", () => {
  it("extracts only valid ISINs explicitly present in the AV registry", () => {
    expect([...getDocumentedAvIsins(avRegistry)].sort()).toEqual([
      "FR0013380607",
      "IE00B4L5Y983"
    ]);
  });

  it("keeps the exact contract evidence for each ISIN", () => {
    const evidence = getAvContractEvidence({
      contracts: {
        "lucya-cnp": [{ isin: "FR0013380607" }],
        "fortuneo-vie": [{ isin: "FR0013380607" }, { isin: "IE00B4L5Y983" }]
      }
    });
    expect(evidence.get("FR0013380607")).toEqual(["lucya-cnp", "fortuneo-vie"]);
    expect(evidence.get("IE00B4L5Y983")).toEqual(["fortuneo-vie"]);
    expect(evidence.has("LU0000000000")).toBe(false);
  });

  it("fails closed when the registry is missing or malformed", () => {
    expect(getDocumentedAvIsins(null).size).toBe(0);
    expect(getDocumentedAvIsins({ contracts: [] }).size).toBe(0);
  });

  it("keeps all ETFs visible in the unfiltered catalogue", () => {
    const products = [{ isin: "FR0013380607" }, { isin: "LU0000000000" }];
    expect(filterByEligibility(products, "all", new Set(["FR0013380607"]), new Set())).toEqual(products);
  });

  it("filters AV and PEA only from explicit evidence", () => {
    const av = new Set(["FR0013380607"]);
    const pea = new Set(["LU0000000000"]);
    expect(matchesEligibility("FR0013380607", "assurance-vie", av, pea)).toBe(true);
    expect(matchesEligibility("LU0000000000", "assurance-vie", av, pea)).toBe(false);
    expect(matchesEligibility("LU0000000000", "pea", av, pea)).toBe(true);
  });

  it("uses the intersection for the both category", () => {
    const av = new Set(["FR0013380607", "IE00B4L5Y983"]);
    const pea = new Set(["FR0013380607"]);
    expect(matchesEligibility("FR0013380607", "both", av, pea)).toBe(true);
    expect(matchesEligibility("IE00B4L5Y983", "both", av, pea)).toBe(false);
  });

  it("returns no PEA or both matches when there is no verified PEA registry", () => {
    const products = [{ isin: "FR0013380607" }, { isin: "LU0000000000" }];
    const av = new Set(["FR0013380607"]);
    expect(filterByEligibility(products, "pea", av, new Set())).toEqual([]);
    expect(filterByEligibility(products, "both", av, new Set())).toEqual([]);
  });
  it("classifies CTO-only ETFs only when both Amundi evidence collections are complete", () => {
    const av = new Set(["FR0013380607"]);
    const pea = new Set(["LU0000000000"]);
    expect(isCtoOnlyEtf("IE00B4L5Y983", "Amundi", av, pea, true, true)).toBe(true);
    expect(isCtoOnlyEtf("IE00B4L5Y983", "Amundi", av, pea, false, true)).toBe(false);
    expect(isCtoOnlyEtf("IE00B4L5Y983", "Amundi", av, pea, true, false)).toBe(false);
    expect(isCtoOnlyEtf("IE00B4L5Y983", "iShares", av, pea, true, true)).toBe(false);
    expect(isCtoOnlyEtf("FR0013380607", "Amundi", av, pea, true, true)).toBe(false);
    expect(isCtoOnlyEtf("LU0000000000", "Amundi", av, pea, true, true)).toBe(false);
  });

});
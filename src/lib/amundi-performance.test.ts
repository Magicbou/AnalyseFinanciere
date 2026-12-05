import { describe, expect, it } from "vitest";
import { resolveAmundiOfficialPerformances } from "./amundi-performance";

const product = {
  isin: "LU0496786574",
  performanceYtd: "-4.9",
  performance1y: "-4.9",
  performance3y: "41.84",
  performance5y: "84.46",
  performance10y: "318.32"
};

describe("Amundi official performance resolution", () => {
  it("overrides conflicting MAPI metrics with the complete public ETF finder values", () => {
    const result = resolveAmundiOfficialPerformances([product], {
      status: "ok",
      completeness: "complete",
      sourceTotal: 654,
      productCount: 654,
      failedPageCount: 0,
      paginationTruncated: false,
      products: [{
        isin: "LU0496786574",
        performanceYtd: "18,10 %",
        performance1y: "17,09 %",
        performance3y: "66,50 %",
        performance5y: "79,94 %",
        performance10y: "286,04 %"
      }]
    });
    expect(result.status).toBe("ok");
    expect(result.coverage).toBe(1);
    expect(result.products[0]).toMatchObject({
      performanceYtd: "18.1",
      performance1y: "17.09",
      performance3y: "66.5",
      performance5y: "79.94",
      performance10y: "286.04"
    });
  });

  it("does not fall back to conflicting MAPI values when the finder is incomplete", () => {
    const result = resolveAmundiOfficialPerformances([product], {
      status: "ok",
      completeness: "partial",
      sourceTotal: null,
      productCount: 8,
      failedPageCount: 1,
      paginationTruncated: false,
      products: [{
        isin: "LU0496786574",
        performance1y: "17,09 %",
        performance3y: "66,50 %"
      }]
    });
    expect(result.status).toBe("unavailable");
    expect(result.coverage).toBe(0);
    expect(result.products[0]).toMatchObject({
      performanceYtd: null,
      performance1y: null,
      performance3y: null,
      performance5y: null,
      performance10y: null
    });
  });

  it("leaves missing issuer periods unavailable and never substitutes MAPI values", () => {
    const result = resolveAmundiOfficialPerformances([product], {
      status: "ok",
      completeness: "complete",
      sourceTotal: 654,
      productCount: 654,
      failedPageCount: 0,
      paginationTruncated: false,
      products: [{
        isin: "LU0496786574",
        performance1y: "17,09 %",
        performance3y: null
      }]
    });
    expect(result.products[0].performance1y).toBe("17.09");
    expect(result.products[0].performance3y).toBeNull();
    expect(result.products[0].performance5y).toBeNull();
    expect(result.products[0].performance10y).toBeNull();
  });
});

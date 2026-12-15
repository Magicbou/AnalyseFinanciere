import { describe, expect, it } from "vitest";
import { auditHistoricalCloseSeries, auditTrailingReturns, calculateTrailingReturns } from "./trailing-returns";

describe("calculateTrailingReturns", () => {
  it("calculates 1, 3, 5 and 10 year returns from one common close series", () => {
    const points = [
      { date: "2015-12-31", close: 50 },
      { date: "2020-12-31", close: 80 },
      { date: "2022-12-30", close: 100 },
      { date: "2024-12-31", close: 125 },
      { date: "2025-12-31", close: 150 }
    ];
    const result = calculateTrailingReturns(points);
    expect(result.oneYear?.returnPct).toBeCloseTo(20, 10);
    expect(result.threeYears?.returnPct).toBeCloseTo(50, 10);
    expect(result.fiveYears?.returnPct).toBeCloseTo(87.5, 10);
    expect(result.tenYears?.returnPct).toBeCloseTo(200, 10);
  });

  it("uses the last available close on or before the calendar anniversary", () => {
    const result = calculateTrailingReturns([
      { date: "2024-06-07", close: 100 },
      { date: "2025-06-10", close: 110 }
    ]);
    expect(result.oneYear?.startDate).toBe("2024-06-07");
    expect(result.oneYear?.returnPct).toBeCloseTo(10, 10);
  });

  it("chooses the nearest trading day when the anniversary falls on Sunday", () => {
    const result = calculateTrailingReturns([
      { date: "2016-12-09", close: 100 },
      { date: "2016-12-12", close: 110 },
      { date: "2026-12-11", close: 200 }
    ]);
    expect(result.tenYears?.startDate).toBe("2016-12-12");
    expect(result.tenYears?.returnPct).toBeCloseTo(81.8181818, 6);
    expect(auditTrailingReturns([
      { date: "2016-12-09", close: 100 },
      { date: "2016-12-12", close: 110 },
      { date: "2026-12-11", close: 200 }
    ], result).valid).toBe(true);
  });

  it("keeps the previous trading day when it is closer than the next one", () => {
    const result = calculateTrailingReturns([
      { date: "2021-12-10", close: 100 },
      { date: "2021-12-13", close: 110 },
      { date: "2026-12-11", close: 200 }
    ]);
    expect(result.fiveYears?.startDate).toBe("2021-12-10");
    expect(result.fiveYears?.returnPct).toBeCloseTo(100, 8);
  });

  it("rejects a baseline more than seven days before the anniversary", () => {
    const result = calculateTrailingReturns([
      { date: "2024-05-30", close: 100 },
      { date: "2025-06-10", close: 110 }
    ]);
    expect(result.oneYear).toBeNull();
  });

  it("does not invent returns when the series is too short", () => {
    const result = calculateTrailingReturns([
      { date: "2025-01-02", close: 100 },
      { date: "2025-12-31", close: 110 }
    ]);
    expect(result.oneYear).toBeNull();
    expect(result.threeYears).toBeNull();
    expect(result.fiveYears).toBeNull();
    expect(result.tenYears).toBeNull();
  });

  it("handles leap-day anniversaries without rolling into March", () => {
    const result = calculateTrailingReturns([
      { date: "2024-02-29", close: 100 },
      { date: "2025-03-01", close: 110 }
    ]);
    expect(result.oneYear?.startDate).toBe("2024-02-29");
    expect(result.oneYear?.returnPct).toBeCloseTo(10, 10);
  });

  it("rejects invalid closes and malformed input", () => {
    expect(calculateTrailingReturns([]).oneYear).toBeNull();
    expect(calculateTrailingReturns([{ date: "2024-01-01", close: 0 }]).oneYear).toBeNull();
    expect(calculateTrailingReturns([{ date: "not-a-date", close: 10 }]).oneYear).toBeNull();
    expect(calculateTrailingReturns([{ date: "2025-02-31", close: 10 }]).oneYear).toBeNull();
  });
});


describe("historical series integrity and horizon coherence", () => {
  const annualGrowthSeries = [
    { date: "2015-12-31", close: 100 },
    { date: "2016-12-30", close: 110 },
    { date: "2017-12-29", close: 121 },
    { date: "2018-12-31", close: 133.1 },
    { date: "2019-12-31", close: 146.41 },
    { date: "2020-12-31", close: 161.051 },
    { date: "2021-12-31", close: 177.1561 },
    { date: "2022-12-30", close: 194.87171 },
    { date: "2023-12-29", close: 214.358881 },
    { date: "2024-12-31", close: 235.7947691 },
    { date: "2025-12-31", close: 259.37424601 }
  ];

  it("reconciles 1, 3, 5 and 10 year cumulative returns from the same chart series", () => {
    const returns = calculateTrailingReturns(annualGrowthSeries);
    expect(returns.oneYear?.returnPct).toBeCloseTo(10, 8);
    expect(returns.threeYears?.returnPct).toBeCloseTo(33.1, 8);
    expect(returns.fiveYears?.returnPct).toBeCloseTo(61.051, 8);
    expect(returns.tenYears?.returnPct).toBeCloseTo(159.37424601, 8);
    expect(auditTrailingReturns(annualGrowthSeries, returns)).toMatchObject({ valid: true, checkedPeriods: 4, issues: [] });
  });

  it("rejects duplicated dates, invalid closes and out-of-order chart observations", () => {
    expect(auditHistoricalCloseSeries([
      { date: "2025-01-01", close: 10 },
      { date: "2025-01-01", close: 11 }
    ]).valid).toBe(false);
    expect(auditHistoricalCloseSeries([
      { date: "2025-01-02", close: 10 },
      { date: "2025-01-01", close: 11 }
    ]).issues).toContain("Historique non chronologique entre 2025-01-02 et 2025-01-01.");
    expect(auditHistoricalCloseSeries([
      { date: "2025-01-01", close: 10 },
      { date: "2025-01-02", close: Number.NaN }
    ]).valid).toBe(false);
  });

  it("rejects a return that does not reconcile to the exact chart endpoints", () => {
    const returns = calculateTrailingReturns(annualGrowthSeries);
    const corrupted = { ...returns, tenYears: { ...returns.tenYears!, returnPct: 266.23 } };
    expect(auditTrailingReturns(annualGrowthSeries, corrupted).valid).toBe(false);
  });

  it("rejects a return with a shifted end date or endpoint value", () => {
    const returns = calculateTrailingReturns(annualGrowthSeries);
    const corrupted = { ...returns, oneYear: { ...returns.oneYear!, endValue: 260 } };
    expect(auditTrailingReturns(annualGrowthSeries, corrupted).valid).toBe(false);
  });
  it("rejects a missing horizon when the series contains enough history", () => {
    const returns = calculateTrailingReturns(annualGrowthSeries);
    const corrupted = { ...returns, fiveYears: null };
    expect(auditTrailingReturns(annualGrowthSeries, corrupted).valid).toBe(false);
  });

});

import { describe, expect, it } from "vitest";
import { parseAmundiAdjustedNavHistory, reconcileAmundiAdjustedNavReturns } from "./amundi-adjusted-history";

describe("Amundi official adjusted NAV history", () => {
  it("uses countervalorisedAdjustedNAV and ignores raw official NAV", () => {
    const parsed = parseAmundiAdjustedNavHistory([
      { indicator: "officialNav", historicalData: [{ date: Date.UTC(2024,0,1), data: 100 }, { date: Date.UTC(2025,0,1), data: 110 }] },
      { indicator: "countervalorisedAdjustedNAV", historicalData: [{ date: Date.UTC(2024,0,1), data: 100 }, { date: Date.UTC(2025,0,1), data: 125 }] }
    ]);
    expect(parsed.valid).toBe(true);
    expect(parsed.points).toEqual([{ date: "2024-01-01", close: 100 }, { date: "2025-01-01", close: 125 }]);
  });

  it("rejects duplicate dates and invalid adjusted values", () => {
    expect(parseAmundiAdjustedNavHistory([{ indicator: "countervalorisedAdjustedNAV", historicalData: [
      { date: Date.UTC(2024,0,1), data: 100 }, { date: Date.UTC(2024,0,1), data: 101 }
    ] }]).valid).toBe(false);
    expect(parseAmundiAdjustedNavHistory([{ indicator: "countervalorisedAdjustedNAV", historicalData: [
      { date: Date.UTC(2024,0,1), data: 100 }, { date: Date.UTC(2025,0,1), data: Number.NaN }
    ] }]).valid).toBe(false);
  });

  it("reconciles all four chart horizons with Amundi official cumulative metrics", () => {
    const points = [
      { date: "2015-12-31", close: 100 }, { date: "2016-12-30", close: 110 },
      { date: "2017-12-29", close: 121 }, { date: "2018-12-31", close: 133.1 },
      { date: "2019-12-31", close: 146.41 }, { date: "2020-12-31", close: 161.051 },
      { date: "2021-12-31", close: 177.1561 }, { date: "2022-12-30", close: 194.87171 },
      { date: "2023-12-29", close: 214.358881 }, { date: "2024-12-31", close: 235.7947691 },
      { date: "2025-12-31", close: 259.37424601 }
    ];
    const metrics = [
      { indicator: "shareCumulativePerformance", period: "ONE_YEAR", value: 0.1 },
      { indicator: "shareCumulativePerformance", period: "THREE_YEARS", value: 0.331 },
      { indicator: "shareCumulativePerformance", period: "FIVE_YEARS", value: 0.61051 },
      { indicator: "shareCumulativePerformance", period: "TEN_YEARS", value: 1.5937424601 }
    ];
    const result = reconcileAmundiAdjustedNavReturns(points, metrics);
    expect(result.status).toBe("validated");
    expect(result.checkedPeriods).toBe(4);
    expect(result.issues).toEqual([]);
    expect(result.comparisons).toHaveLength(4);
  });

  it("keeps every reproducible horizon when issuer metrics are absent", () => {
    const points = [
      { date: "2015-12-31", close: 100 }, { date: "2016-12-30", close: 110 },
      { date: "2017-12-29", close: 121 }, { date: "2018-12-31", close: 133.1 },
      { date: "2019-12-31", close: 146.41 }, { date: "2020-12-31", close: 161.051 },
      { date: "2021-12-31", close: 177.1561 }, { date: "2022-12-30", close: 194.87171 },
      { date: "2023-12-29", close: 214.358881 }, { date: "2024-12-31", close: 235.7947691 },
      { date: "2025-12-31", close: 259.37424601 }
    ];
    const result = reconcileAmundiAdjustedNavReturns(points, []);
    expect(result.status).toBe("partial");
    expect(result.trailingReturns.oneYear?.returnPct).toBeCloseTo(10, 6);
    expect(result.trailingReturns.threeYears?.returnPct).toBeCloseTo(33.1, 6);
    expect(result.trailingReturns.fiveYears?.returnPct).toBeCloseTo(61.051, 6);
    expect(result.trailingReturns.tenYears?.returnPct).toBeCloseTo(159.37424601, 6);
    expect(result.issues).toHaveLength(4);
  });

  it("invalidates only a mismatched horizon and preserves other reconciled horizons", () => {
    const points = [
      { date: "2022-01-01", close: 100 },
      { date: "2023-01-01", close: 110 },
      { date: "2024-01-01", close: 120 },
      { date: "2025-01-01", close: 130 }
    ];
    const result = reconcileAmundiAdjustedNavReturns(points, [
      { indicator: "shareCumulativePerformance", period: "ONE_YEAR", value: 0.1 },
      { indicator: "shareCumulativePerformance", period: "THREE_YEARS", value: 0.3 }
    ]);
    expect(result.status).toBe("mismatch");
    expect(result.trailingReturns.oneYear).toBeNull();
    expect(result.trailingReturns.threeYears?.returnPct).toBeCloseTo(30, 8);
    expect(result.comparisons.map(item => item.period)).toEqual(["ONE_YEAR", "THREE_YEARS"]);
  });

  it("blocks certification when an adjusted-NAV return differs from Amundi's metric", () => {
    const points = [{ date: "2024-01-01", close: 100 }, { date: "2025-01-01", close: 125 }];
    const result = reconcileAmundiAdjustedNavReturns(points, [
      { indicator: "shareCumulativePerformance", period: "ONE_YEAR", value: 0.1 }
    ]);
    expect(result.status).toBe("mismatch");
    expect(result.trailingReturns.oneYear).toBeNull();
    expect(result.issues[0]).toContain("Écart");
  });
});

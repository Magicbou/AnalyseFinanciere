import { describe, expect, it } from "vitest";
import { extractAmundiCumulativePerformancePct, extractOfficialPerformancePct, normalizeOfficialPerformancePct } from "./official-performance";

describe("official ETF performance normalization", () => {
  it("accepts explicit percentage strings", () => {
    expect(normalizeOfficialPerformancePct("266,23 %", null)).toBeCloseTo(266.23, 8);
  });
  it("uses explicit percentage units for numeric values", () => {
    expect(normalizeOfficialPerformancePct(266.23, "PERCENT")).toBe(266.23);
    expect(normalizeOfficialPerformancePct(266.23, "%")).toBe(266.23);
  });
  it("converts explicit ratios to percentage points", () => {
    expect(normalizeOfficialPerformancePct(2.6623, "RATIO")).toBeCloseTo(266.23, 8);
  });
  it("rejects ambiguous numeric values and unknown units", () => {
    expect(normalizeOfficialPerformancePct(2.6623, null)).toBeNull();
    expect(normalizeOfficialPerformancePct("2.6623", "unknown")).toBeNull();
    expect(normalizeOfficialPerformancePct("not-a-number", "PERCENT")).toBeNull();
  });
});

describe("official ETF performance extraction", () => {
  it("extracts a cumulative return from a nested MAPI metric payload", () => {
    const metrics = [{
      indicator: "shareCumulativePerformance",
      period: "THREE_YEARS",
      value: { value: 0.4567, formattedValue: "45,67 %", unit: null }
    }];
    expect(extractOfficialPerformancePct(metrics, "THREE_YEARS")).toBeCloseTo(45.67, 8);
  });

  it("uses the explicit unit when no formatted percentage is supplied", () => {
    const metrics = [{
      indicator: "shareCumulativePerformance",
      period: "TEN_YEARS",
      value: { numericValue: 2.5, unit: "RATIO" }
    }];
    expect(extractOfficialPerformancePct(metrics, "TEN_YEARS")).toBe(250);
  });

  it("does not confuse periods or accept ambiguous numeric values", () => {
    const metrics = [
      { indicator: "shareCumulativePerformance", period: "ONE_YEAR", value: 12.5 },
      { indicator: "shareCumulativePerformance", period: "FIVE_YEARS", value: "25,4 %" }
    ];
    expect(extractOfficialPerformancePct(metrics, "ONE_YEAR")).toBeNull();
    expect(extractOfficialPerformancePct(metrics, "THREE_YEARS")).toBeNull();
    expect(extractOfficialPerformancePct(metrics, "FIVE_YEARS")).toBeCloseTo(25.4, 8);
  });

  it("finds metrics inside a nested response envelope", () => {
    const payload = { data: { metrics: [{
      metricName: "cumulative performance",
      performancePeriod: "1Y",
      result: { formattedValue: "12.34 %" }
    }] } };
    expect(extractOfficialPerformancePct(payload, "ONE_YEAR")).toBeCloseTo(12.34, 8);
  });
});


describe("Amundi MAPI unitless cumulative-performance ratios", () => {
  const snapshot = [
    { period: "ONE_YEAR", value: 0.1709413741348147, officialFinderPct: 17.09 },
    { period: "THREE_YEARS", value: 0.6649983334178315, officialFinderPct: 66.50 },
    { period: "FIVE_YEARS", value: 0.7994236205455301, officialFinderPct: 79.94 },
    { period: "TEN_YEARS", value: 2.8604171566174275, officialFinderPct: 286.04 }
  ] as const;
  it("converts Amundi's decimal ratios to percentages and reconciles with the official finder snapshot", () => {
    for (const item of snapshot) {
      const actual = extractAmundiCumulativePerformancePct([{
        indicator: "shareCumulativePerformance", period: item.period, value: item.value, unit: null
      }], item.period);
      expect(actual).toBeCloseTo(item.value * 100, 8);
      expect(actual).toBeCloseTo(item.officialFinderPct, 2);
    }
  });
  it("keeps the generic extractor strict for unitless values", () => {
    expect(extractOfficialPerformancePct([{
      indicator: "shareCumulativePerformance", period: "ONE_YEAR", value: 0.1709
    }], "ONE_YEAR")).toBeNull();
  });
  it("does not override explicit unknown units or unrelated metrics", () => {
    expect(extractAmundiCumulativePerformancePct([{
      indicator: "shareCumulativePerformance", period: "ONE_YEAR", value: 0.1709, unit: "UNKNOWN"
    }], "ONE_YEAR")).toBeNull();
    expect(extractAmundiCumulativePerformancePct([{
      indicator: "performance", period: "ONE_YEAR", value: 0.1709
    }], "ONE_YEAR")).toBeNull();
  });
});

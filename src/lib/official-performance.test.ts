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

describe("Amundi MAPI unitless cumulative-performance snapshot", () => {
  // Captured from the official MAPI response in CI on 2026-12-03T05:23:14Z.
  // MAPI labels these as shareCumulativePerformance and returns decimal ratios
  // (for example 0.0467 = 4.67%), without a unit or formattedValue.
  const snapshot = [
    { isin: "FR0007052782", metrics: [
      ["ONE_YEAR", 0.046765663809501534], ["THREE_YEARS", 0.2243918213200906],
      ["FIVE_YEARS", 0.38206706734312346], ["YEAR_TO_DATE", 0.038113126649898854],
      ["TEN_YEARS", 1.3830248798425964]
    ] },
    { isin: "FR0013380607", metrics: [
      ["ONE_YEAR", 0.04676482216405797], ["THREE_YEARS", 0.22432751208005097],
      ["FIVE_YEARS", 0.3825381140131967], ["YEAR_TO_DATE", 0.038112112842425994],
      ["TEN_YEARS", null]
    ] },
    { isin: "LU0496786574", metrics: [
      ["ONE_YEAR", 0.17442687233351917], ["THREE_YEARS", 0.6624485042147408],
      ["FIVE_YEARS", 0.825108922891536], ["YEAR_TO_DATE", 0.1791964336552021],
      ["TEN_YEARS", 2.8383715334422615]
    ] },
    { isin: "LU2439735890", metrics: [
      ["ONE_YEAR", 0.09610440972908774], ["THREE_YEARS", 0.1944708247041269],
      ["FIVE_YEARS", null], ["YEAR_TO_DATE", 0.08497820028026881], ["TEN_YEARS", null]
    ] },
    { isin: "LU2611732046", metrics: [
      ["ONE_YEAR", 0.07888073753895353], ["THREE_YEARS", 0.5379445621940966],
      ["FIVE_YEARS", 0.6109690327437065], ["YEAR_TO_DATE", 0.03926007051889635],
      ["TEN_YEARS", 1.3141208997632128]
    ] },
    { isin: "LU3206583067", metrics: [
      ["ONE_YEAR", null], ["THREE_YEARS", null], ["FIVE_YEARS", null],
      ["YEAR_TO_DATE", 0.03926509394654909], ["TEN_YEARS", null]
    ] },
    { isin: "FR0010655704", metrics: [
      ["ONE_YEAR", -0.03539465332465341], ["THREE_YEARS", 0.13179458944422984],
      ["FIVE_YEARS", 0.23772728492740391], ["YEAR_TO_DATE", -0.03484080713838922],
      ["TEN_YEARS", 1.1012993667207565]
    ] },
    { isin: "FR001400ZGQ9", metrics: [
      ["ONE_YEAR", 0.04674858800183013], ["THREE_YEARS", null],
      ["FIVE_YEARS", null], ["YEAR_TO_DATE", 0.03811217924456756], ["TEN_YEARS", null]
    ] }
  ] as const;

  it("reproduces the old Amundi ratio conversion value by value on the same MAPI snapshot", () => {
    for (const product of snapshot) {
      for (const [period, rawValue] of product.metrics) {
        const metric = [{ indicator: "shareCumulativePerformance", period, value: rawValue, unit: null }];
        const actual = extractAmundiCumulativePerformancePct(metric, period);
        if (rawValue === null) {
          expect(actual, product.isin + " " + period).toBeNull();
        } else {
          expect(actual, product.isin + " " + period).toBeCloseTo(rawValue * 100, 8);
        }
      }
    }
  });

  it("does not relax generic performance metrics or unknown explicit units", () => {
    expect(extractAmundiCumulativePerformancePct([
      { indicator: "performance", period: "ONE_YEAR", value: 0.12 }
    ], "ONE_YEAR")).toBeNull();
    expect(extractAmundiCumulativePerformancePct([
      { indicator: "shareCumulativePerformance", period: "ONE_YEAR", value: 0.12, unit: "UNKNOWN" }
    ], "ONE_YEAR")).toBeNull();
  });
});

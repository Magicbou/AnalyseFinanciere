import { describe, expect, it } from "vitest";
import { extractAmundiCumulativePerformancePct } from "../../src/lib/official-performance";
import { auditTrailingReturns, calculateTrailingReturns } from "../../src/lib/trailing-returns";

/**
 * Historical, source-backed regression snapshot.
 * Source: Amundi public finder / MAPI shareCumulativePerformance.
 * ISIN: LU0496786574. Official NAV/performance observation date: 2026-12-03.
 * Retrieved by the production smoke test on 2026-12-05.
 * These are historical test values, not live quotes or investment recommendations.
 */
const reference = {
  isin: "LU0496786574",
  navDate: "2026-12-03",
  sourceUrl: "https://www.amundietf.fr/fr/particuliers/produits-etf/recherche",
  retrievedAt: "2026-12-05T12:44:08Z",
  metrics: [
    { period: "ONE_YEAR", value: 0.1709413741348147, expectedPct: 17.09413741348147 },
    { period: "THREE_YEARS", value: 0.6649983334178315, expectedPct: 66.49983334178316 },
    { period: "FIVE_YEARS", value: 0.7994236205455301, expectedPct: 79.942362054553 },
    { period: "TEN_YEARS", value: 2.8604171566174275, expectedPct: 286.0417156617427 }
  ]
} as const;

const closeAt = (returnPct: number) => 100 / (1 + returnPct / 100);
const chartSeries = [
  { date: "2016-12-03", close: closeAt(reference.metrics[3].expectedPct) },
  { date: "2021-12-03", close: closeAt(reference.metrics[2].expectedPct) },
  { date: "2023-12-03", close: closeAt(reference.metrics[1].expectedPct) },
  { date: "2025-12-03", close: closeAt(reference.metrics[0].expectedPct) },
  { date: reference.navDate, close: 100 }
];

describe("Amundi historical reference baseline — LU0496786574", () => {
  it("normalizes the four official cumulative-performance ratios without changing units", () => {
    for (const metric of reference.metrics) {
      const actual = extractAmundiCumulativePerformancePct([{
        indicator: "shareCumulativePerformance",
        period: metric.period,
        value: metric.value,
        unit: null
      }], metric.period);
      expect(actual).toBeCloseTo(metric.expectedPct, 10);
    }
  });

  it("reconciles all four 1/3/5/10-year returns against one chart close series", () => {
    const returns = calculateTrailingReturns(chartSeries);
    expect(returns.oneYear?.returnPct).toBeCloseTo(reference.metrics[0].expectedPct, 10);
    expect(returns.threeYears?.returnPct).toBeCloseTo(reference.metrics[1].expectedPct, 10);
    expect(returns.fiveYears?.returnPct).toBeCloseTo(reference.metrics[2].expectedPct, 10);
    expect(returns.tenYears?.returnPct).toBeCloseTo(reference.metrics[3].expectedPct, 10);
    expect(auditTrailingReturns(chartSeries, returns)).toMatchObject({
      valid: true,
      checkedPeriods: 4,
      issues: []
    });
  });

  it("rejects a graph/summary divergence even when three horizons still match", () => {
    const returns = calculateTrailingReturns(chartSeries);
    const corrupted = {
      ...returns,
      fiveYears: { ...returns.fiveYears!, returnPct: returns.fiveYears!.returnPct + 0.02 }
    };
    expect(auditTrailingReturns(chartSeries, corrupted).valid).toBe(false);
  });

  it("keeps the fixture provenance and observation date explicit", () => {
    expect(reference.isin).toBe("LU0496786574");
    expect(reference.navDate).toBe("2026-12-03");
    expect(reference.sourceUrl).toContain("amundietf.fr");
    expect(reference.retrievedAt).toMatch(/^2026-12-05T/);
  });
});

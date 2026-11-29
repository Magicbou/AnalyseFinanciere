import { describe, expect, it } from "vitest";
import { classifyThresholdSide, evaluateThresholdCrossing, resolvePortfolioRawQuote, isFreshRawPortfolioQuote } from "./portfolio-alerts";

const thresholds = { lower: 90, upper: 110 };

describe("portfolio threshold alerts", () => {
  it("classifies quotes inside and outside the configured range", () => {
    expect(classifyThresholdSide(100, thresholds)).toBe("inside");
    expect(classifyThresholdSide(89.99, thresholds)).toBe("below");
    expect(classifyThresholdSide(110.01, thresholds)).toBe("above");
  });

  it("alerts once when the lower threshold is crossed", () => {
    expect(evaluateThresholdCrossing(89, thresholds, "inside").crossed).toBe("lower");
    expect(evaluateThresholdCrossing(88, thresholds, "below").shouldNotify).toBe(false);
  });

  it("alerts once when the upper threshold is crossed", () => {
    expect(evaluateThresholdCrossing(111, thresholds, "inside").crossed).toBe("upper");
    expect(evaluateThresholdCrossing(112, thresholds, "above").shouldNotify).toBe(false);
  });

  it("rearms after the quote returns inside the range", () => {
    const returnedInside = evaluateThresholdCrossing(100, thresholds, "below");
    expect(returnedInside.currentSide).toBe("inside");
    expect(returnedInside.shouldNotify).toBe(false);
    expect(evaluateThresholdCrossing(89, thresholds, returnedInside.currentSide).crossed).toBe("lower");
  });

  it("detects the currently breached side after a direct jump across the range", () => {
    expect(evaluateThresholdCrossing(89, thresholds, "above").crossed).toBe("lower");
  });

  it("rejects invalid quote values and inverted thresholds", () => {
    expect(() => classifyThresholdSide(Number.NaN, thresholds)).toThrow();
    expect(() => evaluateThresholdCrossing(100, { lower: 110, upper: 90 }, "inside")).toThrow();
  });
});


describe("portfolio market quote validation", () => {
  it("uses only the raw close and the provider quote currency", () => {
    expect(resolvePortfolioRawQuote(101.25, "eur")).toEqual({ price: 101.25, currency: "EUR" });
  });

  it("rejects a missing raw close instead of substituting an adjusted close", () => {
    expect(resolvePortfolioRawQuote(null, "EUR")).toBeNull();
    expect(resolvePortfolioRawQuote(undefined, "EUR")).toBeNull();
  });

  it("rejects invalid prices and missing or malformed quote currencies", () => {
    expect(resolvePortfolioRawQuote(0, "EUR")).toBeNull();
    expect(resolvePortfolioRawQuote(Number.NaN, "EUR")).toBeNull();
    expect(resolvePortfolioRawQuote(100, null)).toBeNull();
    expect(resolvePortfolioRawQuote(100, "EURO")).toBeNull();
  });
});


describe("portfolio quote freshness", () => {
  const now = Date.parse("2026-11-29T12:00:00Z");

  it("accepts recent raw closes and rejects old, future, malformed or adjusted observations", () => {
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-11-28", now)).toBe(true);
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-11-20", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-12-01", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("adjusted_close", 100, "2026-11-28", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-02-31", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("raw_close", null, "2026-11-28", now)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  classifyThresholdSide,
  evaluateThresholdCrossing,
  isFreshRawPortfolioQuote,
  resolveGlobalPortfolioValue,
  resolvePortfolioRawQuote
} from "../../src/lib/portfolio-alerts";

describe("portfolio threshold alerts", () => {
  const thresholds = { lower: 90, upper: 110 };

  it("classifies strict breaches while keeping exact threshold values inside", () => {
    expect(classifyThresholdSide(89.99, thresholds)).toBe("below");
    expect(classifyThresholdSide(90, thresholds)).toBe("inside");
    expect(classifyThresholdSide(100, thresholds)).toBe("inside");
    expect(classifyThresholdSide(110, thresholds)).toBe("inside");
    expect(classifyThresholdSide(110.01, thresholds)).toBe("above");
  });

  it("notifies only on entry into a breach and rearms after returning inside", () => {
    expect(evaluateThresholdCrossing(89, thresholds, null)).toMatchObject({
      currentSide: "below", crossed: "lower", shouldNotify: true
    });
    expect(evaluateThresholdCrossing(88, thresholds, "below")).toMatchObject({
      currentSide: "below", crossed: null, shouldNotify: false
    });
    expect(evaluateThresholdCrossing(100, thresholds, "below")).toMatchObject({
      currentSide: "inside", crossed: null, shouldNotify: false
    });
    expect(evaluateThresholdCrossing(111, thresholds, "inside")).toMatchObject({
      currentSide: "above", crossed: "upper", shouldNotify: true
    });
  });

  it("rejects inverted thresholds and invalid quotes", () => {
    expect(() => evaluateThresholdCrossing(100, { lower: 110, upper: 90 }, null)).toThrow();
    expect(() => classifyThresholdSide(0, thresholds)).toThrow();
    expect(() => classifyThresholdSide(Number.NaN, thresholds)).toThrow();
  });
});

describe("portfolio quote quality", () => {
  const now = Date.parse("2026-12-05T12:00:00.000Z");

  it("accepts only positive raw closes and normalized ISO currencies", () => {
    expect(resolvePortfolioRawQuote(123.45, "eur")).toEqual({ price: 123.45, currency: "EUR" });
    expect(resolvePortfolioRawQuote(0, "EUR")).toBeNull();
    expect(resolvePortfolioRawQuote(123, "EURO")).toBeNull();
    expect(resolvePortfolioRawQuote("123", "EUR")).toBeNull();
  });

  it("accepts fresh raw closes and rejects adjusted, stale, future or malformed observations", () => {
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-12-04", now)).toBe(true);
    expect(isFreshRawPortfolioQuote("adjusted_close", 100, "2026-12-04", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-11-20", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-12-06", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-02-31", now)).toBe(false);
  });

  it("computes a global value only from fresh EUR raw quotes on one common date", () => {
    const positions = [
      { marketCurrency: "EUR", quoteBasis: "raw_close", lastQuote: 100, lastQuoteDate: "2026-12-04", quantity: 2 },
      { marketCurrency: "EUR", quoteBasis: "raw_close", lastQuote: 50, lastQuoteDate: "2026-12-04", quantity: 3 }
    ];
    expect(resolveGlobalPortfolioValue(positions, now)).toEqual({
      value: 350, currency: "EUR", quoteDate: "2026-12-04"
    });
    expect(resolveGlobalPortfolioValue([], now)).toBeNull();
    expect(resolveGlobalPortfolioValue([
      positions[0], { ...positions[1], lastQuoteDate: "2026-12-03" }
    ], now)).toBeNull();
    expect(resolveGlobalPortfolioValue([
      positions[0], { ...positions[1], marketCurrency: "USD" }
    ], now)).toBeNull();
    expect(resolveGlobalPortfolioValue([
      positions[0], { ...positions[1], quoteBasis: "adjusted_close" }
    ], now)).toBeNull();
  });
});

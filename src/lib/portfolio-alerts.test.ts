import { describe, expect, it } from "vitest";
import { classifyThresholdSide, evaluateThresholdCrossing, resolvePortfolioRawQuote, isFreshRawPortfolioQuote, resolveGlobalPortfolioValue, validatePortfolioPositionDraft, calculateSharesFromInvestment, validateDcaPlan } from "./portfolio-alerts";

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
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-11-30", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-12-01", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("adjusted_close", 100, "2026-11-28", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("raw_close", 100, "2026-02-31", now)).toBe(false);
    expect(isFreshRawPortfolioQuote("raw_close", null, "2026-11-28", now)).toBe(false);
  });
});


describe("global portfolio valuation", () => {
  const now = Date.parse("2026-11-29T12:00:00Z");
  const positions = [
    { marketCurrency: "EUR", quoteBasis: "raw_close", lastQuote: 100, lastQuoteDate: "2026-11-28", quantity: 2 },
    { marketCurrency: "EUR", quoteBasis: "raw_close", lastQuote: 50, lastQuoteDate: "2026-11-28", quantity: 3 }
  ];

  it("calculates a total only from fresh EUR closes on the same observation date", () => {
    expect(resolveGlobalPortfolioValue(positions, now)).toEqual({
      value: 350, currency: "EUR", quoteDate: "2026-11-28"
    });
  });

  it("rejects mixed observation dates instead of combining stale market snapshots", () => {
    expect(resolveGlobalPortfolioValue([
      positions[0],
      { ...positions[1], lastQuoteDate: "2026-11-27" }
    ], now)).toBeNull();
  });

  it("rejects missing, stale, adjusted, non-EUR or invalid-quantity positions", () => {
    expect(resolveGlobalPortfolioValue([{ ...positions[0], lastQuote: null }], now)).toBeNull();
    expect(resolveGlobalPortfolioValue([{ ...positions[0], lastQuoteDate: "2026-11-20" }], now)).toBeNull();
    expect(resolveGlobalPortfolioValue([{ ...positions[0], quoteBasis: "adjusted_close" }], now)).toBeNull();
    expect(resolveGlobalPortfolioValue([{ ...positions[0], marketCurrency: "USD" }], now)).toBeNull();
    expect(resolveGlobalPortfolioValue([{ ...positions[0], quantity: 0 }], now)).toBeNull();
  });
});


describe("portfolio position creation", () => {
  const product = { isin: "LU1681043599", ticker: "CW8 FP", name: "Amundi MSCI World", currency: "EUR" };

  it("accepts a valid position and French decimal commas", () => {
    expect(validatePortfolioPositionDraft(product, {
      isin: product.isin, quantity: "2,5", lower: "400,25", upper: "500"
    }, [])).toEqual({ ok: true, quantity: 2.5, lower: 400.25, upper: 500 });
  });

  it("rejects a missing product, ticker or mismatched selected ISIN", () => {
    expect(validatePortfolioPositionDraft(undefined, {
      isin: product.isin, quantity: "1", lower: "", upper: ""
    }, []).ok).toBe(false);
    expect(validatePortfolioPositionDraft({ ...product, ticker: "" }, {
      isin: product.isin, quantity: "1", lower: "", upper: ""
    }, []).ok).toBe(false);
    expect(validatePortfolioPositionDraft(product, {
      isin: "IE00B4L5Y983", quantity: "1", lower: "", upper: ""
    }, []).ok).toBe(false);
  });

  it("rejects invalid quantities, thresholds and inverted ranges", () => {
    for (const quantity of ["", "0", "-1", "abc", "1.2.3"]) {
      expect(validatePortfolioPositionDraft(product, {
        isin: product.isin, quantity, lower: "", upper: ""
      }, [] ).ok).toBe(false);
    }
    expect(validatePortfolioPositionDraft(product, {
      isin: product.isin, quantity: "1", lower: "-2", upper: ""
    }, [] ).ok).toBe(false);
    expect(validatePortfolioPositionDraft(product, {
      isin: product.isin, quantity: "1", lower: "120", upper: "100"
    }, [] ).ok).toBe(false);
  });

  it("prevents duplicate ISINs regardless of letter case", () => {
    const result = validatePortfolioPositionDraft(product, {
      isin: product.isin, quantity: "1", lower: "", upper: ""
    }, [product.isin.toLowerCase()]);
    expect(result).toEqual({ ok: false, error: "Cet ISIN est déjà présent dans le portefeuille." });
  });
});

describe("amount-based portfolio entry and DCA", () => {
  it("calculates fractional ETF shares from the actual execution amount and price", () => {
    expect(calculateSharesFromInvestment(1000, 125)).toBe(8);
    expect(calculateSharesFromInvestment(1000, 300)).toBeCloseTo(3.3333333333);
  });
  it("rejects non-positive or non-finite investment amounts and prices", () => {
    expect(calculateSharesFromInvestment(0, 100)).toBeNull();
    expect(calculateSharesFromInvestment(100, 0)).toBeNull();
    expect(calculateSharesFromInvestment(Number.NaN, 100)).toBeNull();
  });
  it("validates DCA amount and real calendar start date", () => {
    expect(validateDcaPlan(100, "2026-12-01")).toBe(true);
    expect(validateDcaPlan(0, "2026-12-01")).toBe(false);
    expect(validateDcaPlan(100, "2026-02-31")).toBe(false);
    expect(validateDcaPlan(100, "01/12/2026")).toBe(false);
  });
});


describe("executed portfolio purchases", () => {
  it("validates real purchase inputs and rejects impossible values", async () => {
    const { validateExecutedPurchase } = await import("./portfolio-alerts");
    expect(validateExecutedPurchase({date:"2026-11-30",amount:100,executionPrice:25,fees:1.5})).toBe(true);
    expect(validateExecutedPurchase({date:"2026-02-31",amount:100,executionPrice:25,fees:0})).toBe(false);
    expect(validateExecutedPurchase({date:"2026-11-30",amount:100,executionPrice:0,fees:0})).toBe(false);
    expect(validateExecutedPurchase({date:"2026-11-30",amount:100,executionPrice:25,fees:-1})).toBe(false);
  });

  it("sums fractional shares and invested cash including fees", async () => {
    const { summarizeExecutedPurchases } = await import("./portfolio-alerts");
    expect(summarizeExecutedPurchases([
      {id:"a",date:"2026-11-01",amount:100,executionPrice:25,fees:1},
      {id:"b",date:"2026-11-30",amount:200,executionPrice:40,fees:2}
    ])).toEqual({shares:9,invested:303});
  });
});

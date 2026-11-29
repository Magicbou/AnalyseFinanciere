import { describe, expect, it } from "vitest";
import { classifyThresholdSide, evaluateThresholdCrossing } from "./portfolio-alerts";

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

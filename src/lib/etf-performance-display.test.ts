import { describe, expect, it } from "vitest";
import { resolveEtfPerformanceDisplay } from "./etf-performance-display";

describe("resolveEtfPerformanceDisplay", () => {
  it("prefers an official issuer percentage when both sources exist", () => {
    expect(resolveEtfPerformanceDisplay("12,45 %", 10.2)).toEqual({ value: 12.45, source: "issuer" });
  });

  it("uses a validated calculated return when the issuer value is missing", () => {
    expect(resolveEtfPerformanceDisplay(null, -4.25)).toEqual({ value: -4.25, source: "calculated" });
  });

  it("uses the calculated value when the issuer value is malformed", () => {
    expect(resolveEtfPerformanceDisplay("n/a", 7.1)).toEqual({ value: 7.1, source: "calculated" });
  });

  it("does not invent a return when neither source is usable", () => {
    expect(resolveEtfPerformanceDisplay(undefined, null)).toEqual({ value: null, source: "unavailable" });
  });

  it("preserves valid negative official returns", () => {
    expect(resolveEtfPerformanceDisplay("-3,80%", 2)).toEqual({ value: -3.8, source: "issuer" });
  });

  it("rejects non-finite official and calculated values", () => {
    expect(resolveEtfPerformanceDisplay("Infinity", Number.NaN)).toEqual({ value: null, source: "unavailable" });
  });
});

import { describe, expect, it } from "vitest";
import { normalizeOfficialPerformancePct } from "./official-performance";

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

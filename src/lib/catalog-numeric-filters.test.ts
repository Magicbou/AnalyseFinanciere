import { describe, expect, it } from "vitest";
import { matchesPublishedPercentRange, parsePublishedPercent } from "./catalog-numeric-filters";

describe("catalog numeric filters", () => {
  it("parses explicit published percentages in French or English decimal notation", () => {
    expect(parsePublishedPercent("0,25 %")).toBe(0.25);
    expect(parsePublishedPercent("12.75%")).toBe(12.75);
    expect(parsePublishedPercent("-3,4")).toBe(-3.4);
  });

  it("keeps missing and malformed values unavailable", () => {
    for (const value of [null, undefined, "", "—", "NC", "12,3,4", "1 234,56"]) {
      expect(parsePublishedPercent(value)).toBeNull();
    }
  });

  it("combines inclusive lower and upper bounds", () => {
    expect(matchesPublishedPercentRange("0,25 %", { min: "0.25", max: "0.25" })).toBe(true);
    expect(matchesPublishedPercentRange("0,24 %", { min: "0.25", max: "" })).toBe(false);
    expect(matchesPublishedPercentRange("0,26 %", { min: "", max: "0.25" })).toBe(false);
  });

  it("does not allow unavailable values to pass an active bound", () => {
    expect(matchesPublishedPercentRange(null, { min: "0", max: "" })).toBe(false);
    expect(matchesPublishedPercentRange("—", { min: "", max: "10" })).toBe(false);
    expect(matchesPublishedPercentRange(null, { min: "", max: "" })).toBe(true);
  });

  it("rejects invalid bounds rather than silently disabling them", () => {
    expect(matchesPublishedPercentRange("1", { min: "abc", max: "" })).toBe(false);
  });
});

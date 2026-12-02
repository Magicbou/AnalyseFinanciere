import { describe, expect, it } from "vitest";
import { calculateReturnPct, compoundAnnualReturns } from "./performance-consistency";

describe("performance consistency calculations", () => {
  it("calculates return from exact start and end observations", () => {
    expect(calculateReturnPct(20.659, 21.429)).toBeCloseTo(3.727, 2);
    expect(calculateReturnPct(0, 10)).toBeNull();
    expect(calculateReturnPct(10, Number.NaN)).toBeNull();
  });
  it("compounds annual returns instead of adding percentages", () => {
    expect(compoundAnnualReturns([10, -10])).toBeCloseTo(-1, 10);
    expect(compoundAnnualReturns([3.73, -2.02, 31.1])).toBeCloseTo(33.24, 1);
    expect(compoundAnnualReturns([5, -100])).toBeNull();
  });
});

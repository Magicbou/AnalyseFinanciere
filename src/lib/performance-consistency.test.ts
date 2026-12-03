import { describe, expect, it } from "vitest";
import { calculateReturnPct, calculateSinceLaunchReturn, compoundAnnualReturns } from "./performance-consistency";

describe("performance consistency calculations", () => {
  it("calculates return from exact start and end observations", () => {
    expect(calculateReturnPct(20.659, 21.429)).toBeCloseTo(3.727, 2);
    expect(calculateReturnPct(0, 10)).toBeNull();
    expect(calculateReturnPct(10, Number.NaN)).toBeNull();
  });
  it("calculates since-launch return from the first and last valid observations", () => {
    expect(calculateSinceLaunchReturn([
      { date:"2026-04-24", close:10 },
      { date:"2026-06-01", close:11 },
      { date:"2026-12-02", close:12.5 }
    ])).toMatchObject({ returnPct:25, startDate:"2026-04-24", endDate:"2026-12-02", observations:3 });
    expect(calculateSinceLaunchReturn([{ date:"2026-04-24", close:10 }])).toBeNull();
    expect(calculateSinceLaunchReturn([{ date:"2026-04-24", close:10 }, { date:"2026-04-24", close:12 }])).toBeNull();
    expect(calculateSinceLaunchReturn([{ date:"invalid", close:10 }, { date:"2026-05-01", close:12 }])).toBeNull();
    expect(calculateSinceLaunchReturn([{ date:"2026-01-01", close:0 }, { date:"2026-04-24", close:10 }, { date:"2026-03-01", close:8 }, { date:"2026-12-02", close:12.5 }])).toMatchObject({ startDate:"2026-03-01", endDate:"2026-12-02", returnPct:56.25 });
    expect(calculateSinceLaunchReturn([{ date:"2026-04-24", close:0 }, { date:"2026-05-01", close:12 }])).toBeNull();
  });
  it("compounds annual returns instead of adding percentages", () => {
    expect(compoundAnnualReturns([10, -10])).toBeCloseTo(-1, 10);
    expect(compoundAnnualReturns([3.73, -2.02, 31.1])).toBeCloseTo(33.24, 1);
    expect(compoundAnnualReturns([5, -100])).toBeNull();
  });
});

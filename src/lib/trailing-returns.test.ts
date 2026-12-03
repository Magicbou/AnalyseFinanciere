import { describe, expect, it } from "vitest";
import { calculateTrailingReturns } from "./trailing-returns";

describe("calculateTrailingReturns", () => {
  it("calculates 1, 3, 5 and 10 year returns from one common close series", () => {
    const points = [
      { date: "2015-12-31", close: 50 },
      { date: "2020-12-31", close: 80 },
      { date: "2022-12-30", close: 100 },
      { date: "2024-12-31", close: 125 },
      { date: "2025-12-31", close: 150 }
    ];
    const result = calculateTrailingReturns(points);
    expect(result.oneYear?.returnPct).toBeCloseTo(20, 10);
    expect(result.threeYears?.returnPct).toBeCloseTo(50, 10);
    expect(result.fiveYears?.returnPct).toBeCloseTo(87.5, 10);
    expect(result.tenYears?.returnPct).toBeCloseTo(200, 10);
  });

  it("uses the last available close on or before the calendar anniversary", () => {
    const result = calculateTrailingReturns([
      { date: "2024-06-07", close: 100 },
      { date: "2024-06-10", close: 102 },
      { date: "2025-06-10", close: 110 }
    ]);
    expect(result.oneYear?.startDate).toBe("2024-06-10");
    expect(result.oneYear?.returnPct).toBeCloseTo(7.8431372549, 8);
  });

  it("rejects a baseline more than seven days before the anniversary", () => {
    const result = calculateTrailingReturns([
      { date: "2024-05-30", close: 100 },
      { date: "2025-06-10", close: 110 }
    ]);
    expect(result.oneYear).toBeNull();
  });

  it("does not invent returns when the series is too short", () => {
    const result = calculateTrailingReturns([
      { date: "2025-01-02", close: 100 },
      { date: "2025-12-31", close: 110 }
    ]);
    expect(result.oneYear).toBeNull();
    expect(result.threeYears).toBeNull();
    expect(result.fiveYears).toBeNull();
    expect(result.tenYears).toBeNull();
  });

  it("handles leap-day anniversaries without rolling into March", () => {
    const result = calculateTrailingReturns([
      { date: "2024-02-29", close: 100 },
      { date: "2025-03-01", close: 110 }
    ]);
    expect(result.oneYear?.startDate).toBe("2024-02-29");
    expect(result.oneYear?.returnPct).toBeCloseTo(10, 10);
  });

  it("rejects invalid closes and malformed input", () => {
    expect(calculateTrailingReturns([]).oneYear).toBeNull();
    expect(calculateTrailingReturns([{ date: "2024-01-01", close: 0 }]).oneYear).toBeNull();
    expect(calculateTrailingReturns([{ date: "not-a-date", close: 10 }]).oneYear).toBeNull();
    expect(calculateTrailingReturns([{ date: "2025-02-31", close: 10 }]).oneYear).toBeNull();
  });
});

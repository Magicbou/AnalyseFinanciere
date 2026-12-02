/** Simple price/total-return ratio for two observations from the same series. */
export function calculateReturnPct(startValue: number, endValue: number): number | null {
  if (!Number.isFinite(startValue) || !Number.isFinite(endValue) || startValue <= 0 || endValue <= 0) return null;
  return (endValue / startValue - 1) * 100;
}

/** Compounds annual percentage returns; it never adds percentages. */
export function compoundAnnualReturns(ratesPct: readonly number[]): number | null {
  let factor = 1;
  for (const rate of ratesPct) {
    if (!Number.isFinite(rate) || rate <= -100) return null;
    factor *= 1 + rate / 100;
  }
  return (factor - 1) * 100;
}

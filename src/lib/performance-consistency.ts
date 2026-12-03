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


export type SinceLaunchReturn = { returnPct:number; startDate:string; endDate:string; startValue:number; endValue:number; observations:number };

/** Calculates a since-inception return from the first and last valid observations of one consistent series. */
export function calculateSinceLaunchReturn(points: readonly { date:string; close:number }[]): SinceLaunchReturn | null {
  const valid = points.filter(point => /^\d{4}-\d{2}-\d{2}$/.test(point.date)
    && Number.isFinite(Date.parse(point.date + "T00:00:00Z")) && new Date(point.date + "T00:00:00Z").toISOString().slice(0, 10) === point.date
    && Number.isFinite(point.close) && point.close > 0).sort((a, b) => a.date.localeCompare(b.date));
  if (valid.length < 2) return null;
  const first = valid[0];
  const last = valid[valid.length - 1];
  if (last.date <= first.date) return null;
  const returnPct = calculateReturnPct(first.close, last.close);
  if (returnPct === null) return null;
  return { returnPct, startDate:first.date, endDate:last.date, startValue:first.close, endValue:last.close, observations:valid.length };
}

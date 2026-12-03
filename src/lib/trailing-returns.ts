import { calculateReturnPct } from "./performance-consistency";

export type HistoricalClosePoint = { date: string; close: number };

export type TrailingReturn = {
  years: 1 | 3 | 5 | 10;
  returnPct: number;
  startDate: string;
  endDate: string;
  startValue: number;
  endValue: number;
};

export type TrailingReturns = Record<"oneYear" | "threeYears" | "fiveYears" | "tenYears", TrailingReturn | null>;

const PERIODS = [
  { years: 1, key: "oneYear" },
  { years: 3, key: "threeYears" },
  { years: 5, key: "fiveYears" },
  { years: 10, key: "tenYears" }
] as const;

function subtractCalendarYears(isoDate: string, years: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [year, month, day] = isoDate.split("-").map(Number);
  const original = new Date(Date.UTC(year, month - 1, day));
  if (original.getUTCFullYear() !== year || original.getUTCMonth() !== month - 1 || original.getUTCDate() !== day) return null;
  const targetYear = year - years;
  const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, month - 1, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/**
 * Calculates trailing cumulative returns from the exact same close series used
 * by the chart. The baseline is the latest observation on or before the
 * calendar anniversary; observations more than seven days before it are
 * rejected rather than silently stretching the measurement period.
 */
export function calculateTrailingReturns(
  input: readonly HistoricalClosePoint[],
  maxBaselineAgeDays = 7
): TrailingReturns {
  const empty: TrailingReturns = { oneYear: null, threeYears: null, fiveYears: null, tenYears: null };
  if (!Array.isArray(input) || !input.length || !Number.isInteger(maxBaselineAgeDays) || maxBaselineAgeDays < 0) return empty;

  const points = input
    .filter(point => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(point.date)
        || !Number.isFinite(point.close) || point.close <= 0) return false;
      const [year, month, day] = point.date.split("-").map(Number);
      const parsed = new Date(Date.UTC(year, month - 1, day));
      return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
    })
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!points.length) return empty;

  const end = points[points.length - 1];
  const result: TrailingReturns = { ...empty };

  for (const period of PERIODS) {
    const targetDate = subtractCalendarYears(end.date, period.years);
    if (!targetDate) continue;
    const targetTime = Date.parse(targetDate + "T00:00:00Z");
    let start: HistoricalClosePoint | null = null;
    for (const point of points) {
      if (point.date > targetDate) break;
      start = point;
    }
    if (!start) continue;
    const ageDays = (targetTime - Date.parse(start.date + "T00:00:00Z")) / 86400000;
    if (ageDays < 0 || ageDays > maxBaselineAgeDays) continue;
    const returnPct = calculateReturnPct(start.close, end.close);
    if (returnPct === null) continue;
    result[period.key] = {
      years: period.years,
      returnPct,
      startDate: start.date,
      endDate: end.date,
      startValue: start.close,
      endValue: end.close
    };
  }
  return result;
}

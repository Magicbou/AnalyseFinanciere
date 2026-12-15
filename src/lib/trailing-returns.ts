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

function nearestCalendarAnniversaryObservation(
  points: readonly HistoricalClosePoint[],
  targetDate: string,
  maxAgeDays: number
): HistoricalClosePoint | null {
  const targetTime = Date.parse(targetDate + "T00:00:00Z");
  let previous: HistoricalClosePoint | null = null;
  let next: HistoricalClosePoint | null = null;
  for (const point of points) {
    if (point.date <= targetDate) previous = point;
    else {
      next = point;
      break;
    }
  }
  const previousAge = previous
    ? (targetTime - Date.parse(previous.date + "T00:00:00Z")) / 86400000
    : Number.POSITIVE_INFINITY;
  const nextAge = next
    ? (Date.parse(next.date + "T00:00:00Z") - targetTime) / 86400000
    : Number.POSITIVE_INFINITY;
  // Require a valid observation on or before the anniversary: a series that
  // begins after the target date must not manufacture a full-period return.
  if (!previous || previousAge > maxAgeDays) return null;
  // Choose the closest trading observation; on an exact tie, prefer the prior close.
  return next && nextAge <= maxAgeDays && nextAge < previousAge ? next : previous;
}

/**
 * Calculates trailing cumulative returns from the exact same close series used
 * by the chart. The baseline is the nearest available trading observation to
 * each calendar anniversary, within the configured maximum distance.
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
    const start = nearestCalendarAnniversaryObservation(points, targetDate, maxBaselineAgeDays);
    if (!start) continue;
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


export type HistoricalSeriesAudit = {
  valid: boolean;
  pointCount: number;
  firstDate: string | null;
  lastDate: string | null;
  issues: string[];
};

/**
 * Validates the exact ordered series that is passed to the chart.
 * Duplicate dates, invalid values and non-chronological points are blocking:
 * silently sorting or dropping them could hide a source/archive corruption.
 */
export function auditHistoricalCloseSeries(
  points: readonly HistoricalClosePoint[]
): HistoricalSeriesAudit {
  const issues: string[] = [];
  if (!Array.isArray(points) || points.length < 2) {
    return { valid: false, pointCount: Array.isArray(points) ? points.length : 0, firstDate: null, lastDate: null, issues: ["Historique insuffisant : au moins deux observations sont nécessaires."] };
  }
  let previousDate: string | null = null;
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    if (!point || !/^\d{4}-\d{2}-\d{2}$/.test(point.date)
      || !Number.isFinite(point.close) || point.close <= 0) {
      issues.push("Observation invalide à l’index " + index + ".");
      continue;
    }
    const [year, month, day] = point.date.split("-").map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
      issues.push("Date calendrier invalide à l’index " + index + ".");
      continue;
    }
    if (previousDate !== null && point.date <= previousDate) {
      issues.push(point.date === previousDate
        ? "Date dupliquée : " + point.date + "."
        : "Historique non chronologique entre " + previousDate + " et " + point.date + ".");
    }
    previousDate = point.date;
  }
  return {
    valid: issues.length === 0,
    pointCount: points.length,
    firstDate: points[0]?.date ?? null,
    lastDate: points[points.length - 1]?.date ?? null,
    issues: [...new Set(issues)]
  };
}

/**
 * Independently recomputes every published 1/3/5/10-year result and verifies
 * that its exact dates and values exist in the chart's source series.
 */
export function auditTrailingReturns(
  points: readonly HistoricalClosePoint[],
  returns: TrailingReturns,
  maxBaselineAgeDays = 7,
  tolerance = 1e-8
): { valid: boolean; checkedPeriods: number; issues: string[] } {
  const issues: string[] = [];
  const seriesAudit = auditHistoricalCloseSeries(points);
  if (!seriesAudit.valid) return { valid: false, checkedPeriods: 0, issues: seriesAudit.issues };
  if (!Number.isInteger(maxBaselineAgeDays) || maxBaselineAgeDays < 0 || !Number.isFinite(tolerance) || tolerance < 0) {
    return { valid: false, checkedPeriods: 0, issues: ["Paramètres de contrôle invalides."] };
  }
  const end = points[points.length - 1];
  let checkedPeriods = 0;
  for (const period of PERIODS) {
    const targetDate = subtractCalendarYears(end.date, period.years);
    const expectedStart = targetDate
      ? nearestCalendarAnniversaryObservation(points, targetDate, maxBaselineAgeDays)
      : null;
    const expectedReturn = expectedStart
      ? calculateReturnPct(expectedStart.close, end.close)
      : null;
    const candidate = returns?.[period.key];
    if (expectedReturn === null) {
      if (candidate !== null && candidate !== undefined) {
        checkedPeriods++;
        issues.push("Rendement " + period.years + " ans publié malgré une référence historique insuffisante.");
      }
      continue;
    }
    if (candidate === null || candidate === undefined) {
      issues.push("Rendement " + period.years + " ans absent alors que la série permet son calcul.");
      continue;
    }
    checkedPeriods++;
    if (candidate.years !== period.years
      || candidate.startDate !== expectedStart!.date
      || candidate.endDate !== end.date
      || candidate.startValue !== expectedStart!.close
      || candidate.endValue !== end.close
      || Math.abs(candidate.returnPct - expectedReturn) > tolerance) {
      issues.push("Rendement " + period.years + " ans incohérent avec la série du graphique.");
    }
  }
  return { valid: issues.length === 0, checkedPeriods, issues: [...new Set(issues)] };
}

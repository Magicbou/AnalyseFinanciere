import { calculateTrailingReturns } from "./trailing-returns";
import type { HistoricalClosePoint, TrailingReturns } from "./trailing-returns";
import { extractAmundiCumulativePerformancePct } from "./official-performance";

export type AmundiHistoricalRecord = {
  indicator?: string;
  historicalData?: Array<{ date?: number | string; data?: unknown }>;
};
export type ParsedAmundiAdjustedHistory = { points: HistoricalClosePoint[]; valid: boolean; issues: string[] };
export type AmundiPerformanceComparison = {
  period: "ONE_YEAR" | "THREE_YEARS" | "FIVE_YEARS" | "TEN_YEARS";
  calculatedPct: number;
  officialPct: number;
  deltaPp: number;
  startDate: string;
  endDate: string;
  startValue: number;
  endValue: number;
  nextObservationDate: string | null;
  nextObservationReturnPct: number | null;
};
export type AmundiAdjustedHistoryReconciliation = {
  status: "validated" | "partial" | "mismatch";
  checkedPeriods: number;
  trailingReturns: TrailingReturns;
  comparisons: AmundiPerformanceComparison[];
  issues: string[];
};
const PERIODS = [
  { key: "oneYear", period: "ONE_YEAR" },
  { key: "threeYears", period: "THREE_YEARS" },
  { key: "fiveYears", period: "FIVE_YEARS" },
  { key: "tenYears", period: "TEN_YEARS" }
] as const;

/** Amundi's countervalorisedAdjustedNAV is its adjusted-NAV performance series. */
export function parseAmundiAdjustedNavHistory(historics: unknown): ParsedAmundiAdjustedHistory {
  if (!Array.isArray(historics)) return { points: [], valid: false, issues: ["Historique Amundi absent ou mal formé."] };
  const record = historics.find(item =>
    item && typeof item === "object"
      && String((item as AmundiHistoricalRecord).indicator ?? "").trim().toLowerCase() === "countervalorisedadjustednav"
  ) as AmundiHistoricalRecord | undefined;
  if (!record || !Array.isArray(record.historicalData) || record.historicalData.length < 2) {
    return { points: [], valid: false, issues: ["La série officielle countervalorisedAdjustedNAV est absente ou insuffisante."] };
  }
  const points: HistoricalClosePoint[] = [];
  const issues: string[] = [];
  for (let index = 0; index < record.historicalData.length; index++) {
    const item = record.historicalData[index];
    const timestamp = typeof item.date === "number" ? item.date : Date.parse(String(item.date ?? ""));
    if (!Number.isFinite(timestamp) || typeof item.data !== "number" || !Number.isFinite(item.data) || item.data <= 0) {
      issues.push("Observation ajustée Amundi invalide à l’index " + index + ".");
      continue;
    }
    points.push({ date: new Date(timestamp).toISOString().slice(0, 10), close: item.data });
  }
  if (issues.length) return { points, valid: false, issues };
  for (let index = 1; index < points.length; index++) {
    if (points[index].date <= points[index - 1].date) {
      issues.push(points[index].date === points[index - 1].date
        ? "Date ajustée Amundi dupliquée : " + points[index].date + "."
        : "Historique ajusté Amundi non chronologique entre " + points[index - 1].date + " et " + points[index].date + ".");
    }
  }
  return { points, valid: issues.length === 0, issues };
}

/** Reconcile each chart return with the same issuer's cumulative-performance metric. */
export function reconcileAmundiAdjustedNavReturns(
  points: readonly HistoricalClosePoint[],
  metrics: unknown,
  tolerancePp = 0.01
): AmundiAdjustedHistoryReconciliation {
  const calculated = calculateTrailingReturns(points);
  const trailingReturns: TrailingReturns = { ...calculated };
  const comparisons: AmundiPerformanceComparison[] = [];
  const issues: string[] = [];
  let checkedPeriods = 0;
  let mismatch = false;
  if (!Number.isFinite(tolerancePp) || tolerancePp < 0) {
    return { status: "mismatch", checkedPeriods: 0, trailingReturns, comparisons, issues: ["Tolérance de réconciliation invalide."] };
  }
  for (const period of PERIODS) {
    const calculatedReturn = calculated[period.key];
    const officialPct = extractAmundiCumulativePerformancePct(metrics, period.period);
    if (!calculatedReturn && officialPct === null) continue;
    if (!calculatedReturn) {
      issues.push("Réconciliation Amundi impossible pour la période " + period.period + " : historique insuffisant pour le calcul.");
      continue;
    }
    if (officialPct === null) {
      // The audited adjusted-NAV series is itself a valid calculation source.
      // Missing issuer metadata must not erase a return reproducible from the chart.
      issues.push("Métrique officielle absente pour " + period.period + " : rendement calculé conservé, sans rapprochement émetteur.");
      continue;
    }
    const deltaPp = calculatedReturn.returnPct - officialPct;
    const nextObservation = points.find(point => point.date > calculatedReturn.startDate);
    const nextObservationReturnPct = nextObservation
      ? (calculatedReturn.endValue / nextObservation.close - 1) * 100
      : null;
    comparisons.push({ period: period.period, calculatedPct: calculatedReturn.returnPct, officialPct, deltaPp, startDate: calculatedReturn.startDate, endDate: calculatedReturn.endDate, startValue: calculatedReturn.startValue, endValue: calculatedReturn.endValue, nextObservationDate: nextObservation?.date ?? null, nextObservationReturnPct });
    if (Math.abs(deltaPp) > tolerancePp) {
      trailingReturns[period.key] = null;
      mismatch = true;
      issues.push("Écart de " + deltaPp.toFixed(6) + " point entre le graphique ajusté et la performance officielle " + period.period + ".");
    } else {
      checkedPeriods++;
    }
  }
  const status = mismatch ? "mismatch" : issues.length || checkedPeriods === 0 ? "partial" : "validated";
  return { status, checkedPeriods, trailingReturns, comparisons, issues };
}

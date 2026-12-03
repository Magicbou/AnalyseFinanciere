/**
 * Convert an issuer performance metric only when its unit is explicit.
 * Percent strings are self-describing; numeric values without a unit are
 * intentionally rejected rather than guessed as fractions or percentages.
 */
export function normalizeOfficialPerformancePct(value: unknown, unit: unknown): number | null {
  if (typeof value === "string") {
    const raw = value.trim().replace(/\s/g, "").replace(",", ".");
    if (!raw) return null;
    if (raw.endsWith("%")) {
      const parsed = Number(raw.slice(0, -1));
      return Number.isFinite(parsed) ? parsed : null;
    }
  }

  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim() !== "" ? Number(value.trim().replace(",", ".")) : Number.NaN;
  if (!Number.isFinite(parsed)) return null;

  const normalizedUnit = String(unit ?? "").trim().toUpperCase()
    .replace(/[\s_-]/g, "");
  if (["%", "PCT", "PERCENT", "PERCENTAGE"].includes(normalizedUnit)) return parsed;
  if (["RATIO", "DECIMAL", "FRACTION", "UNITINTERVAL"].includes(normalizedUnit)) return parsed * 100;
  return null;
}

const normalizeKey = (value: unknown): string => String(value ?? "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().replace(/[^A-Z0-9]/g, "");

const PERIOD_ALIASES: Record<string, string[]> = {
  YEAR_TO_DATE: ["YEARTODATE", "YTD"],
  ONE_YEAR: ["ONEYEAR", "1YEAR", "1Y"],
  THREE_YEARS: ["THREEYEARS", "THREEYEAR", "3YEARS", "3YEAR", "3Y"],
  FIVE_YEARS: ["FIVEYEARS", "FIVEYEAR", "5YEARS", "5YEAR", "5Y"],
  TEN_YEARS: ["TENYEARS", "TENYEAR", "10YEARS", "10YEAR", "10Y"]
};

/**
 * Extract one issuer-published period from MAPI-style metric payloads.
 * Supports nested value objects and prefers a self-describing formatted
 * percentage over an unlabelled numeric raw value.
 */
export function extractOfficialPerformancePct(
  metrics: unknown,
  period: string,
  options: { allowUnitlessAmundiShareRatio?: boolean } = {}
): number | null {
  const acceptedPeriods = new Set((PERIOD_ALIASES[period] ?? [period]).map(normalizeKey));
  const records: Record<string, unknown>[] = [];
  const seen = new Set<object>();
  const visit = (value: unknown, depth: number): void => {
    if (!value || typeof value !== "object" || depth > 6 || seen.has(value as object)) return;
    seen.add(value as object);
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    const record = value as Record<string, unknown>;
    records.push(record);
    for (const child of Object.values(record)) visit(child, depth + 1);
  };
  visit(metrics, 0);

  for (const record of records) {
    const indicator = record.indicator ?? record.metric ?? record.metricName ?? record.name ?? record.code;
    const metricPeriod = record.period ?? record.performancePeriod ?? record.horizon ?? record.duration;
    if (!["SHARECUMULATIVEPERFORMANCE", "CUMULATIVEPERFORMANCE", "PERFORMANCE"]
      .includes(normalizeKey(indicator)) || !acceptedPeriods.has(normalizeKey(metricPeriod))) continue;

    const raw = record.value ?? record.values ?? record.performance ?? record.result ?? record.amount;
    const valueRecord = raw && typeof raw === "object" && !Array.isArray(raw)
      ? raw as Record<string, unknown> : null;
    const formatted = record.formattedValue ?? record.displayValue
      ?? valueRecord?.formattedValue ?? valueRecord?.displayValue;
    if (typeof formatted === "string" && formatted.trim().endsWith("%")) {
      const parsedFormatted = normalizeOfficialPerformancePct(formatted, null);
      if (parsedFormatted !== null) return parsedFormatted;
    }
    const value = valueRecord
      ? valueRecord.value ?? valueRecord.amount ?? valueRecord.numericValue ?? valueRecord.rawValue ?? raw
      : raw;
    const unit = record.unit ?? record.units ?? record.measureUnit ?? record.unitOfMeasure
      ?? valueRecord?.unit ?? valueRecord?.units ?? valueRecord?.measureUnit;
    const normalized = normalizeOfficialPerformancePct(value, unit);
    if (normalized !== null) return normalized;
    if (options.allowUnitlessAmundiShareRatio
      && normalizeKey(indicator) === "SHARECUMULATIVEPERFORMANCE"
      && (unit === null || unit === undefined || String(unit).trim() === "")
      && typeof value === "number" && Number.isFinite(value)) {
      return value * 100;
    }
  }
  return null;
}

/**
 * Amundi's public MAPI uses decimal ratios for the specifically named
 * shareCumulativePerformance metric, but omits the unit metadata. Convert
 * that source-specific field as a ratio; keep the generic extractor strict.
 */
export function extractAmundiCumulativePerformancePct(metrics: unknown, period: string): number | null {
  return extractOfficialPerformancePct(metrics, period, { allowUnitlessAmundiShareRatio: true });
}

export type NumericRange = { min: string; max: string };

/** Parse a published percentage without guessing its unit or treating missing data as zero. */
export function parsePublishedPercent(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const raw = String(value).trim().replace(/\u00a0/g, " ").replace(/\s/g, "").replace(/%/g, "");
  if (!raw || !/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(raw)) return null;
  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

/** Inclusive range. An active bound excludes missing or malformed published values. */
export function matchesPublishedPercentRange(
  value: string | number | null | undefined,
  range: NumericRange
): boolean {
  const hasMin = range.min.trim() !== "";
  const hasMax = range.max.trim() !== "";
  if (!hasMin && !hasMax) return true;
  const parsed = parsePublishedPercent(value);
  if (parsed === null) return false;
  const min = hasMin ? Number(range.min) : null;
  const max = hasMax ? Number(range.max) : null;
  if ((min !== null && !Number.isFinite(min)) || (max !== null && !Number.isFinite(max))) return false;
  if (min !== null && parsed < min) return false;
  if (max !== null && parsed > max) return false;
  return true;
}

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

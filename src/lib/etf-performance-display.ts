export type EtfPerformanceDisplay = {
  value: number | null;
  source: "issuer" | "calculated" | "unavailable";
};

/**
 * Prefer an issuer-published cumulative return. Use a validated InvestPilot
 * historical calculation only when the issuer has no parseable value.
 */
export function resolveEtfPerformanceDisplay(
  officialValue: string | null | undefined,
  calculatedValue: number | null | undefined
): EtfPerformanceDisplay {
  if (typeof officialValue === "string" && officialValue.trim() !== "") {
    const normalized = officialValue
      .replace(/[\s\u00a0\u202f]/g, "")
      .replace(/%$/, "")
      .replace(",", ".");
    const parsed = Number(normalized);
    if (Number.isFinite(parsed)) return { value: parsed, source: "issuer" };
  }

  if (typeof calculatedValue === "number" && Number.isFinite(calculatedValue)) {
    return { value: calculatedValue, source: "calculated" };
  }

  return { value: null, source: "unavailable" };
}

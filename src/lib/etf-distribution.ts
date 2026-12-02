export type DividendDistributionStatus = "yes" | "no" | "unverified";

/**
 * Classifies the share-class distribution policy only from an explicit issuer
 * characteristic. Product names and ticker suffixes are deliberately ignored.
 */
export function classifyDividendDistributionPolicy(value: unknown): DividendDistributionStatus {
  const text = typeof value === "string"
    ? value.trim()
    : value && typeof value === "object"
      ? String((value as Record<string, unknown>).value ?? (value as Record<string, unknown>).label ?? (value as Record<string, unknown>).code ?? "").trim()
      : "";
  if (!text) return "unverified";
  const normalized = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[\s_-]+/g, " ").trim();
  if (/^(DIST|DISTRIBUTION|DISTRIBUTING|DISTRIBUTIVE|DISTRIBUANT|DISTRIBUTION DES REVENUS|REVENUS DISTRIBUES)$/.test(normalized)) return "yes";
  if (/^(ACC|ACCUMULATION|ACCUMULATING|CAPITALISATION|CAPITALIZATION|CAPITALIZING|CAPITALISING|CAPITALISANT|REINVESTMENT|REINVESTING)$/.test(normalized)) return "no";
  return "unverified";
}

export function dividendDistributionLabel(status: DividendDistributionStatus): string {
  return status === "yes" ? "OUI" : status === "no" ? "NON" : "NON VÉRIFIÉ";
}

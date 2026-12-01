export type NumericInput = string | number | null | undefined;

function parseNumeric(value: NumericInput): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const normalized = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatAmount(value: NumericInput, locale = "fr-FR"): string {
  const numeric = parseNumeric(value);
  return numeric === null ? "Non disponible" : new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numeric);
}

export function formatPercent(value: NumericInput, locale = "fr-FR"): string {
  const numeric = parseNumeric(value);
  return numeric === null ? "Non disponible" : new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numeric) + " %";
}

export function formatQuantity(value: NumericInput, locale = "fr-FR", maximumFractionDigits = 6): string {
  const numeric = parseNumeric(value);
  return numeric === null ? "Non disponible" : new Intl.NumberFormat(locale, { maximumFractionDigits }).format(numeric);
}

export function formatExchangeRate(value: NumericInput, locale = "fr-FR", maximumFractionDigits = 6): string {
  const numeric = parseNumeric(value);
  return numeric === null ? "Non disponible" : new Intl.NumberFormat(locale, { minimumFractionDigits: 4, maximumFractionDigits }).format(numeric);
}

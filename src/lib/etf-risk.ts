import type { EtfRiskIndicator } from "./catalog";

/** Parse only an explicit SRRI/SRI class from 1 to 7; never infer or round a value. */
export function getCatalogSrriValue(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  if (!/^[1-7]$/.test(raw)) return null;
  return Number(raw);
}

/** Return only an issuer-published risk class with a traceable official KID/KIID source. */
export function getVerifiedEtfRiskIndicator(registry: Record<string, unknown>, isin: string): EtfRiskIndicator | null {
  const raw = registry[isin.trim().toUpperCase()];
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const value = item.value;
  const type = item.type;
  const sourceUrl = item.sourceUrl;
  const documentDate = item.documentDate;
  const checkedAt = item.checkedAt;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 7) return null;
  if (type !== "SRI" && type !== "SRRI") return null;
  if (typeof sourceUrl !== "string") return null;
  try { if (new URL(sourceUrl).protocol !== "https:") return null; } catch { return null; }
  const validDate = (date: unknown): date is string => {
    if (typeof date !== "string" || !new RegExp("^[0-9]{4}-[0-9]{2}-[0-9]{2}$").test(date)) return false;
    const timestamp = Date.parse(date + "T00:00:00Z");
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
  };
  if (!validDate(documentDate) || !validDate(checkedAt)) return null;
  const documentTimestamp = Date.parse(documentDate + "T00:00:00Z");
  const checkedTimestamp = Date.parse(checkedAt + "T00:00:00Z");
  if (checkedTimestamp > Date.now() || documentTimestamp > checkedTimestamp) return null;
  return { value, type, sourceUrl, documentDate, checkedAt };
}

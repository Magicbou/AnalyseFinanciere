import type { EtfRiskIndicator } from "./catalog";

/** Return only an issuer-published risk class with a traceable official KID/KIID source. */
export function getVerifiedEtfRiskIndicator(registry: Record<string, unknown>, isin: string): EtfRiskIndicator | null {
  const raw = registry[isin.trim().toUpperCase()];
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const value = item.value;
  const type = item.type;
  const sourceUrl = item.sourceUrl;
  const checkedAt = item.checkedAt;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 7) return null;
  if (type !== "SRI" && type !== "SRRI") return null;
  if (typeof sourceUrl !== "string") return null;
  try { if (new URL(sourceUrl).protocol !== "https:") return null; } catch { return null; }
  if (typeof checkedAt !== "string" || !new RegExp("^[0-9]{4}-[0-9]{2}-[0-9]{2}$").test(checkedAt)) return null;
  const parsedDate = Date.parse(checkedAt + "T00:00:00Z");
  if (!Number.isFinite(parsedDate) || new Date(parsedDate).toISOString().slice(0, 10) !== checkedAt || parsedDate > Date.now()) return null;
  return { value: Number(value), type, sourceUrl, checkedAt };
}

export type EligibilityFilter = "all" | "assurance-vie" | "pea" | "both";

export type EtfIdentity = { isin: string };

import { isValidIsin } from "./etf-product";

export function getDocumentedAvIsins(registry: unknown): Set<string> {
  if (!registry || typeof registry !== "object" || !("contracts" in registry)) return new Set();
  const contracts = (registry as { contracts?: unknown }).contracts;
  if (!contracts || typeof contracts !== "object") return new Set();

  const isins = new Set<string>();
  for (const supports of Object.values(contracts)) {
    if (!Array.isArray(supports)) continue;
    for (const support of supports) {
      if (!support || typeof support !== "object" || !("isin" in support)) continue;
      const isin = (support as { isin?: unknown }).isin;
      if (isValidIsin(isin)) isins.add(isin.trim().toUpperCase());
    }
  }
  return isins;
}

export function matchesEligibility(
  isin: string,
  filter: EligibilityFilter,
  documentedAvIsins: ReadonlySet<string>,
  verifiedPeaIsins: ReadonlySet<string>
): boolean {
  if (filter === "all") return true;
  const inAv = documentedAvIsins.has(isin);
  const inPea = verifiedPeaIsins.has(isin);
  if (filter === "assurance-vie") return inAv;
  if (filter === "pea") return inPea;
  return inAv && inPea;
}

export function filterByEligibility<T extends EtfIdentity>(
  products: readonly T[],
  filter: EligibilityFilter,
  documentedAvIsins: ReadonlySet<string>,
  verifiedPeaIsins: ReadonlySet<string>
): T[] {
  return products.filter(product =>
    matchesEligibility(product.isin, filter, documentedAvIsins, verifiedPeaIsins)
  );
}


/** Returns the exact contract(s) whose source explicitly lists each valid ISIN. */
export function getAvContractEvidence(registry: unknown): Map<string, string[]> {
  const result = new Map<string, string[]>();
  if (!registry || typeof registry !== "object" || !("contracts" in registry)) return result;
  const contracts = (registry as { contracts?: unknown }).contracts;
  if (!contracts || typeof contracts !== "object") return result;

  for (const [contract, supports] of Object.entries(contracts)) {
    if (!Array.isArray(supports)) continue;
    for (const support of supports) {
      if (!support || typeof support !== "object" || !("isin" in support)) continue;
      const isin = (support as { isin?: unknown }).isin;
      if (!isValidIsin(isin)) continue;
      const normalized = isin.trim().toUpperCase();
      const existing = result.get(normalized) ?? [];
      if (!existing.includes(contract)) result.set(normalized, [...existing, contract]);
    }
  }
  return result;
}


/** A conservative CTO-only classification: Amundi scope only, with complete AV and PEA source collections. */
export function isCtoOnlyEtf(
  isin: string,
  issuer: string,
  documentedAvIsins: ReadonlySet<string>,
  verifiedPeaIsins: ReadonlySet<string>,
  avEvidenceComplete: boolean,
  peaEvidenceComplete: boolean
): boolean {
  const normalizedIsin = isin.trim().toUpperCase();
  if (!normalizedIsin || issuer !== "Amundi" || !avEvidenceComplete || !peaEvidenceComplete) return false;
  return !documentedAvIsins.has(normalizedIsin) && !verifiedPeaIsins.has(normalizedIsin);
}

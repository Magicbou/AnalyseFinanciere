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
      if (typeof isin === "string" && VALID_ISIN.test(isin)) isins.add(isin);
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

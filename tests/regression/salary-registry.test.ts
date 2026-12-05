import { describe, expect, it } from "vitest";
import registry from "../../data/amundi-epargne-salariale-verified.json";

type SalaryProduct = {
  isin: string;
  name: string;
  legalForm: string;
  source: {
    provider: string;
    checkedAt: string;
    identityEvidence?: string;
    productPage?: string;
  };
  dataStatus: {
    identity: string;
    nav: string;
    performance: string;
    fees: string;
  };
};

const products = (registry as { products: SalaryProduct[] }).products;

describe("Amundi employee savings registry regression baseline", () => {
  it("keeps a meaningful, uniquely identified partial registry", () => {
    expect((registry as { coverage: string }).coverage).toBe("partial");
    expect(products.length).toBeGreaterThanOrEqual(60);
    const isins = products.map(product => product.isin.trim().toUpperCase());
    expect(new Set(isins).size).toBe(isins.length);
    expect(isins).toContain("QS0009206960");
  });

  it("preserves source evidence and explicit identity verification for every FCPE", () => {
    for (const product of products) {
      expect(product.isin).toMatch(/^[A-Z]{2}[A-Z0-9]{10}$/);
      expect(product.name.trim().length).toBeGreaterThan(0);
      expect(product.legalForm).toBe("FCPE");
      expect(product.source.provider).toBe("Amundi Épargne Salariale");
      expect(product.source.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(product.source.identityEvidence ?? product.source.productPage).toMatch(/^https:\/\//);
      expect(product.dataStatus.identity).toMatch(/^(verified_in_Amundi_source|verified_in_CIES_register|verified)$/);
    }
  });

  it("never silently presents missing NAV, performance or fee data as imported", () => {
    for (const product of products) {
      expect(product.dataStatus.nav).toMatch(/^(not_imported|verified)$/);
      expect(product.dataStatus.performance).toMatch(/^(not_imported|verified)$/);
      expect(product.dataStatus.fees).toMatch(/^(not_imported|verified)$/);
      if (product.dataStatus.nav === "not_imported") {
        expect((product as SalaryProduct & { nav?: unknown }).nav ?? null).toBeNull();
      }
      if (product.dataStatus.performance === "not_imported") {
        expect((product as SalaryProduct & { performance?: unknown }).performance ?? null).toBeNull();
      }
      if (product.dataStatus.fees === "not_imported") {
        expect((product as SalaryProduct & { fees?: unknown }).fees ?? null).toBeNull();
      }
    }
  });
});

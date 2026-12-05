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

// Frozen identity baseline: changing this set requires an explicit source-backed review.
const expectedIsins = [
  "FR00140019Y1",
  "FR0014001A58",
  "FR0014001A66",
  "FR0014001A74",
  "FR0014001A90",
  "FR0014001AA2",
  "FR0014001AJ3",
  "FR0014001AL9",
  "FR0014001AM7",
  "FR0014001AN5",
  "FR0014001B73",
  "FR0014001B81",
  "FR0014001BB8",
  "FR0014001BC6",
  "FR0014001CC4",
  "FR0014001CD2",
  "FR0014001CP6",
  "FR0014001CQ4",
  "FR0014001CZ5",
  "FR0014001D06",
  "FR0014001D55",
  "FR0014001D63",
  "FR0014001D71",
  "FR0014001DW0",
  "FR0014001DX8",
  "FR0014001DY6",
  "QS0000109767",
  "QS0009041896",
  "QS0009046184",
  "QS0009051192",
  "QS0009067370",
  "QS0009079318",
  "QS0009080118",
  "QS0009080167",
  "QS0009080175",
  "QS0009080720",
  "QS0009080738",
  "QS0009080746",
  "QS0009080753",
  "QS0009081488",
  "QS0009083336",
  "QS0009083344",
  "QS0009084177",
  "QS0009084201",
  "QS0009084227",
  "QS0009099829",
  "QS0009102326",
  "QS0009102334",
  "QS0009106004",
  "QS0009106012",
  "QS0009106020",
  "QS0009106038",
  "QS0009108166",
  "QS0009109305",
  "QS0009109313",
  "QS0009109321",
  "QS0009109339",
  "QS0009109602",
  "QS0009109610",
  "QS0009110675",
  "QS0009116219",
  "QS0009119239",
  "QS0009121664",
  "QS0009123918",
  "QS0009123926",
  "QS0009130087",
  "QS0009200773",
  "QS0009206960"
] as const;

describe("Amundi employee savings registry regression baseline", () => {
  it("keeps a meaningful, uniquely identified partial registry", () => {
    expect((registry as { coverage: string }).coverage).toBe("partial");
    expect(products).toHaveLength(68);
    expect(products.map(product => product.isin.trim().toUpperCase()).sort()).toEqual([...expectedIsins].sort());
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

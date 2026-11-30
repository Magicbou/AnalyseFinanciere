import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./worker";

const feeUrl = "https://www.data.gouv.fr/api/1/datasets/r/3a1608bf-25e2-421f-bbd5-e46ae42256ab";
const euroUrl = "https://www.data.gouv.fr/api/1/datasets/r/d6c8853b-b38e-4aa3-a119-4cb7935429a6";
const years = Array.from({ length: 11 }, (_, index) => 2015 + index);

function csv(headers: string[], rows: string[][]): string {
  return [headers, ...rows].map(row => row.map(value => value.includes(";") || value.includes('"') ? '"' + value.replaceAll('"', '""') + '"' : value).join(";")).join("\n");
}

afterEach(() => vi.unstubAllGlobals());

describe("Assurance-vie performance rankings", () => {
  it("keeps every AV contract regardless of ETF count and computes 1, 3, 5 and 8 year euro-fund returns", async () => {
    const feeHeaders = ["slug","contrat","type","gestion","assureur","courtier","frais_versement_pct","frais_gestion_uc_pct","frais_gestion_fonds_euros_pct","frais_arbitrage_pct","nombre_supports","nombre_etf","nombre_scpi","versement_initial_min_eur","url_source_principale","date_releve"];
    const feeCsv = csv(feeHeaders, [
      ["av-avec-etf","Contrat avec ETF","assurance-vie","libre","Assureur A","Courtier A","0","0.5","0.8","0","100","20","0","500","https://example.test/fees-a","28/11/2026"],
      ["av-sans-etf","Contrat sans ETF","assurance-vie","libre","Assureur B","Courtier B","0","0.6","0.8","0","12","0","0","100","https://example.test/fees-b","28/11/2026"],
      ["linxea-spirit-2","Linxea Spirit 2","assurance-vie","libre","Spirica","Linxea","0","0.5","2","0","1100","207","15","500","https://www.linxea.com/document/linxea-spirit-et-linxea-spirit-capitalisation-avenant-scpi/","10/08/2026"],
      ["per-exclu","PER exclu","PER","libre","Assureur C","Courtier C","0","0.5","0.8","0","50","5","0","500","https://example.test/per","28/11/2026"]
    ]);
    const euroHeaders = ["slug","contrat","type","fonds_euros",...years.map(year=>`taux_${year}_pct`),"url_source_principale","date_releve"];
    const ratesA = years.map(year => year >= 2018 ? (year === 2025 ? "3" : year === 2024 ? "2.5" : "2") : "");
    const euroCsv = csv(euroHeaders, [
      ["av-avec-etf","Contrat avec ETF","assurance-vie","Fonds A",...ratesA,"https://example.test/euro-a","28/11/2026"],
      ["linxea-spirit-2","Linxea Spirit 2","assurance-vie","Fonds Euro Nouvelle Génération",...["","","","","","","1.65","2.30","3.13","3.13","3.08"],"https://www.linxea.com/assurance-vie/linxea-spirit-2/supports-disponibles-sur-linxea-spirit-2/fonds-euro/","10/08/2026"],
      ["av-euro-only","Z contrat euro seul","assurance-vie","Fonds Z",...ratesA,"https://example.test/euro-z","28/11/2026"]
    ]);
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === feeUrl) return new Response(feeCsv, { status: 200 });
      if (url === euroUrl) return new Response(euroCsv, { status: 200 });
      throw new Error("Unexpected URL " + url);
    }));

    const response = await worker.fetch(new Request("https://investpilot.test/api/assurance-vie/contracts"), {
      ASSETS: { fetch: async request => new Response(request.url) }
    });
    const body = await response.json() as any;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.contractCount).toBe(4);
    expect(body.contracts.map((contract: any) => contract.slug)).toEqual(["av-avec-etf","av-sans-etf","linxea-spirit-2","av-euro-only"]);
    const spirit = body.contracts.find((contract: any) => contract.slug === "linxea-spirit-2");
    expect(spirit.name).toBe("Linxea Spirit 2");
    expect(spirit.insurer).toBe("Spirica");
    expect(spirit.distributor).toBe("Linxea");
    expect(spirit.etfCount).toBe(207);
    expect(spirit.supportCount).toBe(1100);
    expect(spirit.minimumInitialEur).toBe(500);
    expect(spirit.euroFund).toBe("Fonds Euro Nouvelle Génération");
    expect(spirit.euroRate2025Pct).toBe(3.08);
    expect(spirit.euroPerformance["1"].annualizedPct).toBeCloseTo(3.08, 8);
    expect(body.sourceCoverage.coverageNotice).toContain("inventaire exhaustif");
    const withEtf = body.contracts.find((contract: any) => contract.slug === "av-avec-etf");
    const withoutEtf = body.contracts.find((contract: any) => contract.slug === "av-sans-etf");
    expect(withEtf.etfCount).toBe(20);
    expect(withEtf.euroPerformance["1"].annualizedPct).toBeCloseTo(3, 8);
    expect(withEtf.euroPerformance["3"].observations).toBe(3);
    expect(withEtf.euroPerformance["3"].cumulativePct).toBeCloseTo((1.02 * 1.025 * 1.03 - 1) * 100, 8);
    expect(withEtf.euroPerformance["5"].annualizedPct).not.toBeNull();
    expect(withEtf.euroPerformance["8"].annualizedPct).not.toBeNull();
    expect(withEtf.annualRates).toHaveLength(11);
    expect(withEtf.annualRates.find((item: any) => item.year === 2015).ratePct).toBeNull();
    expect(withEtf.annualRates.find((item: any) => item.year === 2025).ratePct).toBe(3);
    expect(withoutEtf.etfCount).toBe(0);
    expect(withoutEtf.euroPerformance["1"].annualizedPct).toBeNull();
    expect(withoutEtf.euroPerformance["8"].annualizedPct).toBeNull();
    const euroOnly = body.contracts.find((contract: any) => contract.slug === "av-euro-only");
    expect(euroOnly.name).toBe("Z contrat euro seul");
    expect(euroOnly.entryFeePct).toBeNull();
    expect(euroOnly.euroPerformance["1"].annualizedPct).toBeCloseTo(3, 8);
  });
});

describe("Assurance-vie annual history persistence", () => {
  it("archives the source annual rates in D1 and serves them through the history endpoint", async () => {
    const feeHeaders = ["slug","contrat","type","gestion","assureur","courtier","frais_versement_pct","frais_gestion_uc_pct","frais_gestion_fonds_euros_pct","frais_arbitrage_pct","nombre_supports","nombre_etf","nombre_scpi","versement_initial_min_eur","url_source_principale","date_releve"];
    const feeCsv = csv(feeHeaders, [
      ["linxea-spirit-2","Linxea Spirit 2","assurance-vie","libre","Spirica","Linxea","0","0.5","2","0","1100","207","15","500","https://example.test/fees","28/11/2026"]
    ]);
    const ratesByYear: Record<number,string> = {
      2020:"1.65", 2021:"1.65", 2022:"2.30", 2023:"3.13", 2024:"3.13", 2025:"3.08"
    };
    const euroHeaders = ["slug","contrat","type","fonds_euros",...years.map(year=>`taux_${year}_pct`),"url_source_principale","date_releve"];
    const euroCsv = csv(euroHeaders, [
      ["linxea-spirit-2","Linxea Spirit 2","assurance-vie","Fonds Euro Nouvelle Génération",...years.map(year=>ratesByYear[year]??""),"https://example.test/euro","28/11/2026"],
      ["per-sample","PER à exclure","PER","Fonds PER",...years.map(year=>"2.5"),"https://example.test/per","28/11/2026"]
    ]);
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === feeUrl) return new Response(feeCsv, { status: 200 });
      if (url === euroUrl) return new Response(euroCsv, { status: 200 });
      throw new Error("Unexpected URL " + url);
    }));

    const archived: Record<string,unknown>[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              sql,
              values,
              all: async () => ({ results: archived.filter(row => row.slug === values[0]) })
            };
          }
        };
      },
      batch: async (statements: any[]) => {
        for (const statement of statements) {
          const [slug,fundName,year,ratePct,sourceUrl,sourceCheckedAt,collectedDate,collectedAt] = statement.values as unknown[];
          archived.push({
            slug, fundName, year:Number(year), ratePct:Number(ratePct),
            sourceUrl, sourceCheckedAt, collectedDate, collectedAt
          });
        }
        return [];
      }
    };
    const env = {
      ASSETS: { fetch: async (request: Request) => new Response(request.url) },
      HISTORY_DB: db as any
    };

    const contractsResponse = await worker.fetch(
      new Request("https://investpilot.test/api/assurance-vie/contracts"), env as any
    );
    const contractsBody = await contractsResponse.json() as any;
    expect(contractsResponse.status).toBe(200);
    expect(contractsBody.status).toBe("ok");
    expect(contractsBody.history.status).toBe("ok");
    expect(contractsBody.history.processedRows).toBe(6);

    const linxea = contractsBody.contracts.find((contract: any) => contract.slug === "linxea-spirit-2");
    expect(linxea.annualRates.find((item: any) => item.year === 2025).ratePct).toBe(3.08);
    expect(archived).toHaveLength(6);
    expect(archived.every(row => row.slug === "linxea-spirit-2")).toBe(true);

    const historyResponse = await worker.fetch(
      new Request("https://investpilot.test/api/assurance-vie/history?slug=linxea-spirit-2"), env as any
    );
    const historyBody = await historyResponse.json() as any;
    expect(historyResponse.status).toBe(200);
    expect(historyBody.status).toBe("ok");
    expect(historyBody.observations.map((item: any) => item.year)).toEqual([2020,2021,2022,2023,2024,2025]);
    expect(historyBody.observations.find((item: any) => item.year === 2025).ratePct).toBe(3.08);
  });
});

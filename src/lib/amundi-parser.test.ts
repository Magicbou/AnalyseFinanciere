import { describe, expect, it } from "vitest";
import { normalizeOfficialPerformancePct } from "./official-performance";
import { countUniqueAmundiProducts, discoverAmundiPaginationLinks, extractAmundiTotal, isCompleteAmundiFinderPayload, parseAmundiRows } from "./amundi-parser";
const source = "https://www.amundietf.fr/fr/professionnels/produits-etf/recherche";
const row = "<div>ETF_FINDER_SUMMARY</div><table><tbody><tr>" +
  "<td><a>SP5C FP</a></td><td>LYX0Q9</td><td>Amundi Core S&amp;P 500 Swap UCITS ETF Acc Code ISIN LU1135865084</td>" +
  "<td>USD</td><td>0,05 %</td><td>31 882,3 M USD</td><td>Article 6</td><td>87 contrats</td>" +
  "<td>Etats-Unis</td><td>5.2362 25/11/2026</td><td>6,17 %</td><td>8,52 %</td><td>63,59 %</td><td>63,51 %</td><td>278,87 %</td>" +
  "</tr></tbody></table>";
describe("Amundi public catalogue parser", () => {
  it("extracts a product row and keeps NAV date distinct", () => {
    const [product] = parseAmundiRows(row, source);
    expect(product).toMatchObject({ issuer: "Amundi", ticker: "SP5C FP", isin: "LU1135865084", currency: "USD", nav: "5.2362", navDate: "25/11/2026", ongoingCharges: "0,05 %" });
    expect(product.name).toContain("S&P 500");
    expect(product).toMatchObject({ performanceYtd: "6,17 %", performance1y: "8,52 %", performance3y: "63,59 %", performance5y: "63,51 %", performance10y: "278,87 %" });
  });
  it("recognizes the official result count format", () => expect(extractAmundiTotal("<span>654 produit(s)trouvé(s)</span>")).toBe(654));
  it("recognizes the plural result count used by alternate source rendering", () => expect(extractAmundiTotal("<span>654 produits trouvés</span>")).toBe(654));
  it("recognizes encoded accents and non-breaking spaces in the official counter", () => {
    expect(extractAmundiTotal("<span>1&nbsp;654 produits trouv&eacute;s</span>")).toBe(1654);
    expect(extractAmundiTotal("<span>654 produit(s)trouv&eacute;(s)</span>")).toBe(654);
  });
  it("does not mistake unrelated numbers for the official product counter", () => {
    expect(extractAmundiTotal("<span>654 résultats disponibles</span>")).toBeNull();
  });
  it("counts unique products by ISIN, not multiple exchange listings", () => {
    expect(countUniqueAmundiProducts([
      { isin: "LU1135865084" }, { isin: "lu1135865084" }, { isin: "IE000BI8OT95" }, { isin: "" }
    ])).toBe(2);
  });
  it("does not silently truncate official pagination beyond twenty pages", () => {
    const html = Array.from({ length: 25 }, (_, page) => `<a href="?page=${page + 1}">${page + 1}</a>`).join("");
    expect(discoverAmundiPaginationLinks(html, source)).toHaveLength(25);
  });
  it("only follows pagination links on the official catalogue path", () => {
    const html = '<a href="?page=1">1</a><a href="https://evil.example/?page=2">x</a><a href="/other?page=3">y</a>';
    expect(discoverAmundiPaginationLinks(html, source)).toEqual([source + "?page=1"]);
  });
});

it("parses the four official finder periods for LU0496786574 as numeric percentages", () => {
  const html = "<table><tbody><tr>" +
    "<td>SP5 FP</td><td>LYX0FS</td><td>Amundi Core S&P 500 Swap UCITS ETF EUR Dist Code ISIN LU0496786574</td>" +
    "<td>EUR</td><td>0,05 %</td><td>29 368,22 M EUR</td><td>Article 6</td><td>140 contrats</td>" +
    "<td>Etats-Unis</td><td>67.5582 19/11/2026</td><td>15,62 %</td><td>18,11 %</td>" +
    "<td>66,83 %</td><td>71,95 %</td><td>276,87 %</td>" +
    "</tr></tbody></table>";
  const [product] = parseAmundiRows(html, source);
  expect(product.isin).toBe("LU0496786574");
  expect([
    normalizeOfficialPerformancePct(product.performance1y, null),
    normalizeOfficialPerformancePct(product.performance3y, null),
    normalizeOfficialPerformancePct(product.performance5y, null),
    normalizeOfficialPerformancePct(product.performance10y, null)
  ]).toEqual([18.11, 66.83, 71.95, 276.87]);
});


describe("Amundi finder completeness guard", () => {
  it("accepts only a complete catalogue with a matching official total", () => {
    expect(isCompleteAmundiFinderPayload({
      status: "ok", completeness: "complete", sourceTotal: 654,
      productCount: 654, failedPageCount: 0, paginationTruncated: false
    })).toBe(true);
  });
  it("rejects partial, truncated, failed, or uncounted finder responses", () => {
    expect(isCompleteAmundiFinderPayload({
      status: "ok", completeness: "partial", sourceTotal: null,
      productCount: 6, failedPageCount: 0, paginationTruncated: false
    })).toBe(false);
    expect(isCompleteAmundiFinderPayload({
      status: "ok", completeness: "complete", sourceTotal: 654,
      productCount: 654, failedPageCount: 1, paginationTruncated: false
    })).toBe(false);
    expect(isCompleteAmundiFinderPayload({
      status: "ok", completeness: "complete", sourceTotal: 654,
      productCount: 654, failedPageCount: 0, paginationTruncated: true
    })).toBe(false);
    expect(isCompleteAmundiFinderPayload({
      status: "ok", completeness: "complete", sourceTotal: null,
      productCount: 654, failedPageCount: 0, paginationTruncated: false
    })).toBe(false);
  });
});

it("parses the current official finder performance values for LU0496786574", () => {
  const html = "<div>ETF_FINDER_SUMMARY</div><table><tbody><tr>" +
    "<td>LYPS GY</td><td>LYX0FS</td><td>Amundi Core S&P 500 Swap UCITS ETF EUR Dist ISIN code LU0496786574</td>" +
    "<td>EUR</td><td>0.05 %</td><td>EUR 30,249.35 M</td><td>Article 6</td><td>140 contrats</td>" +
    "<td>Etats-Unis</td><td>70.7708 03/12/2026</td><td>18.10 %</td><td>17.09 %</td>" +
    "<td>66.50 %</td><td>79.94 %</td><td>286.04 %</td>" +
    "</tr></tbody></table>";
  const [product] = parseAmundiRows(html, source);
  expect(product).toMatchObject({
    isin: "LU0496786574",
    navDate: "03/12/2026",
    performanceYtd: "18.10 %",
    performance1y: "17.09 %",
    performance3y: "66.50 %",
    performance5y: "79.94 %",
    performance10y: "286.04 %"
  });
});

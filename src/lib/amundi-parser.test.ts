import { describe, expect, it } from "vitest";
import { buildAmundiPageUrls, countUniqueAmundiProducts, discoverAmundiPaginationLinks, extractAmundiTotal, parseAmundiRows } from "./amundi-parser";
const source = "https://www.amundietf.fr/fr/particuliers/produits-etf/recherche";
const row = "<div>ETF_FINDER_SUMMARY</div><table><tbody><tr>" +
  "<td><a>SP5C FP</a></td><td>LYX0Q9</td><td>Amundi Core S&amp;P 500 Swap UCITS ETF Acc Code ISIN LU1135865084</td>" +
  "<td>USD</td><td>0,05 %</td><td>31 882,3 M USD</td><td>Article 6</td><td>87 contrats</td>" +
  "<td>Etats-Unis</td><td>5.2362 25/11/2026</td><td>6,17 %</td><td>8,52 %</td>" +
  "<td>63,59 %</td><td>63,51 %</td><td>278,87 %</td><td>PDF</td><td>PDF</td><td>PDF</td>" +
  "</tr></tbody></table>";
describe("Amundi public catalogue parser", () => {
  it("extracts every published performance horizon without shifting columns", () => {
    const [product] = parseAmundiRows(row, source);
    expect(product).toMatchObject({
      ticker: "SP5C FP", isin: "LU1135865084", currency: "USD",
      nav: "5.2362", navDate: "25/11/2026", ongoingCharges: "0,05 %",
      performanceYtd: "6,17 %", performance1y: "8,52 %",
      performance3y: "63,59 %", performance5y: "63,51 %", performance10y: "278,87 %"
    });
    expect(product.name).toContain("S&P 500");
  });
  it("keeps unavailable Amundi horizons null rather than converting dashes to zero", () => {
    const html = row.replace("<td>63,59 %</td><td>63,51 %</td><td>278,87 %</td>", "<td>-</td><td>—</td><td></td>");
    const [product] = parseAmundiRows(html, source);
    expect(product.performance3y).toBeNull();
    expect(product.performance5y).toBeNull();
    expect(product.performance10y).toBeNull();
  });
  it("recognizes the official result count format", () => expect(extractAmundiTotal("<span>654 produit(s)trouvé(s)</span>")).toBe(654));
  it.each([
    ["654 produit(s)trouvé(s)", 654],
    ["<span><strong>654</strong></span> <span>produit(s)</span><span>trouvé(s)</span>", 654],
    ["654&nbsp;produit(s)&nbsp;trouvé(s)", 654],
    ["<div>0 produit(s)trouvé(s)</div><span>654 produit(s)trouvé(s)</span>", 654],
    ["<div>0 produit(s)trouvé(s)</div>", null],
    ["<div class=\\"count\\">1 234</div><span>produits trouvés</span>", 1234]
  ])("extracts the visible official total from HTML: %s", (html, expected) => {
    expect(extractAmundiTotal(html)).toBe(expected);
  });
  it("counts unique products by ISIN, not multiple exchange listings", () => {
    expect(countUniqueAmundiProducts([
      { isin: "LU1135865084" }, { isin: "lu1135865084" }, { isin: "IE000BI8OT95" }, { isin: "" }
    ])).toBe(2);
  });
  it("builds every additional 50-row page from the official total", () => {
    const pages = buildAmundiPageUrls(source, 654);
    expect(pages).toHaveLength(13);
    expect(pages[0]).toBe(source + "?page=1");
    expect(pages[12]).toBe(source + "?page=13");
  });
  it("does not invent additional pages when the official total fits on one page", () => {
    expect(buildAmundiPageUrls(source, 50)).toEqual([]);
    expect(buildAmundiPageUrls(source, null)).toEqual([]);
  });
  it("only follows pagination links on the official catalogue path", () => {
    const html = '<a href="?page=1">1</a><a href="https://evil.example/?page=2">x</a><a href="/other?page=3">y</a>';
    expect(discoverAmundiPaginationLinks(html, source)).toEqual([source + "?page=1"]);
  });
});

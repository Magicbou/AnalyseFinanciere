import { describe, expect, it } from "vitest";
import { isOfficialBnpProductUrl, parseBnpBloombergTicker, parseBnpEasyPublicSelection } from "./bnp-easy-parser";

const source = "https://mabanque.bnpparibas/fr/epargner/fonds-investissement/investir-etf/";
const firstUrl = "https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/bnp-paribas-easy-cac-40-esg-ucits-etf-classique-d-fr0010150458/";
const secondUrl = "https://www.bnpparibas-am.com/fr-fr/fundsheet/actions/bnp-paribas-easy-euro-stoxx-50-ucits-etf-eur-c-c-fr0012739431/";
const html = `<section><h3>BNP Paribas Easy CAC40 ESG UCITS ETF</h3><a href="${firstUrl}">Découvrir</a></section>
<section><h3>BNP Paribas Easy Euro Stoxx 50 UCITS ETF EUR C</h3><a href="${secondUrl}">Découvrir</a></section>
<section><h3>Fonds sans ISIN</h3><a href="https://example.com/fund">Découvrir</a></section>`;

describe("BNP Paribas retail ETF selection parser", () => {
  it("extracts official product sheets and their own ISIN", () => {
    expect(parseBnpEasyPublicSelection(html, source).map(p => [p.name, p.isin])).toEqual([
      ["BNP Paribas Easy CAC40 ESG UCITS ETF", "FR0010150458"],
      ["BNP Paribas Easy Euro Stoxx 50 UCITS ETF EUR C", "FR0012739431"]
    ]);
  });
  it("skips unrelated links and selects the official fundsheet within the same card", () => {
    const page = `<h3>One ETF</h3><a href="/contact">Contact</a><a href="${firstUrl}">Fiche produit</a>`;
    expect(parseBnpEasyPublicSelection(page, source).map(p => p.isin)).toEqual(["FR0010150458"]);
  });
  it("does not associate a product heading with the next card's link", () => {
    const adversarial = `<h3>First product</h3><p>no link here</p><h3>Second product</h3><a href="${firstUrl}">Details</a>`;
    expect(parseBnpEasyPublicSelection(adversarial, source).map(p => p.name)).toEqual(["Second product"]);
  });
  it("rejects third-party, insecure, wrong-path and mismatched-ISIN URLs", () => {
    expect(isOfficialBnpProductUrl("https://evil.example/fr-fr/fundsheet/FR0010150458/", "FR0010150458")).toBe(false);
    expect(isOfficialBnpProductUrl(firstUrl.replace("https:", "http:"), "FR0010150458")).toBe(false);
    expect(isOfficialBnpProductUrl("https://www.bnpparibas-am.com/other/FR0010150458/", "FR0010150458")).toBe(false);
    expect(isOfficialBnpProductUrl(firstUrl, "FR0012739431")).toBe(false);
  });
});

describe("BNP official Bloomberg ticker parser", () => {
  it("extracts a Bloomberg code only from a single-ISIN product page", () => {
    const detail = `<div>Code ISIN</div><div>FR0010150458</div><div>Code Bloomberg</div><div>E40 FP</div>`;
    expect(parseBnpBloombergTicker(detail, "FR0010150458")).toBe("E40 FP");
  });
  it("fails closed when the detail page contains multiple ISINs or codes", () => {
    const detail = `Code ISIN FR0010150458 Code Bloomberg E40 FP Code ISIN FR0012739431 Code Bloomberg E50 FP`;
    expect(parseBnpBloombergTicker(detail, "FR0010150458")).toBeNull();
    expect(parseBnpBloombergTicker("Code ISIN FR0010150458 Code Bloomberg E40 FP Code Bloomberg E40 GY", "FR0010150458")).toBeNull();
  });
  it("rejects a page with a different ISIN and does not infer a ticker", () => {
    expect(parseBnpBloombergTicker("<div>Code Bloomberg E40 FP</div>", "FR0010150458")).toBeNull();
    expect(parseBnpBloombergTicker("Code ISIN FR0010150458 Code Telekurs 2049831", "FR0010150458")).toBeNull();
  });
});

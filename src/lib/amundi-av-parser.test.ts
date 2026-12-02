import { describe, expect, it } from "vitest";
import { parseAmundiAvEvidence } from "./amundi-av-parser";

const source = "https://www.amundietf.fr/fr/particuliers/produits-etf/recherche";
const html = `<div>ETF_FINDER_SUMMARY</div><table>
<tr><th>MNEMO</th><th>WKN</th><th>Nom</th><th>Devise</th><th>Frais</th><th>AUM</th><th>SFDR</th><th>Accès en assurance vie</th></tr>
<tr><td>SP5C FP</td><td>LYX0Q9</td><td>Amundi Core S&amp;P 500 Swap UCITS ETF Acc Code ISIN LU1135865084</td><td>USD</td><td>0,05 %</td><td>31 882 M USD</td><td>Article 6</td><td>87 contrats</td></tr>
<tr><td>ABC FP</td><td>ABC123</td><td>Produit sans accès AV Code ISIN LU0000000000</td><td>EUR</td><td>0,10 %</td><td>—</td><td>Article 6</td><td>0 contrat</td></tr>
<tr><td>XYZ FP</td><td>XYZ123</td><td>Produit avec valeur inconnue Code ISIN LU1234567890</td><td>EUR</td><td>0,10 %</td><td>—</td><td>Article 6</td><td>NaN contrats</td></tr>
</table>`;

describe("Amundi public AV evidence parser", () => {
  it("extracts only valid ISINs with a positive published contract count", () => {
    expect(parseAmundiAvEvidence(html, source)).toEqual([{
      isin: "LU1135865084", contractCount: 87, sourceUrl: source
    }]);
  });

  it("does not turn zero, unknown, or malformed contract counts into eligibility", () => {
    expect(parseAmundiAvEvidence(html.replace("87 contrats", "NaN contrats"), source)).toEqual([]);
  });
});

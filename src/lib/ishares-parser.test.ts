import { describe, expect, it } from "vitest";
import { parseIsharesPublicProducts } from "./ishares-parser";

const source = "https://www.blackrock.com/pl/inwestorzy-indywidualni/pl/produkty/lista-produktow";
const html = `<table>
<tr><th>Ticker</th><th>Fund name</th><th>Share class</th><th>Ccy</th><th>Domicile</th><th>ISIN</th><th>AUM</th><th>AUM Date</th><th>Distribution Type</th></tr>
<tr><td>CSPX</td><td>iShares Core S&amp;P 500 UCITS ETF Factsheet</td><td></td><td>U.S. Dollar</td><td>Irlandia</td><td>IE00B5BMR087</td><td>157 792,21</td><td>13-lis-2026</td><td>Brak dystrybucji</td></tr>
<tr><td>SWDA</td><td>iShares Core MSCI World UCITS ETF Factsheet</td><td></td><td>U.S. Dollar</td><td>Irlandia</td><td>IE00B4L5Y983</td><td>150 045,12</td><td>13-lis-2026</td><td>Brak dystrybucji</td></tr>
<tr><td></td><td>BGF Japan Flexible Equity Fund Factsheet</td><td>A2</td><td>Euro</td><td>Luksemburg</td><td>LU0212924608</td><td>104 425,42</td><td>13-lis-2026</td><td>Brak dystrybucji</td></tr>
<tr><td>SGLN</td><td>iShares Physical Gold ETC Factsheet</td><td></td><td>USD</td><td>Irlande</td><td>IE00B4ND3602</td><td>—</td><td>13-lis-2026</td><td>—</td></tr>
</table>`;

describe("iShares public retail product parser", () => {
  it("extracts ETF share classes with valid ISINs and preserves published fields", () => {
    expect(parseIsharesPublicProducts(html, source)).toEqual([
      { issuer:"iShares", name:"iShares Core S&P 500 UCITS ETF", ticker:"CSPX", isin:"IE00B5BMR087", shareCurrency:"U.S. Dollar", domicile:"Irlandia", assetsUnderManagement:"157 792,21", aumDate:"13-lis-2026", distributionType:"Brak dystrybucji", sourceUrl:source },
      { issuer:"iShares", name:"iShares Core MSCI World UCITS ETF", ticker:"SWDA", isin:"IE00B4L5Y983", shareCurrency:"U.S. Dollar", domicile:"Irlandia", assetsUnderManagement:"150 045,12", aumDate:"13-lis-2026", distributionType:"Brak dystrybucji", sourceUrl:source }
    ]);
  });
});

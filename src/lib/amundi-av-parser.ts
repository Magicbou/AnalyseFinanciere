import { isValidIsin } from "./etf-product";

export type AmundiAvEvidence = {
  isin: string;
  contractCount: number;
  sourceUrl: string;
};

/** Reads only Amundi's public retail ETF finder column "Accès en assurance vie". */
export function parseAmundiAvEvidence(html: string, sourceUrl: string): AmundiAvEvidence[] {
  const marker = html.indexOf("ETF_FINDER_SUMMARY");
  const source = marker >= 0 ? html.slice(marker) : html;
  const rows = source.match(/<tr\\b[^>]*>[\\s\\S]*?<\\/tr>/gi) ?? [];
  const evidence = new Map<string, AmundiAvEvidence>();
  for (const row of rows) {
    const cells = [...row.matchAll(/<t[dh]\\b[^>]*>([\\s\\S]*?)<\\/t[dh]>/gi)]
      .map(match => match[1].replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/\\s+/g, " ").trim());
    if (cells.length < 8) continue;
    const isinMatch = (cells[2] ?? "").match(/\\bISIN(?:\\s+code)?\\s+([A-Z]{2}[A-Z0-9]{10})\\b/i);
    const countMatch = (cells[7] ?? "").match(/^(\\d+)\\s+contrats?$/i);
    if (!isinMatch || !countMatch || !isValidIsin(isinMatch[1])) continue;
    const isin = isinMatch[1].toUpperCase();
    const contractCount = Number(countMatch[1]);
    if (contractCount <= 0) continue;
    evidence.set(isin, { isin, contractCount, sourceUrl });
  }
  return [...evidence.values()];
}

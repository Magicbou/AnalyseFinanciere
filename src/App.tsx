import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ChangeEvent, PointerEvent } from "react";
import { Globe2, Activity, ArrowDownRight, ArrowUpRight, BadgeCheck, BookOpen, BriefcaseBusiness, ChartNoAxesCombined, ChevronDown, ChevronRight, CircleAlert, Database, FileSpreadsheet, FilterX, Layers3, RefreshCw, Search, ShieldCheck, SlidersHorizontal, Wallet } from "lucide-react";
import { matchesAmundiFilters, matchesAmundiSearch, isEuronextParisListing, type AmundiCatalogProduct, type AmundiCatalogResponse } from "./lib/catalog";
import { getProductQualityReport } from "./lib/catalog-quality";
import { getCatalogSrriValue } from "./lib/etf-risk";
import { resolveEtfPerformanceDisplay } from "./lib/etf-performance-display";
import { matchesPublishedPercentRange } from "./lib/catalog-numeric-filters";
import type { EsmaFirdsListing } from "./lib/esma-firds";
import salarySeed from "../data/amundi-epargne-salariale-verified.json";
import assuranceVieSeed from "../data/assurance-vie-uc-risk-verified.json";
import { mapIssuerCatalogRecords, type IssuerCatalogRecord } from "./lib/issuer-catalog";
import { getDocumentedAvIsins, isCtoOnlyEtf } from "./lib/etf-eligibility";
import { APP_VERSION } from "./lib/app-version";
import { buildFortuneoQuoteUrl } from "./lib/external-quote-links";
import { dividendDistributionLabel } from "./lib/etf-distribution";
import { calculateReturnPct, calculateSinceLaunchReturn } from "./lib/performance-consistency";
import { resolveVerifiedHistoryListing } from "./lib/market-history-source";
import { evaluateThresholdCrossing, resolvePortfolioRawQuote, isFreshRawPortfolioQuote, resolveGlobalPortfolioValue, classifyThresholdSide, type ThresholdSide } from "./lib/portfolio-alerts";

type PortfolioPosition = {
  id: string;
  isin: string;
  ticker: string;
  name: string;
  currency: string;
  marketCurrency: string | null;
  quoteBasis: "raw_close" | null;
  quantity: number;
  lower: number | null;
  upper: number | null;
  lastQuote: number | null;
  lastQuoteDate: string | null;
  lastRetrievedAt: string | null;
  lastSide: ThresholdSide | null;
};
type PortfolioAlert = {
  id: string;
  isin: string;
  name: string;
  side: "lower" | "upper";
  quote: number;
  threshold: number;
  currency?: string;
  quoteDate: string;
  detectedAt: string;
};


type Page = "overview" | "etfs" | "epargne-salariale" | "assurance" | "portfolio" | "sources";
type Filters = { currency: string; venue: string; sfdr: string; exposure: string };
type EtfPerformanceSort = "performance1y" | "performance3y" | "performance5y" | "performance10y";
type EtfRiskSort = "none" | "srriAsc" | "srriDesc";
type EuronextTrade = { isin:string; status:string; price:string|null; currency?:string; tradeTime?:string; publicationTime?:string; quantity?:string };
type EuronextResponse = { status:string; source?:string; sourceName?:string; retrievedAt?:string; delayPolicy?:string; results?:EuronextTrade[]; message?:string };
type AssuranceSortPeriod = "1" | "3" | "5" | "8";
type AssurancePerformance = { annualizedPct:number|null; cumulativePct:number|null; years:number; fromYear:number; toYear:number; observations:number };
type AnnualRate = { year:number; ratePct:number|null };
type AssuranceHistoryObservation = { slug:string; fundName:string|null; year:number; ratePct:number; sourceUrl:string; sourceCheckedAt:string|null; collectedDate:string; collectedAt:string };
type AssuranceHistoryResponse = { status:string; slug?:string; count?:number; observations?:AssuranceHistoryObservation[]; methodology?:string; message?:string };
type EuronextHistoryPoint = { date:string; close:number; rawClose:number|null; open:number|null; high:number|null; low:number|null; volume:number|null };
type TrailingReturn = { years:1|3|5|10; returnPct:number; startDate:string; endDate:string; startValue:number; endValue:number };
type EuronextHistory = { status:string; source?:string; sourceName?:string; retrievedAt?:string; from?:string; to?:string; currency?:string|null; exchangeName?:string|null; adjusted?:boolean; adjustedFallbackReason?:string|null; dataQuality?:{status:"validated"|"partial"|"mismatch"|"rejected";checkedPeriods:number;pointCount:number;firstDate:string|null;lastDate:string|null;checks:string[];issues?:string[];officialReconciliation?:{status:string;tolerancePp:number;comparisons:{period:string;calculatedPct:number;officialPct:number;deltaPp:number}[];issues:string[]}}; returnBasis?:"yahoo_adjusted_close"|"yahoo_raw_close_ex_distributions"|"amundi_countervalorised_adjusted_nav"; storage?:{status:"stored"|"unavailable"|"basis_mismatch"|"skipped";storedCount:number;totalCount:number;latestStoredDate:string|null;archivedBasis?:string;incomingBasis?:string}; points?:EuronextHistoryPoint[]; annualReturns?:{year:number;returnPct:number;fromDate:string;toDate:string;period:string}[]; trailingReturns?:{oneYear:TrailingReturn|null;threeYears:TrailingReturn|null;fiveYears:TrailingReturn|null;tenYears:TrailingReturn|null}; methodology?:string; message?:string };
type EsmaReferenceResponse = { status:string; isin:string; source:string; sourceName?:string; retrievedAt?:string; coverage?:string; referenceCount?:number; listingCount?:number; activeListingCount?:number; inactiveListingCount?:number; unknownStatusCount?:number; listings?:EsmaFirdsListing[]; methodology?:string; limitations?:string[]; message?:string };
type FcpeHistoryResponse = { status:string; isin?:string; label?:string; currency?:string; latestNav?:number; latestNavDate?:string; latestNavAgeDays?:number; freshness?:"fresh"|"stale"; freshnessPolicy?:string; firstNavDate?:string; observationCount?:number; duplicateRowsRemoved?:number; performances?:{oneYear:{cumulativePct:number;annualizedPct:number;startDate:string;endDate:string}|null;threeYears:{cumulativePct:number;annualizedPct:number;startDate:string;endDate:string}|null;fiveYears:{cumulativePct:number;annualizedPct:number;startDate:string;endDate:string}|null}; observations?:{date:string;value:number;currency:string}[]; source?:{provider?:string;url?:string;retrievedAt?:string;method?:string}; reason?:string; message?:string };
type AssuranceContract = { slug:string; name:string; insurer:string|null; distributor:string|null; management:string|null; entryFeePct:number|null; ucManagementFeePct:number|null; euroManagementFeePct:number|null; arbitrationFeePct:number|null; supportCount:number|null; etfCount:number|null; scpiCount:number|null; minimumInitialEur:number|null; euroFund:string|null; euroRate2025Pct:number|null; euroRate2024Pct:number|null; euroRate2023Pct:number|null; annualRates?:AnnualRate[]; euroPerformance:Record<AssuranceSortPeriod,AssurancePerformance>; feeCheckedAt:string|null; rateCheckedAt:string|null; contractSourceUrl:string|null; rateSourceUrl:string|null; detailUrl:string|null };
type AssuranceResponse = { status:string; sourceName?:string; retrievedAt?:string; sourceLicense?:string; sourceUrls?:{fees:string;euroRates:string}; methodology?:string; rateDefinition?:string; performanceEndYear?:number; contractCount?:number; sourceCoverage?:{feeRows:number;feeAssuranceVieRows:number;euroRows:number;euroAssuranceVieRows:number;coverageNotice:string}; contracts?:AssuranceContract[]; message?:string };
type IssuerFilter = "Tous" | "Amundi" | "BNP Paribas" | "Fortuneo" | "HSBC" | "SPDR" | "iShares" | "Xtrackers";
type IssuerResponse<T> = { status:string; source:string; retrievedAt?:string; productCount?:number; completeness?:string; notice?:string; products:T[] };
type BnpRecord = Extract<IssuerCatalogRecord,{issuer:"BNP Paribas"}>;
type FortuneoRecord = Extract<IssuerCatalogRecord,{issuer:"Fortuneo"}>;
const issuerOptions: {label:IssuerFilter}[] = [
  {label:"Tous"},{label:"Amundi"},{label:"BNP Paribas"},{label:"Fortuneo"},{label:"iShares"},{label:"Xtrackers"}
];
const emptyFilters: Filters = { currency: "Toutes", venue: "Toutes", sfdr: "Toutes", exposure: "Toutes" };

function formatAmount(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const raw = typeof value === "number" ? String(value) : value.trim();
  const compact = raw.replaceAll(" ", "").replaceAll("\u00a0", "").replaceAll("\u202f", "");
  const normalized = compact.includes(",") ? compact.replaceAll(".", "").replace(",", ".") : compact;
  const numeric = Number(normalized);
  return Number.isFinite(numeric)
    ? numeric.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : raw;
}
function exchangeFromTicker(ticker: string): string {
  const suffix = ticker.trim().split(/\s+/).pop()?.toUpperCase();
  const map: Record<string, string> = { FP: "Euronext Paris", GY: "Xetra", LN: "London Stock Exchange", IM: "Borsa Italiana", SW: "SIX Swiss Exchange", NA: "Euronext Amsterdam", BB: "Euronext Brussels", SM: "BME", GR: "Frankfurt", SS: "Nasdaq Stockholm", BW: "BX Swiss", PW: "WSE" };
  return suffix ? map[suffix] ?? suffix : "Non identifié";
}
function unique(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => Boolean(v && v.trim())))].sort((a,b)=>a.localeCompare(b,"fr"));
}
type CertificationStatus = "certified" | "partial" | "unverified";
function CertificationBadge({ name, status, detail, label }: { name:string; status:CertificationStatus; detail:string; label?:string }) {
  const defaultLabels = { certified:"Certifié", partial:"Partiellement vérifié", unverified:"Non vérifié" } as const;
  const visibleLabel = label ?? defaultLabels[status];
  return <span className={`certification-label certification-${status}`} title={detail} aria-label={`${name} : ${visibleLabel}. ${detail}`}>
    <i aria-hidden="true"/><span>{name} · {visibleLabel}</span>
  </span>;
}
function CertificationLabel({ product }: { product: AmundiCatalogProduct }) {
  const quality = getProductQualityReport(product);
  return <span className="quality-status-list">
    <CertificationBadge name={quality.fiche.name} status={quality.fiche.status} detail={quality.fiche.detail} label={quality.fiche.label}/>
    <CertificationBadge name={quality.nav.name} status={quality.nav.status} detail={quality.nav.detail} label={quality.nav.label}/>
    <CertificationBadge name={quality.srri.name} status={quality.srri.status} detail={quality.srri.detail} label={quality.srri.label}/>
  </span>;
}

function EtfExternalLinks({ product }: { product: Pick<AmundiCatalogProduct, "isin" | "name" | "ticker" | "exchangePlace"> }) {
  const isin = product.isin.trim().toUpperCase();
  const fortuneoQuoteUrl = buildFortuneoQuoteUrl(product);
  const href = fortuneoQuoteUrl ?? "https://bourse.fortuneo.fr/trackers";
  const title = fortuneoQuoteUrl
    ? "Ouvrir la fiche de cotation Fortuneo pour l’ISIN " + isin
    : "Rechercher l’ISIN " + isin + " dans le moteur ETF Fortuneo";
  return <div className="etf-external-links" aria-label={"Consulter la cotation de " + product.name}>
    <span>Consulter la cotation :</span>
    <a href={href} title={title} aria-label={title} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}>
      {fortuneoQuoteUrl ? "Fortuneo · cotation" : "Fortuneo · recherche"}
    </a>
  </div>;
}

function formatEsmaDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed)
    ? new Date(parsed).toLocaleDateString("fr-FR", { timeZone: "UTC" })
    : value;
}

function EsmaReferencePanel({ reference }: { reference: EsmaReferenceResponse }) {
  const listings = reference.listings ?? [];
  const active = listings.filter(listing => listing.state === "active")
    .sort((left, right) => left.mic.localeCompare(right.mic));
  const allListings = [...listings].sort((left, right) => {
    const rank = { active: 0, unknown: 1, inactive: 2 } as const;
    return rank[left.state] - rank[right.state] || left.mic.localeCompare(right.mic);
  });
  const stateLabel = (state: EsmaFirdsListing["state"]) =>
    state === "active" ? "Actif selon statut ESMA" : state === "inactive" ? "Terminé / annulé" : "Statut non concluant";
  const renderListing = (listing: EsmaFirdsListing, index: number) => (
    <article className="esma-reference-item" key={listing.isin + "-" + listing.mic + "-" + listing.statusCode + "-" + (listing.validFromDate ?? "") + "-" + (listing.publicationDate ?? "") + "-" + index}>
      <div className="esma-reference-item-heading">
        <strong className="esma-reference-mic">{listing.mic}</strong>
        <span className={`esma-status-chip esma-status-${listing.state}`}>{stateLabel(listing.state)}</span>
      </div>
      <p>{listing.fullName || listing.shortName || "Nom non publié par ESMA"}</p>
      <small>
        {listing.statusLabel || "Libellé absent"} ({listing.statusCode || "code absent"})
        {" · Début : "}{formatEsmaDate(listing.tradingStartDate) ?? "n.c."}
        {listing.tradingTerminationDate ? " · Fin : " + (formatEsmaDate(listing.tradingTerminationDate) ?? "n.c.") : ""}
        {listing.referenceMic ? " · MIC de référence : " + listing.referenceMic : ""}
        {listing.publicationDate ? " · Publication ESMA : " + (formatEsmaDate(listing.publicationDate) ?? "n.c.") : ""}
      </small>
    </article>
  );

  return (
    <section className="esma-reference-panel">
      <div className="esma-reference-heading">
        <div>
          <span className="eyebrow">RÉFÉRENTIEL RÉGLEMENTAIRE · ESMA FIRDS</span>
          <strong>{reference.listingCount ?? listings.length} enregistrements pour {reference.isin}</strong>
          <small>{reference.retrievedAt ? "Consulté le " + new Date(reference.retrievedAt).toLocaleString("fr-FR") : "Date de consultation indisponible"}</small>
        </div>
        <a href="https://registers.esma.europa.eu/publication/searchRegister?core=esma_registers_firds" target="_blank" rel="noreferrer">Ouvrir le registre ESMA</a>
      </div>
      <div className="esma-reference-counts">
        <div><strong>{reference.activeListingCount ?? active.length}</strong><small>Statut actif</small></div>
        <div><strong>{reference.inactiveListingCount ?? 0}</strong><small>Terminé / annulé</small></div>
        <div><strong>{reference.unknownStatusCount ?? 0}</strong><small>Non concluant</small></div>
      </div>
      {active.length > 0 ? (
        <div className="esma-reference-active">
          {active.slice(0, 6).map(renderListing)}
        </div>
      ) : (
        <div className="esma-reference-empty">Aucune cotation au statut actif n'est certifiée par cette réponse ESMA.</div>
      )}
      <details className="esma-reference-details">
        <summary>Consulter les {listings.length} enregistrements, y compris les cotations terminées</summary>
        <div className="esma-reference-history-list">{allListings.map((listing, index) => renderListing(listing, index))}</div>
      </details>
      <p className="esma-reference-caveat">
        Le MIC identifie une place ou plateforme déclarée dans FIRDS. ESMA ne fournit ici ni ticker de négociation ni devise de transaction : cette référence ne suffit pas à valider un symbole de marché ou un historique de cours.
      </p>
      {reference.methodology && <details className="esma-reference-methodology"><summary>Méthode de contrôle</summary><p>{reference.methodology}</p></details>}
    </section>
  );
}

function EsmaReferenceContent({ loading, error, reference }: { loading:boolean; error:string|null; reference:EsmaReferenceResponse|undefined }) {
  if (loading) return <div className="esma-reference-loading"><RefreshCw className="spin" size={15}/> Interrogation du registre ESMA pour cet ISIN…</div>;
  if (error) return <div className="esma-reference-error"><CircleAlert size={15}/><span>{error}</span></div>;
  return reference ? <EsmaReferencePanel reference={reference}/> : null;
}

function performanceSignClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  return value < 0 ? "is-negative" : value > 0 ? "is-positive" : "is-neutral";
}
function parsePerformance(value: string | null | undefined): number | null {
  if (!value) return null;
  const normalized = value.replaceAll(" ", "").replaceAll("\u00a0", "").replaceAll("\u202f", "").replaceAll("%", "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
function groupProducts(products: AmundiCatalogProduct[]) {
  const map = new Map<string, AmundiCatalogProduct[]>();
  for (const product of products) {
    const rows = product.listings?.length
      ? product.listings.map(listing => ({ ...product, ticker: listing.ticker, exchangePlace: listing.exchangePlace }))
      : [product];
    map.set(product.isin, [...(map.get(product.isin) ?? []), ...rows]);
  }
  return [...map.entries()].map(([isin, listings]) => ({ key: `${listings[0].issuer ?? "Amundi"}:${isin}`, isin, product: listings[0], listings }));
}

type MarketPeriod = "week" | "month" | "year" | "all";

function MarketHistoryChart({ title, history, period = "all", onPeriodChange, officialPerformances }: { title:string; history:EuronextHistory; period?:MarketPeriod; onPeriodChange?:(period:MarketPeriod)=>void; officialPerformances?:{ oneYear?:string|null; threeYears?:string|null; fiveYears?:string|null; tenYears?:string|null } }) {
  const [hoverIndex,setHoverIndex] = useState<number|null>(null);
  const allPoints = history.points ?? [];
  const lastDate = allPoints.length ? Date.parse(allPoints[allPoints.length - 1].date + "T00:00:00Z") : 0;
  const days = period === "week" ? 7 : period === "month" ? 30 : period === "year" ? 365 : 0;
  const cutoff = days ? lastDate - days * 86400000 : 0;
  const points = days ? allPoints.filter(point => Date.parse(point.date + "T00:00:00Z") >= cutoff) : allPoints;
  if (!points.length) return <div className="history-empty">{history.message ?? "Aucun historique exploitable pour cette cotation."}</div>;
  const values = points.map(point=>point.close);
  const min = Math.min(...values), max = Math.max(...values);
  const range = max-min || Math.max(Math.abs(max)*0.01,0.01);
  const coordinates = points.map((point,index)=>({
    x: 54 + (points.length===1 ? 460 : index/(points.length-1)*880),
    y: 190 - ((point.close-min)/range)*142
  }));
  const path = coordinates.map((point,index)=>(index===0?"M":"L")+point.x.toFixed(1)+" "+point.y.toFixed(1)).join(" ");
  const first = points[0], last = points[points.length-1];
  const change = first.close ? (last.close/first.close-1)*100 : null;
  const activeIndex = hoverIndex===null ? null : Math.min(hoverIndex,points.length-1);
  const active = activeIndex===null ? null : points[activeIndex];
  const activeCoord = activeIndex===null ? null : coordinates[activeIndex];
  const baseline2017 = allPoints.find(point => point.date >= "2017-01-01" && point.date < "2018-01-01");
  const cumulativeByYear = active && baseline2017 && active.date >= baseline2017.date
    ? (() => {
        const latestByYear = new Map<number, EuronextHistoryPoint>();
        for (const point of allPoints) {
          if (point.date < baseline2017.date || point.date > active.date) continue;
          const year = Number(point.date.slice(0, 4));
          const previous = latestByYear.get(year);
          if (!previous || point.date > previous.date) latestByYear.set(year, point);
        }
        // Pour l'année survolée, utiliser exactement l'observation sous le curseur.
        latestByYear.set(Number(active.date.slice(0, 4)), active);
        return Array.from({ length: Number(active.date.slice(0, 4)) - 2017 + 1 }, (_, index) => {
          const year = 2017 + index;
          const observation = latestByYear.get(year);
          return {
            year,
            date: observation?.date ?? null,
            returnPct: observation ? calculateReturnPct(baseline2017.close, observation.close) : null
          };
        });
      })()
    : [];
  const money = (value:number) => { const formatted=value.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:4}); return history.returnBasis==="amundi_countervalorised_adjusted_nav"?formatted+" pts":formatted+" "+(history.currency??""); };
  const nearest = (event:PointerEvent<SVGSVGElement>) => {
    const rect=event.currentTarget.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width*980;
    let best=0, distance=Infinity;
    coordinates.forEach((point,index)=>{const d=Math.abs(point.x-x);if(d<distance){distance=d;best=index;}});
    setHoverIndex(best);
  };
  return <section className="history-chart-panel" onPointerLeave={()=>setHoverIndex(null)}>
    {onPeriodChange&&<div className="insurance-period-switch market-period-switch" aria-label="Période du graphique">{([{value:"week",label:"Semaine"},{value:"month",label:"Mois"},{value:"year",label:"Année"},{value:"all",label:"Tout"}] as const).map(item=><button type="button" key={item.value} className={period===item.value?"active":""} onClick={()=>{setHoverIndex(null);onPeriodChange(item.value);}}>{item.label}</button>)}</div>}
    <div className="history-chart-heading"><div><strong>{title}</strong><small>{history.returnBasis==="amundi_countervalorised_adjusted_nav"?"Historique officiel Amundi":history.storage?.status==="stored"?"Archive D1":history.storage?.status==="basis_mismatch"?"Série Yahoo temporaire · non archivée":"Série Yahoo · non archivée"} · {history.returnBasis==="amundi_countervalorised_adjusted_nav"?"VL ajustée":history.adjusted?"Clôtures ajustées":"Clôtures non ajustées"} · {points.length} observations · survoler pour le détail</small></div><div className="history-chart-current"><strong>{money(last.close)}</strong><small>{change===null?"":(change>=0?"+":"")+change.toLocaleString("fr-FR",{maximumFractionDigits:2})+" % sur la période"}</small></div></div>
     {history.trailingReturns&&<div className="history-trailing-performance">
       <strong>Comparaison des performances · valeurs conservées séparément</strong>
       <div>{([[ "1 an",history.trailingReturns.oneYear,officialPerformances?.oneYear ],[ "3 ans",history.trailingReturns.threeYears,officialPerformances?.threeYears ],[ "5 ans",history.trailingReturns.fiveYears,officialPerformances?.fiveYears ],[ "10 ans",history.trailingReturns.tenYears,officialPerformances?.tenYears ]] as const).map(([label,calculated,official])=>{
         const officialValue=parsePerformance(official);
         return <span key={label} className="history-performance-comparison">
           <b>{label}</b>
           <span className="history-performance-source"><small>Valeur émetteur</small><strong className={officialValue===null?"is-unavailable":officialValue<0?"is-negative":""}>{officialValue===null?"n.c.":(officialValue>0?"+":"")+officialValue.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" %"}</strong></span>
           <span className="history-performance-source"><small>Calcul InvestPilot</small><strong className={calculated===null?"is-unavailable":calculated.returnPct<0?"is-negative":""}>{calculated?(calculated.returnPct>0?"+":"")+calculated.returnPct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" %":"n.c."}</strong><small>{calculated?calculated.startDate+" → "+calculated.endDate:"Historique insuffisant"}</small></span>
         </span>;
       })}</div>
       <small>{history.dataQuality?.status==="validated"?"Contrôle de cohérence validé : "+history.dataQuality.checkedPeriods+"/4 horizons rapprochés · "+history.dataQuality.pointCount+" observations vérifiées.":history.dataQuality?.status==="partial"?"Contrôle partiel : "+history.dataQuality.checkedPeriods+"/4 horizons rapprochés avec l’émetteur. Les rendements calculables depuis la série vérifiée restent affichés.":history.dataQuality?.status==="mismatch"?"Écart détecté avec une ou plusieurs métriques de l’émetteur : les périodes concernées ne sont pas certifiées ; les autres rendements vérifiés restent affichés.":"Contrôle de cohérence non disponible sur cet historique."}</small>
       <small>Valeur émetteur : performance publiée par l’émetteur. Calcul InvestPilot : variation de la série du graphique, sur les dates indiquées. Base : {history.returnBasis==="amundi_countervalorised_adjusted_nav"?"VL ajustée officielle Amundi (distributions intégrées selon l’émetteur)":history.adjusted?"clôtures ajustées (dividendes/splits selon Yahoo)":"clôtures brutes (hors distributions)"} · dernière observation : {last.date}. Les deux valeurs ne sont pas interchangeables.</small>
     </div>}
    {history.storage?.status==="basis_mismatch"&&<div className="history-basis-warning" role="status"><strong>Archive D1 préservée — bases de prix différentes</strong><span>Archive : {history.storage.archivedBasis==="adjusted_close"?"clôtures ajustées":history.storage.archivedBasis==="close"?"clôtures brutes":"bases incohérentes"}. Yahoo fournit actuellement : {history.storage.incomingBasis==="adjusted_close"?"clôtures ajustées":"clôtures brutes"}. La courbe et les performances affichées utilisent uniquement la série Yahoo temporaire, non archivée. Elles ne sont pas raccordées à l’archive.</span></div>}
    <svg className="history-line-chart" viewBox="0 0 980 240" role="img" aria-label={"Historique de cours de "+title+" ; dates en abscisse et cours en "+(history.currency??"devise inconnue")+" en ordonnée"} onPointerMove={nearest}>
      <line x1="54" y1="48" x2="934" y2="48"/><line x1="54" y1="119" x2="934" y2="119"/><line x1="54" y1="190" x2="934" y2="190"/>
      <text x="46" y="52" textAnchor="end">{max.toLocaleString("fr-FR",{maximumFractionDigits:3})}</text><text x="46" y="123" textAnchor="end">{((max+min)/2).toLocaleString("fr-FR",{maximumFractionDigits:3})}</text><text x="46" y="194" textAnchor="end">{min.toLocaleString("fr-FR",{maximumFractionDigits:3})}</text>
      <path d={path}/><circle cx={coordinates[coordinates.length-1].x} cy={coordinates[coordinates.length-1].y} r="4"/>
      <text x="54" y="222">{first.date}</text><text x="494" y="222" textAnchor="middle">{points[Math.floor((points.length-1)/2)].date}</text><text x="934" y="222" textAnchor="end">{last.date}</text>
      {active&&activeCoord&&<g className="chart-hover-detail" pointerEvents="none"><line x1={activeCoord.x} y1="40" x2={activeCoord.x} y2="190" stroke="currentColor" strokeDasharray="4 4"/><circle cx={activeCoord.x} cy={activeCoord.y} r="6"/><rect x={Math.max(58,Math.min(690,activeCoord.x-120))} y={Math.max(4,activeCoord.y-48)} width="240" height="38" rx="6"/><text x={Math.max(178,Math.min(810,activeCoord.x))} y={Math.max(19,activeCoord.y-32)} textAnchor="middle">{active.date} · {money(active.close)}</text></g>}
      <rect x="54" y="40" width="880" height="154" fill="transparent" style={{cursor:"crosshair"}}/>
    </svg>
    {active&&<div className="chart-hover-performance" aria-live="polite">
      <strong>Variation depuis la première clôture 2017 · base : {baseline2017?.date ?? "indisponible"}</strong>
      {cumulativeByYear.length>0
        ? <div>{cumulativeByYear.map(item=><span key={item.year} className={item.returnPct===null?"is-unavailable":""}><b>{item.year}</b><strong>{item.returnPct===null?"n.c.":(item.returnPct>=0?"+":"")+item.returnPct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" %"}</strong><small>{item.date??"Aucune clôture"}</small></span>)}</div>
        : <p>Impossible de calculer ce rendement : aucune clôture exploitable en 2017 antérieure à cette date.</p>}
    </div>}
    {history.annualReturns?.length?<div className="history-annual-performance"><strong>Performance par année, calculée sur les clôtures {history.adjusted?"ajustées":"non ajustées"}</strong><div>{history.annualReturns.map(item=><span key={item.year}><b>{item.period==="year_to_date"?item.year+" à date":item.year}</b><strong>{(item.returnPct>=0?"+":"")+item.returnPct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} %</strong><small>{item.fromDate} → {item.toDate}</small></span>)}</div></div>:null}
    <div className="history-chart-foot"><span>Source : <a href={history.source} target="_blank" rel="noreferrer">{history.sourceName??"Yahoo Finance"}</a></span><span>Collecte : {history.retrievedAt?new Date(history.retrievedAt).toLocaleString("fr-FR"):"n.c."}</span></div>
    <p>{history.methodology ?? "Historique publié par Euronext. Cours ajustés ; la série n'est pas un flux temps réel."}</p>
    <p className="history-method-note">Le cumul affiché part de la première clôture disponible en 2017. Les performances annuelles sont calculées entre la dernière clôture de l’année précédente et celle de l’année affichée : le chiffre 2017 peut donc différer du cumul depuis la première séance 2017. Les performances du catalogue sont les valeurs publiées par Amundi et ne doivent pas être comparées directement à cette courbe si la base de prix ou la période diffère.</p>
  </section>;
}

function AnnualRateChart({ title, rates, sourceUrl, checkedAt }: { title:string; rates:AnnualRate[]; sourceUrl:string|null; checkedAt:string|null }) {
  const [hoverYear,setHoverYear]=useState<number|null>(null);
  const available = rates.filter(item=>item.ratePct!==null);
  if (!available.length) return <div className="history-empty">Aucun taux annuel publié pour ce fonds euros dans la source.</div>;
  const values = available.map(item=>item.ratePct as number);
  const min = Math.min(0,...values), max = Math.max(0,...values);
  const range = max-min || 1;
  const baseline = 22 + (max/range)*112;
  const slot = 900/Math.max(rates.length,1);
  return <section className="history-chart-panel annual-history-panel">
    <div className="history-chart-heading"><div><strong>{title}</strong><small>Rendements annuels publiés du fonds euros · valeurs non interpolées</small></div><div className="history-chart-current"><strong>{available.length} années</strong><small>{available[0].year}–{available[available.length-1].year}</small></div></div>
    <svg className="annual-bar-chart" viewBox="0 0 980 190" role="img" aria-label={"Rendements annuels du fonds euros "+title}>
      <line x1="34" y1={baseline} x2="954" y2={baseline}/>
      {rates.map((item,index)=>{
        const x=38+index*slot+slot*.15, width=Math.max(8,slot*.68);
        if(item.ratePct===null) return <g key={item.year}><text x={x+width/2} y={baseline-7} textAnchor="middle">n.c.</text><text x={x+width/2} y="184" textAnchor="middle">{item.year}</text></g>;
        const value=item.ratePct, height=Math.abs(value)/range*112, y=value>=0?baseline-height:baseline;
        return <g key={item.year} onMouseEnter={()=>setHoverYear(item.year)} onMouseLeave={()=>setHoverYear(null)}><rect x={x} y={y} width={width} height={Math.max(1,height)} rx="3"><title>{item.year} · {value.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} %</title></rect><text x={x+width/2} y={value>=0?Math.max(12,y-5):Math.min(174,y+height+14)} textAnchor="middle">{value.toLocaleString("fr-FR",{maximumFractionDigits:2})} %</text><text x={x+width/2} y="184" textAnchor="middle">{item.year}</text>{hoverYear===item.year&&<g className="chart-hover-detail"><rect x={Math.max(35,Math.min(780,x+width/2-82))} y="3" width="164" height="30" rx="5"/><text x={Math.max(117,Math.min(862,x+width/2))} y="23" textAnchor="middle">{item.year} · {value.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} %</text></g>}</g>;
      })}
    </svg>
    <div className="history-chart-foot"><span>Source : {sourceUrl?<a href={sourceUrl} target="_blank" rel="noreferrer">jeu de données public</a>:"non renseignée"}</span><span>Relevé source : {checkedAt??"n.c."}</span></div>
    <p>Taux annuels nets des frais de gestion du contrat et bruts des prélèvements sociaux, selon la définition du jeu de données. Le graphique concerne le fonds euros, pas les unités de compte.</p>
  </section>;
}

function FcpeHistoryChart({ history }: { history: FcpeHistoryResponse }) {
  const [hoverIndex,setHoverIndex]=useState<number|null>(null);
  const allPoints=history.observations??[];
  if(!allPoints.length)return <div className="history-empty">Aucune observation de VL exploitable.</div>;
  const stride=Math.max(1,Math.ceil(allPoints.length/600));
  const points=allPoints.filter((_,index)=>index%stride===0||index===allPoints.length-1);
  const values=points.map(point=>point.value),min=Math.min(...values),max=Math.max(...values),range=max-min||Math.max(Math.abs(max)*0.01,0.01);
  const coordinates=points.map((point,index)=>({x:54+(points.length===1?440:index/(points.length-1)*880),y:190-((point.value-min)/range)*142}));
  const path=coordinates.map((point,index)=>(index===0?"M":"L")+point.x.toFixed(1)+" "+point.y.toFixed(1)).join(" ");
  const first=allPoints[0],last=allPoints[allPoints.length-1],change=first.value?(last.value/first.value-1)*100:null;
  const activeIndex=hoverIndex===null?null:Math.min(hoverIndex,points.length-1),active=activeIndex===null?null:points[activeIndex],activeCoord=activeIndex===null?null:coordinates[activeIndex];
  const nearest=(event:PointerEvent<SVGSVGElement>)=>{const rect=event.currentTarget.getBoundingClientRect(),x=(event.clientX-rect.left)/rect.width*980;let best=0,distance=Infinity;coordinates.forEach((point,index)=>{const d=Math.abs(point.x-x);if(d<distance){distance=d;best=index;}});setHoverIndex(best);};
  const currency=history.currency??last.currency??"";
  return <section className="history-chart-panel">
    <div className="history-chart-heading"><div><strong>{history.label??history.isin??"Historique FCPE"}</strong><small>Valeurs liquidatives officielles · {allPoints.length} observations · {history.firstNavDate??first.date} → {history.latestNavDate??last.date} · survoler pour le détail</small></div><div className="history-chart-current"><strong>{formatAmount(last.value)} {currency}</strong><small>{change===null?"":(change>=0?"+":"")+change.toLocaleString("fr-FR",{maximumFractionDigits:2})+" % depuis le début"}</small></div></div>
    {history.performances&&<div className="history-annual-performance"><strong>Performances calculées à partir des VL officielles (non interpolées)</strong><div>{([["1 an",history.performances.oneYear],["3 ans",history.performances.threeYears],["5 ans",history.performances.fiveYears]] as const).map(([period,performance])=><span key={period}><b>{period}</b>{performance?<><strong>{(performance.cumulativePct>=0?"+":"")+performance.cumulativePct.toLocaleString("fr-FR",{maximumFractionDigits:2})} % cumulés</strong><small>{(performance.annualizedPct>=0?"+":"")+performance.annualizedPct.toLocaleString("fr-FR",{maximumFractionDigits:2})} % / an · {performance.startDate} → {performance.endDate}</small></>:<small>Historique insuffisant à la date anniversaire</small>}</span>)}</div></div>}
    <svg className="history-line-chart" viewBox="0 0 980 240" role="img" aria-label={"Historique des valeurs liquidatives de "+(history.label??history.isin??"ce FCPE")+" ; dates en abscisse et VL en "+currency+" en ordonnée"} onPointerMove={nearest} onPointerLeave={()=>setHoverIndex(null)}>
      <line x1="54" y1="48" x2="934" y2="48"/><line x1="54" y1="119" x2="934" y2="119"/><line x1="54" y1="190" x2="934" y2="190"/>
      <text x="46" y="52" textAnchor="end">{formatAmount(max)}</text><text x="46" y="123" textAnchor="end">{formatAmount((max+min)/2)}</text><text x="46" y="194" textAnchor="end">{formatAmount(min)}</text>
      <path d={path}/><circle cx={coordinates[coordinates.length-1].x} cy={coordinates[coordinates.length-1].y} r="4"/>
      <text x="54" y="222">{first.date}</text><text x="494" y="222" textAnchor="middle">{points[Math.floor((points.length-1)/2)].date}</text><text x="934" y="222" textAnchor="end">{last.date}</text>
      {active&&activeCoord&&<g className="chart-hover-detail" pointerEvents="none"><line x1={activeCoord.x} y1="40" x2={activeCoord.x} y2="190"/><circle cx={activeCoord.x} cy={activeCoord.y} r="6"/><rect x={Math.max(58,Math.min(770,activeCoord.x-86))} y={Math.max(4,activeCoord.y-48)} width="172" height="38" rx="6"/><text x={Math.max(144,Math.min(856,activeCoord.x))} y={Math.max(19,activeCoord.y-32)} textAnchor="middle">{active.date} · {formatAmount(active.value)} {currency}</text></g>}
      <rect x="54" y="40" width="880" height="154" fill="transparent" style={{cursor:"crosshair"}}/>
    </svg>
    <div className="history-chart-foot"><span>Source : {history.source?.url?<a href={history.source.url} target="_blank" rel="noreferrer">{history.source.provider??"Amundi Épargne Salariale"}</a>:"Amundi Épargne Salariale"}</span></div>
    <p>Les points affichés correspondent à des VL observées ; l'échantillonnage ne modifie pas les valeurs sources. La courbe représente une variation de VL, pas nécessairement la performance totale officielle.</p>
  </section>;
}

function AssuranceSnapshotChart({ title, history }: { title:string; history:AssuranceHistoryResponse }) {
  const [windowDays, setWindowDays] = useState<7|30|365>(30);
  const years = [...new Set((history.observations??[]).map(item=>item.year))].sort((a,b)=>a-b);
  const [selectedYear,setSelectedYear] = useState<number|null>(null);
  const [hoverIndex,setHoverIndex] = useState<number|null>(null);
  const year = selectedYear!==null && years.includes(selectedYear) ? selectedYear : (years[years.length-1]??null);
  const cutoff = Date.now()-windowDays*86400000;
  const points = (history.observations??[]).filter(item=>item.year===year && Date.parse(item.collectedAt)>=cutoff).sort((a,b)=>a.collectedAt.localeCompare(b.collectedAt));
  if (!history.observations?.length) return <div className="history-empty">{history.message??"Aucune collecte historique enregistrée pour ce contrat. La première apparaîtra après activation de la base D1."}</div>;
  const values=points.map(item=>item.ratePct);
  const min=values.length?Math.min(...values):0, max=values.length?Math.max(...values):1, range=max-min||Math.max(Math.abs(max)*0.01,0.01);
  const coords=points.map((item,index)=>({x:54+(points.length===1?440:index/(points.length-1)*880),y:184-((item.ratePct-min)/range)*132}));
  const path=coords.map((p,index)=>(index===0?"M":"L")+p.x.toFixed(1)+" "+p.y.toFixed(1)).join(" ");
  const last=points[points.length-1], activeIndex=hoverIndex===null?null:Math.min(hoverIndex,points.length-1);
  const active=activeIndex===null?null:points[activeIndex], activeCoord=activeIndex===null?null:coords[activeIndex];
  const nearest=(event:PointerEvent<SVGSVGElement>)=>{const rect=event.currentTarget.getBoundingClientRect(),x=(event.clientX-rect.left)/rect.width*980;let best=0,distance=Infinity;coords.forEach((point,index)=>{const d=Math.abs(point.x-x);if(d<distance){distance=d;best=index;}});setHoverIndex(best);};
  return <section className="history-chart-panel">
    <div className="history-chart-heading"><div><strong>{title} · archives InvestPilot</strong><small>{points.length} collecte(s) sur {windowDays===7?"7 jours":windowDays===30?"30 jours":"365 jours"} · taux source de {year??"—"} · survoler pour le détail</small></div><div className="history-chart-current"><strong>{last?last.ratePct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" %":"—"}</strong><small>{last?"Dernière valeur archivée":"Aucune observation sur cette période"}</small></div></div>
    <div className="insurance-period-switch" aria-label="Période de l'historique">{([7,30,365] as const).map(days=><button key={days} className={windowDays===days?"active":""} onClick={()=>{setHoverIndex(null);setWindowDays(days);}}>{days===7?"Semaine":days===30?"Mois":"Année"}</button>)}
      <select aria-label="Année de rendement archivée" value={year??""} onChange={event=>{setHoverIndex(null);setSelectedYear(Number(event.target.value));}}>{years.map(item=><option key={item} value={item}>{item}</option>)}</select>
    </div>
    {points.length>0?<svg className="history-line-chart" viewBox="0 0 980 220" role="img" aria-label={"Historique des collectes du taux "+year+" pour "+title+" ; dates en abscisse et taux en pourcentage en ordonnée"} onPointerMove={nearest} onPointerLeave={()=>setHoverIndex(null)}>
      <line x1="54" y1="42" x2="934" y2="42"/><line x1="54" y1="113" x2="934" y2="113"/><line x1="54" y1="184" x2="934" y2="184"/>
      <text x="46" y="46" textAnchor="end">{max.toLocaleString("fr-FR",{maximumFractionDigits:3})} %</text><text x="46" y="117" textAnchor="end">{((max+min)/2).toLocaleString("fr-FR",{maximumFractionDigits:3})} %</text><text x="46" y="188" textAnchor="end">{min.toLocaleString("fr-FR",{maximumFractionDigits:3})} %</text>
      <path d={path}/><circle cx={coords[coords.length-1].x} cy={coords[coords.length-1].y} r="4"/>
      <text x="54" y="207">{points[0].collectedDate}</text><text x="494" y="207" textAnchor="middle">{points[Math.floor((points.length-1)/2)].collectedDate}</text><text x="934" y="207" textAnchor="end">{last.collectedDate}</text>
      {active&&activeCoord&&<g className="chart-hover-detail" pointerEvents="none"><line x1={activeCoord.x} y1="35" x2={activeCoord.x} y2="184" stroke="currentColor" strokeDasharray="4 4"/><circle cx={activeCoord.x} cy={activeCoord.y} r="6"/><rect x={Math.max(58,Math.min(770,activeCoord.x-86))} y={Math.max(2,activeCoord.y-45)} width="172" height="36" rx="6"/><text x={Math.max(144,Math.min(856,activeCoord.x))} y={Math.max(17,activeCoord.y-30)} textAnchor="middle">{active.collectedDate} · {active.ratePct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} %</text></g>}
      <rect x="54" y="35" width="880" height="154" fill="transparent" style={{cursor:"crosshair"}}/>
    </svg>:<div className="history-empty">Aucune collecte sur cette période. Élargis l'horizon ou attends les prochaines collectes quotidiennes.</div>}
    <div className="history-chart-foot"><span>Source : {last?.sourceUrl?<a href={last.sourceUrl} target="_blank" rel="noreferrer">source du taux publié</a>:"non renseignée"}</span><span>Dernière collecte : {last?new Date(last.collectedAt).toLocaleString("fr-FR"):"n.c."}</span></div>
    <p>{history.methodology??"Snapshots des taux annuels publiés, archivés à chaque collecte. Une ligne stable signifie que le taux annuel publié n'a pas changé ; ce graphique n'est pas un rendement quotidien du placement."}</p>
  </section>;
}

function FixedHorizontalScrollbar() {
  const [metrics, setMetrics] = useState({ visible: false, left: 0, width: 0, max: 0, value: 0 });
  const targetRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".main-content");
    if (!root) return;
    const mainRoot = root;
    let targets: HTMLElement[] = [];
    const update = (target: HTMLElement) => {
      targetRef.current = target;
      const rect = target.getBoundingClientRect();
      const max = Math.max(0, target.scrollWidth - target.clientWidth);
      setMetrics({ visible: max > 1, left: Math.max(0, rect.left), width: Math.max(0, rect.width), max, value: target.scrollLeft });
    };
    const onTargetScroll = (event: Event) => update(event.currentTarget as HTMLElement);
    const resizeObserver = new ResizeObserver(refresh);
    const mutationObserver = new MutationObserver(refresh);
    function refresh() {
      const previous = targets;
      targets = Array.from(mainRoot.querySelectorAll<HTMLElement>(".catalog-table-wrap, .insurance-table, .salary-table-wrap"))
        .filter(target => {
          const rect = target.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && target.scrollWidth > target.clientWidth + 1
            && rect.bottom > 0 && rect.top < window.innerHeight;
        });
      previous.filter(target => !targets.includes(target)).forEach(target => {
        target.removeEventListener("scroll", onTargetScroll);
        resizeObserver.unobserve(target);
      });
      targets.forEach(target => {
        if (!previous.includes(target)) {
          target.addEventListener("scroll", onTargetScroll, { passive: true });
          resizeObserver.observe(target);
        }
      });
      if (targets.length) update(targets[0]);
      else {
        targetRef.current = null;
        setMetrics(current => current.visible ? { ...current, visible: false } : current);
      }
    }
    resizeObserver.observe(mainRoot);
    mutationObserver.observe(mainRoot, { childList: true, subtree: true });
    window.addEventListener("resize", refresh);
    window.addEventListener("scroll", refresh, { passive: true });
    refresh();
    return () => {
      targets.forEach(target => target.removeEventListener("scroll", onTargetScroll));
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("resize", refresh);
      window.removeEventListener("scroll", refresh);
    };
  }, []);
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const target = targetRef.current;
    if (!target) return;
    const value = Number(event.target.value);
    target.scrollLeft = value;
    setMetrics(current => ({ ...current, value }));
  };
  return createPortal(
    <div className="fixed-horizontal-scrollbar" style={{ left: metrics.left, width: metrics.width }} hidden={!metrics.visible}>
      <span aria-hidden="true">↔</span>
      <input type="range" min="0" max={metrics.max} value={Math.min(metrics.value, metrics.max)} onChange={handleChange} aria-label="Défilement horizontal du tableau" />
    </div>,
    document.body
  );
}

function App() {
  const [page, setPage] = useState<Page>(() => { const candidate = window.location.hash.slice(1) as Page; return ["overview","etfs","epargne-salariale","assurance","portfolio","sources"].includes(candidate) ? candidate : "overview"; });
  const [search, setSearch] = useState("");
  const [issuerFilter, setIssuerFilter] = useState<IssuerFilter>("Tous");
  const [eligibilityFilter, setEligibilityFilter] = useState<"all"|"assurance-vie"|"pea"|"both"|"cto-only">("all");
  const [bnpData, setBnpData] = useState<IssuerResponse<BnpRecord>|null>(null);
  const [fortuneoData, setFortuneoData] = useState<IssuerResponse<FortuneoRecord>|null>(null);
  const [bnpLoading, setBnpLoading] = useState(false);
  const [fortuneoLoading, setFortuneoLoading] = useState(false);
  const [bnpError, setBnpError] = useState<string|null>(null);
  const [fortuneoError, setFortuneoError] = useState<string|null>(null);
  const [amundiAvContractCounts, setAmundiAvContractCounts] = useState<Record<string,number>>({});
  const [verifiedPeaIsins, setVerifiedPeaIsins] = useState<Set<string>>(new Set());
  const [amundiAvEvidenceStatus, setAmundiAvEvidenceStatus] = useState("non chargé");
  const [amundiAvEvidenceComplete, setAmundiAvEvidenceComplete] = useState(false);
  const [peaEvidenceComplete, setPeaEvidenceComplete] = useState(false);
  const [peaEvidenceStatus, setPeaEvidenceStatus] = useState("non chargé");
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [showFilters, setShowFilters] = useState(true);
  const [grouped, setGrouped] = useState(false);
  const [performanceSort, setPerformanceSort] = useState<EtfPerformanceSort | "none">("performance1y");
  const [riskSort, setRiskSort] = useState<EtfRiskSort>("none");
  const [srriFilter, setSrriFilter] = useState("Toutes");
  const [terMin, setTerMin] = useState("");
  const [terMax, setTerMax] = useState("");
  const [performancePeriod, setPerformancePeriod] = useState<"performance1y"|"performance3y"|"performance5y"|"performance10y">("performance5y");
  const [performanceMin, setPerformanceMin] = useState("");
  const [performanceMax, setPerformanceMax] = useState("");
  const [savedSearches, setSavedSearches] = useState<Array<{name:string;state:{terMin:string;terMax:string;performancePeriod:"performance1y"|"performance3y"|"performance5y"|"performance10y";performanceMin:string;performanceMax:string;currency:string;venue:string;sfdr:string;exposure:string;issuerFilter:IssuerFilter;srriFilter:string;eligibilityFilter:"all"|"assurance-vie"|"pea"|"both"|"cto-only";search:string}}>>(() => {
    try { const value = JSON.parse(localStorage.getItem("investpilot.etfSearches") || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
  });
  const [overviewPerformanceSort, setOverviewPerformanceSort] = useState<"performance1y" | "performance3y" | "performance5y" | "performance10y">("performance1y");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [manualProducts, setManualProducts] = useState<AmundiCatalogProduct[]>(() => {
    try { return JSON.parse(localStorage.getItem("investpilot.manualEtfs") || "[]") as AmundiCatalogProduct[]; }
    catch { return []; }
  });
  const [showManualForm, setShowManualForm] = useState(false);
  const [portfolioPositions, setPortfolioPositions] = useState<PortfolioPosition[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("investpilot.portfolio.positions") || "[]") as Partial<PortfolioPosition>[];
      if (!Array.isArray(stored)) return [];
      return stored.map(position => {
        const trustedQuote = position.quoteBasis === "raw_close"
          && typeof position.marketCurrency === "string"
          && /^[A-Z]{3}$/.test(position.marketCurrency);
        return {
          ...position,
          marketCurrency: trustedQuote ? position.marketCurrency! : null,
          quoteBasis: trustedQuote ? "raw_close" as const : null,
          lastQuote: trustedQuote && typeof position.lastQuote === "number" ? position.lastQuote : null,
          lastQuoteDate: trustedQuote ? position.lastQuoteDate ?? null : null,
          lastRetrievedAt: trustedQuote ? position.lastRetrievedAt ?? null : null,
          lastSide: trustedQuote ? position.lastSide ?? null : null
        } as PortfolioPosition;
      });
    } catch { return []; }
  });
  const [portfolioAlerts, setPortfolioAlerts] = useState<PortfolioAlert[]>(() => {
    try { return JSON.parse(localStorage.getItem("investpilot.portfolio.alerts") || "[]") as PortfolioAlert[]; }
    catch { return []; }
  });
  const [portfolioDraft, setPortfolioDraft] = useState({ isin:"", quantity:"", lower:"", upper:"" });
  const [portfolioError, setPortfolioError] = useState<string|null>(null);
  const [portfolioRefreshing, setPortfolioRefreshing] = useState(false);
  const [portfolioRefreshMessage, setPortfolioRefreshMessage] = useState<string|null>(null);
  const [portfolioGlobalLower, setPortfolioGlobalLower] = useState(() => localStorage.getItem("investpilot.portfolio.globalLower") || "");
  const [portfolioGlobalUpper, setPortfolioGlobalUpper] = useState(() => localStorage.getItem("investpilot.portfolio.globalUpper") || "");
  const [portfolioGlobalSide, setPortfolioGlobalSide] = useState<ThresholdSide | null>(() => (localStorage.getItem("investpilot.portfolio.globalSide") as ThresholdSide | null) || null);
  const portfolioGlobalValue = useMemo(() => resolveGlobalPortfolioValue(portfolioPositions), [portfolioPositions]);

  const [manualDraft, setManualDraft] = useState({ name:"", isin:"", ticker:"", wkn:"", currency:"EUR", exposure:"", sfdr:"", ongoingCharges:"", nav:"", navDate:"", manualSource:"" });
  const [manualError, setManualError] = useState<string|null>(null);
  const [catalog, setCatalog] = useState<AmundiCatalogResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [fxData, setFxData] = useState<{source:string;retrievedAt:string;observations:{currency:string;rate:number|null;observationDate:string|null;status:string}[]} | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);
  const [fxLoading, setFxLoading] = useState(false);
  const [euronextTrades, setEuronextTrades] = useState<Record<string,EuronextTrade>>({});
  const [euronextLoading, setEuronextLoading] = useState(false);
  const [euronextRetrievedAt, setEuronextRetrievedAt] = useState<string|null>(null);
  const [euronextError, setEuronextError] = useState<string|null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshAt, setLastRefreshAt] = useState<string|null>(null);
  const [assuranceData, setAssuranceData] = useState<AssuranceResponse|null>(null);
  const [assuranceLoading, setAssuranceLoading] = useState(false);
  const [assuranceError, setAssuranceError] = useState<string|null>(null);
  const [assuranceSearch, setAssuranceSearch] = useState("");
  const [assuranceSortPeriod, setAssuranceSortPeriod] = useState<AssuranceSortPeriod>("5");
  const [historyByIsin, setHistoryByIsin] = useState<Record<string,EuronextHistory>>({});
  const [historyLoadingByIsin, setHistoryLoadingByIsin] = useState<Record<string,boolean>>({});
  const historyAutoLoadedIsins = useRef(new Set<string>());
  const historyAutoLoadGenerationRef = useRef(0);
  const [historyAutoLoadGeneration, setHistoryAutoLoadGeneration] = useState(0);
  const [historyOpenIsin, setHistoryOpenIsin] = useState<string|null>(null);
  const [esmaReferenceByIsin, setEsmaReferenceByIsin] = useState<Record<string,EsmaReferenceResponse>>({});
  const [esmaReferenceLoadingByIsin, setEsmaReferenceLoadingByIsin] = useState<Record<string,boolean>>({});
  const [esmaReferenceErrorByIsin, setEsmaReferenceErrorByIsin] = useState<Record<string,string>>({});
  const [esmaReferenceOpenIsin, setEsmaReferenceOpenIsin] = useState<string|null>(null);
  const [dashboardHistoryPeriods, setDashboardHistoryPeriods] = useState<Record<string,MarketPeriod>>({});
  const [assuranceHistorySlug, setAssuranceHistorySlug] = useState<string|null>(null);
  const [assuranceHistoryBySlug,setAssuranceHistoryBySlug]=useState<Record<string,AssuranceHistoryResponse>>({});
  const [assuranceHistoryLoadingBySlug,setAssuranceHistoryLoadingBySlug]=useState<Record<string,boolean>>({});
  const [assuranceHistoryErrorBySlug,setAssuranceHistoryErrorBySlug]=useState<Record<string,string>>({});
  const [fcpeHistoryByIsin,setFcpeHistoryByIsin]=useState<Record<string,FcpeHistoryResponse>>({});
  const [fcpeHistoryLoadingByIsin,setFcpeHistoryLoadingByIsin]=useState<Record<string,boolean>>({});
  const salaryAutoLoadStarted=useRef(false);
  const [fcpeHistoryOpenIsin,setFcpeHistoryOpenIsin]=useState<string|null>(null);
  const [salarySearch,setSalarySearch]=useState("");
  const [salaryAssetFilter,setSalaryAssetFilter]=useState("Toutes");
  const [salaryRiskFilter,setSalaryRiskFilter]=useState("Tous");
  const [salarySolidarityFilter,setSalarySolidarityFilter]=useState("Tous");
  const loadFx = async () => { setFxLoading(true); setFxError(null); try { const response = await fetch("/api/market/fx", {headers:{Accept:"application/json"}}); const data = await response.json(); if (!response.ok) throw new Error("Source BCE indisponible"); setFxData(data); } catch (error) { setFxError(error instanceof Error ? error.message : "Source BCE indisponible"); } finally { setFxLoading(false); } };
  useEffect(() => { void refreshAll(); }, []);
  useEffect(() => { localStorage.setItem("investpilot.manualEtfs", JSON.stringify(manualProducts)); }, [manualProducts]);


  useEffect(() => { localStorage.setItem("investpilot.portfolio.positions", JSON.stringify(portfolioPositions)); }, [portfolioPositions]);
  useEffect(() => { localStorage.setItem("investpilot.portfolio.alerts", JSON.stringify(portfolioAlerts.slice(0,100))); }, [portfolioAlerts]);
  useEffect(() => { localStorage.setItem("investpilot.portfolio.globalLower", portfolioGlobalLower); }, [portfolioGlobalLower]);
  useEffect(() => { localStorage.setItem("investpilot.portfolio.globalUpper", portfolioGlobalUpper); }, [portfolioGlobalUpper]);
  useEffect(() => { if (portfolioGlobalSide) localStorage.setItem("investpilot.portfolio.globalSide", portfolioGlobalSide); else localStorage.removeItem("investpilot.portfolio.globalSide"); }, [portfolioGlobalSide]);

  const addPortfolioPosition = () => {
    const product = catalog?.products.find(item => item.isin === portfolioDraft.isin);
    const quantity = Number(portfolioDraft.quantity);
    const lower = portfolioDraft.lower.trim() ? Number(portfolioDraft.lower) : null;
    const upper = portfolioDraft.upper.trim() ? Number(portfolioDraft.upper) : null;
    if (!product || !product.ticker) { setPortfolioError("Sélectionne un ETF du catalogue vérifié avec un ticker."); return; }
    if (!Number.isFinite(quantity) || quantity <= 0) { setPortfolioError("La quantité doit être strictement positive."); return; }
    if (lower !== null && (!Number.isFinite(lower) || lower <= 0)) { setPortfolioError("Le seuil bas doit être un prix positif."); return; }
    if (upper !== null && (!Number.isFinite(upper) || upper <= 0)) { setPortfolioError("Le seuil haut doit être un prix positif."); return; }
    if (lower !== null && upper !== null && lower >= upper) { setPortfolioError("Le seuil bas doit être inférieur au seuil haut."); return; }
    if (portfolioPositions.some(position => position.isin === product.isin)) { setPortfolioError("Cet ISIN est déjà présent dans le portefeuille."); return; }
    setPortfolioPositions(current => [...current, {
      id: product.isin + "-" + Date.now(), isin: product.isin, ticker: product.ticker,
      name: product.name, currency: product.currency || "Devise de part inconnue",
      marketCurrency: null, quoteBasis: null, quantity,
      lower, upper, lastQuote: null, lastQuoteDate: null, lastRetrievedAt: null, lastSide: null
    }]);
    // A changed portfolio composition starts a new global monitoring baseline.
    setPortfolioGlobalSide(null);
    setPortfolioDraft({ isin:"", quantity:"", lower:"", upper:"" });
    setPortfolioError(null);
  };

  const updatePortfolioThreshold = (isin: string, key: "lower" | "upper", raw: string) => {
    const value = raw.trim() ? Number(raw) : null;
    if (value !== null && (!Number.isFinite(value) || value <= 0)) return;
    setPortfolioPositions(current => current.map(position => {
      if (position.isin !== isin) return position;
      const next = { ...position, [key]: value };
      if (next.lower !== null && next.upper !== null && next.lower >= next.upper) return position;
      return { ...next, lastSide: null };
    }));
  };

  const refreshPortfolioQuotes = async () => {
    if (!portfolioPositions.length) { setPortfolioRefreshMessage("Ajoute d'abord une ligne au portefeuille."); return; }
    setPortfolioRefreshing(true);
    setPortfolioRefreshMessage(null);
    let checked = 0, updated = 0, failed = 0, newAlerts = 0;
    const nextPositions = [...portfolioPositions];
    const nextAlerts: PortfolioAlert[] = [];
    for (let index = 0; index < nextPositions.length; index++) {
      const position = nextPositions[index];
      const verified = catalog?.products.find(product => product.isin === position.isin && product.ticker === position.ticker);
      if (!verified) { failed++; continue; }
      try {
        const params = new URLSearchParams({ isin: position.isin, ticker: position.ticker });
        const response = await fetch("/api/market/history?" + params.toString(), { headers: { Accept:"application/json" } });
        const data = await response.json() as EuronextHistory;
        if (!response.ok || data.status !== "ok" || !data.points?.length) { failed++; continue; }
        const point = data.points[data.points.length - 1];
        const marketQuote = resolvePortfolioRawQuote(point.rawClose, data.currency);
        if (!marketQuote || !isFreshRawPortfolioQuote("raw_close", marketQuote.price, point.date)) { failed++; continue; }
        checked++;
        if (position.lastQuoteDate && point.date <= position.lastQuoteDate) continue;
        const quote = marketQuote.price;
        const evaluation = evaluateThresholdCrossing(quote, { lower:position.lower, upper:position.upper }, position.lastSide);
        const updatedPosition: PortfolioPosition = {
          ...position, lastQuote:quote, marketCurrency:marketQuote.currency, quoteBasis:"raw_close",
          lastQuoteDate:point.date, lastRetrievedAt:data.retrievedAt ?? new Date().toISOString(),
          lastSide:evaluation.currentSide
        };
        nextPositions[index] = updatedPosition;
        updated++;
        if (evaluation.crossed) {
          const threshold = evaluation.crossed === "lower" ? position.lower : position.upper;
          if (threshold !== null) {
            nextAlerts.unshift({
              id: position.isin + "-" + point.date + "-" + evaluation.crossed,
              isin:position.isin, name:position.name, side:evaluation.crossed,
              quote, threshold, currency:marketQuote.currency, quoteDate:point.date, detectedAt:new Date().toISOString()
            });
            newAlerts++;
          }
        }
      } catch { failed++; }
    }
    if (updated > 0 && nextPositions.length > 0) {
      const globalValue = resolveGlobalPortfolioValue(nextPositions);
      const lower = portfolioGlobalLower.trim() ? Number(portfolioGlobalLower) : null;
      const upper = portfolioGlobalUpper.trim() ? Number(portfolioGlobalUpper) : null;
      if (globalValue && (lower === null || (Number.isFinite(lower) && lower > 0))
        && (upper === null || (Number.isFinite(upper) && upper > 0))
        && (lower === null || upper === null || lower < upper)) {
        const total = globalValue.value;
        const globalEvaluation = evaluateThresholdCrossing(total, { lower, upper }, portfolioGlobalSide);
        setPortfolioGlobalSide(globalEvaluation.currentSide);
        if (globalEvaluation.crossed) {
          const threshold = globalEvaluation.crossed === "lower" ? lower : upper;
          if (threshold !== null) {
            nextAlerts.unshift({
              id: "GLOBAL-" + new Date().toISOString().slice(0,10) + "-" + globalEvaluation.crossed,
              isin:"GLOBAL", name:"Portefeuille global", side:globalEvaluation.crossed,
              quote:total, threshold, currency:"EUR", quoteDate:globalValue.quoteDate, detectedAt:new Date().toISOString()
            });
            newAlerts++;
          }
        }
      }
    }
    setPortfolioPositions(nextPositions);
    if (nextAlerts.length) setPortfolioAlerts(current => [...nextAlerts, ...current].slice(0,100));
    setPortfolioRefreshing(false);
    setPortfolioRefreshMessage(
      checked === 0
        ? "Aucune cotation récente et vérifiable. Les seuils n'ont pas été évalués."
        : updated === 0
          ? "Aucune nouvelle clôture depuis le dernier contrôle. Les seuils n'ont pas été réévalués."
          : updated + " nouvelle(s) clôture(s) brute(s) traitée(s), " + newAlerts + " franchissement(s) détecté(s)" + (failed ? ", " + failed + " ligne(s) indisponible(s)." : ".")
    );
  };

  const loadEuronext = async (items: AmundiCatalogProduct[]) => {
    const isins = [...new Set(items.map(item=>item.isin).filter(Boolean))];
    if (!isins.length) return;
    setEuronextLoading(true); setEuronextError(null);
    const collected: Record<string,EuronextTrade> = {};
    try {
      const response=await fetch("/api/market/euronext?isins="+encodeURIComponent(isins.join(",")),{headers:{Accept:"application/json"}});
      const data=await response.json() as EuronextResponse;
      if (!response.ok || data.status!=="ok") throw new Error(data.message||"Flux Euronext indisponible.");
      for (const trade of data.results??[]) collected[trade.isin]=trade;
      setEuronextRetrievedAt(data.retrievedAt??null);
      setEuronextTrades(collected);
    } catch(error) {
      setEuronextError(error instanceof Error?error.message:"Erreur de lecture Euronext.");
    } finally { setEuronextLoading(false); }
  };

  const loadEtfHistory = async (product: AmundiCatalogProduct, options: { archive?: boolean; forceRefresh?: boolean } = {}) => {
    setHistoryLoadingByIsin(current=>({...current,[product.isin]:true}));
    try {
      const verifiedHistoryProducts = [
        ...(catalog?.products ?? []),
        ...mapIssuerCatalogRecords([
          ...(bnpData?.products ?? []),
          ...(fortuneoData?.products ?? [])
        ])
      ];
      const verifiedListing = resolveVerifiedHistoryListing(product, verifiedHistoryProducts);
      if (!verifiedListing) {
        setHistoryByIsin(current=>({...current,[product.isin]:{
          status:"unsupported_verified_listing",
          message:"Aucune cotation exploitable n'a été rapprochée de cet ISIN dans les catalogues officiels chargés. Le ticker n'est pas déduit du nom ni d'une autre ligne."
        }}));
        return;
      }
      const params = new URLSearchParams(verifiedListing);
      if (options.archive === false) params.set("archive", "0");
      if (options.forceRefresh) params.set("refresh", "1");
      const response = await fetch("/api/market/history?"+params.toString(),{headers:{Accept:"application/json"}});
      const data = await response.json() as EuronextHistory;
      if (!response.ok && data.status!=="no_history") throw new Error(data.message||"Historique indisponible.");
      setHistoryByIsin(current=>({...current,[product.isin]:data}));
    } catch(error) {
      setHistoryByIsin(current=>({...current,[product.isin]:{status:"source_unavailable",message:error instanceof Error?error.message:"Erreur de lecture de l'historique."}}));
    } finally {
      historyAutoLoadedIsins.current.add(product.isin.toUpperCase());
      setHistoryLoadingByIsin(current=>({...current,[product.isin]:false}));
    }
  };
  const toggleEtfHistory = (product: AmundiCatalogProduct) => {
    if (historyOpenIsin===product.isin) { setHistoryOpenIsin(null); return; }
    setHistoryOpenIsin(product.isin);
    if (!historyByIsin[product.isin]) void loadEtfHistory(product);
  };
  const loadFcpeHistory = async (isin: string) => {
    setFcpeHistoryLoadingByIsin(current=>({...current,[isin]:true}));
    try {
      const response = await fetch("/api/fcpe/history?isin=" + encodeURIComponent(isin), { headers: { Accept: "application/json" } });
      const data = await response.json() as FcpeHistoryResponse;
      if (response.ok && data.status === "ok") {
        setFcpeHistoryOpenIsin(current => current ?? isin);
      }
      setFcpeHistoryByIsin(current => ({
        ...current,
        [isin]: response.ok ? data : { ...data, status: data.status || "source_unavailable" }
      }));
    } catch (error) {
      setFcpeHistoryByIsin(current => ({
        ...current,
        [isin]: { status: "source_unavailable", isin, message: error instanceof Error ? error.message : "Historique Amundi indisponible." }
      }));
    } finally {
      setFcpeHistoryLoadingByIsin(current=>({...current,[isin]:false}));
    }
  };

  useEffect(() => {
    if(page!=="epargne-salariale" || salaryAutoLoadStarted.current) return;
    salaryAutoLoadStarted.current=true;
    const queue=salarySeed.products.filter(fund=>!fcpeHistoryByIsin[fund.isin]);
    let nextIndex=0;
    const worker=async()=>{
      while(true){
        const fund=queue[nextIndex++];
        if(!fund) return;
        await loadFcpeHistory(fund.isin);
      }
    };
    void Promise.all(Array.from({length:Math.min(4,queue.length)},()=>worker()));
  },[page]);

  const loadEsmaReference = async (isin: string) => {
    if (esmaReferenceByIsin[isin] || esmaReferenceLoadingByIsin[isin]) return;
    setEsmaReferenceLoadingByIsin(current => ({ ...current, [isin]: true }));
    setEsmaReferenceErrorByIsin(current => {
      const next = { ...current };
      delete next[isin];
      return next;
    });
    try {
      const response = await fetch("/api/market/reference/esma?isin=" + encodeURIComponent(isin), { headers: { Accept: "application/json" } });
      const data = await response.json() as EsmaReferenceResponse;
      if (!response.ok || data.status !== "ok" || !Array.isArray(data.listings)) {
        throw new Error(data.message || "Référentiel ESMA indisponible ou incomplet pour cet ISIN.");
      }
      setEsmaReferenceByIsin(current => ({ ...current, [isin]: data }));
    } catch (error) {
      setEsmaReferenceErrorByIsin(current => ({
        ...current,
        [isin]: error instanceof Error ? error.message : "Erreur de lecture du registre ESMA."
      }));
    } finally {
      setEsmaReferenceLoadingByIsin(current => ({ ...current, [isin]: false }));
    }
  };
  const toggleEsmaReference = (isin: string) => {
    if (esmaReferenceOpenIsin === isin) {
      setEsmaReferenceOpenIsin(null);
      return;
    }
    setEsmaReferenceOpenIsin(isin);
    if (!esmaReferenceByIsin[isin] && !esmaReferenceLoadingByIsin[isin]) void loadEsmaReference(isin);
  };
  const loadCatalog = async () => {
    setLoading(true); setCatalogError(null);
    try {
      const response = await fetch("/api/catalog/amundi", { headers: { Accept: "application/json" } });
      const data = await response.json() as AmundiCatalogResponse;
      if (!response.ok || data.status !== "ok") throw new Error(data.status === "unparsed_source" ? "La page Amundi a changé de format. Aucune donnée n'a été importée." : "La source Amundi est momentanément indisponible.");
      setCatalog(data);
      await loadEuronext(data.products);
      void loadAmundiAvEvidence();
      void loadPeaEligibility();
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : "Erreur inconnue lors du chargement.");
    } finally { setLoading(false); }
  };
  const loadIssuerSource = async <T,>(issuer:"BNP Paribas"|"Fortuneo",path:string,setData:(data:IssuerResponse<T>)=>void,setLoading:(value:boolean)=>void,setError:(value:string|null)=>void) => {
    setLoading(true); setError(null);
    try {
      const response = await fetch(path,{headers:{Accept:"application/json"}});
      const data = await response.json() as IssuerResponse<T>;
      if (!response.ok || data.status !== "ok" || !Array.isArray(data.products)) throw new Error(data.notice || `Source publique ${issuer} indisponible ou format modifié.`);
      setData(data);
    } catch(error) {
      setError(error instanceof Error ? error.message : `Erreur de lecture du catalogue ${issuer}.`);
    } finally { setLoading(false); }
  };
  const loadBnpCatalog = () => loadIssuerSource<BnpRecord>("BNP Paribas","/api/catalog/bnp-paribas",setBnpData,setBnpLoading,setBnpError);
  const loadFortuneoCatalog = () => loadIssuerSource<FortuneoRecord>("Fortuneo","/api/catalog/fortuneo",setFortuneoData,setFortuneoLoading,setFortuneoError);
  const loadAmundiAvEvidence = async () => {
    try {
      const response=await fetch("/api/catalog/amundi-av",{headers:{Accept:"application/json"}});
      const data=await response.json() as {status:string;contractCounts?:Record<string,number>;completeness?:string;failedPageCount?:number;paginationTruncated?:boolean};
      if(!response.ok||data.status!=="ok"||!data.contractCounts)throw new Error("Preuve AV Amundi indisponible.");
      setAmundiAvContractCounts(data.contractCounts);
      const complete=data.completeness==="source_pages_fetched"&&data.failedPageCount===0&&!data.paginationTruncated;
      setAmundiAvEvidenceComplete(complete);
      setAmundiAvEvidenceStatus(complete?"source émetteur récupérée (pagination complète)":"source émetteur partielle");
    } catch { setAmundiAvEvidenceComplete(false); setAmundiAvEvidenceStatus("indisponible"); }
  };
  const loadPeaEligibility = async () => {
    try {
      const response=await fetch("/api/catalog/amundi-pea",{headers:{Accept:"application/json"}});
      const data=await response.json() as {status:string;isins?:string[];completeness?:string;failedPageCount?:number;paginationTruncated?:boolean};
      if(!response.ok||data.status!=="ok"||!Array.isArray(data.isins))throw new Error("Référentiel PEA Amundi indisponible.");
      setVerifiedPeaIsins(new Set(data.isins.map(isin=>isin.toUpperCase())));
      const complete=data.completeness==="source_pages_fetched"&&data.failedPageCount===0&&!data.paginationTruncated;
      setPeaEvidenceComplete(complete);
      setPeaEvidenceStatus(complete?"source officielle Amundi récupérée (pagination complète)":"source PEA partielle");
    } catch { setPeaEvidenceComplete(false); setPeaEvidenceStatus("indisponible"); }
  };
  const loadAssuranceHistory = async (slug:string) => {
    if (assuranceHistoryLoadingBySlug[slug]) return;
    setAssuranceHistoryLoadingBySlug(current=>({...current,[slug]:true}));
    setAssuranceHistoryErrorBySlug(current=>{const next={...current};delete next[slug];return next;});
    try {
      const response=await fetch("/api/assurance-vie/history?slug="+encodeURIComponent(slug),{headers:{Accept:"application/json"},cache:"no-store"});
      const data=await response.json() as AssuranceHistoryResponse;
      if (!response.ok || data.status!=="ok" || !Array.isArray(data.observations)) {
        throw new Error(data.message??"Historique D1 indisponible.");
      }
      setAssuranceHistoryBySlug(current=>({...current,[slug]:data}));
    } catch(error) {
      // Only successful responses are cached: a temporary D1 outage must remain retryable.
      setAssuranceHistoryBySlug(current=>{const next={...current};delete next[slug];return next;});
      setAssuranceHistoryErrorBySlug(current=>({...current,[slug]:error instanceof Error?error.message:"Historique D1 indisponible."}));
    } finally {
      setAssuranceHistoryLoadingBySlug(current=>({...current,[slug]:false}));
    }
  };
  const toggleAssuranceHistory = (slug:string) => {
    if (assuranceHistorySlug===slug) { setAssuranceHistorySlug(null); return; }
    setAssuranceHistorySlug(slug);
    if (assuranceHistoryBySlug[slug]?.status!=="ok") void loadAssuranceHistory(slug);
  };
  const loadAssuranceVie = async () => {
    setAssuranceLoading(true); setAssuranceError(null);
    try {
      const response = await fetch("/api/assurance-vie/contracts", {headers:{Accept:"application/json"}});
      const data = await response.json() as AssuranceResponse;
      if (!response.ok || data.status !== "ok" || !data.contracts?.length) throw new Error(data.message || "Jeux de données assurance-vie indisponibles.");
      setAssuranceData(data);
    } catch(error) {
      setAssuranceError(error instanceof Error ? error.message : "Erreur de lecture des données assurance-vie.");
    } finally { setAssuranceLoading(false); }
  };
  const refreshAll = async () => {
    if (refreshing) return;
    setRefreshing(true);
    historyAutoLoadedIsins.current.clear();
    setHistoryByIsin({});
    try {
      await Promise.all([loadFx(), loadCatalog(), loadAssuranceVie(), loadBnpCatalog(), loadFortuneoCatalog(), loadAmundiAvEvidence(), loadPeaEligibility()]);
      setLastRefreshAt(new Date().toISOString());
      setHistoryAutoLoadGeneration(value=>value+1);
    } finally { setRefreshing(false); }
  };
  useEffect(() => {
    if (page === "overview" || page === "etfs") {
      if (catalog === null && !loading && !catalogError) void loadCatalog();
      if (!bnpData && !bnpLoading && !bnpError) void loadBnpCatalog();
      if (!fortuneoData && !fortuneoLoading && !fortuneoError) void loadFortuneoCatalog();
    }
    if (page === "assurance" && assuranceData === null && !assuranceLoading && !assuranceError) void loadAssuranceVie();
  }, [page]);

  const filteredAssuranceContracts = useMemo(() => (assuranceData?.contracts ?? [])
    .filter(contract => [contract.name, contract.insurer, contract.distributor, contract.slug].some(value => value?.toLocaleLowerCase("fr-FR").includes(assuranceSearch.trim().toLocaleLowerCase("fr-FR"))))
    .sort((left, right) => {
      const leftValue = left.euroPerformance?.[assuranceSortPeriod]?.annualizedPct ?? null;
      const rightValue = right.euroPerformance?.[assuranceSortPeriod]?.annualizedPct ?? null;
      if (leftValue === null && rightValue === null) return left.name.localeCompare(right.name, "fr");
      if (leftValue === null) return 1;
      if (rightValue === null) return -1;
      return rightValue - leftValue;
    }), [assuranceData, assuranceSearch, assuranceSortPeriod]);

  const products = useMemo(() => {
    const official = catalog?.products ?? [];
    const officialIsins = new Set(official.map(product => product.isin.toUpperCase()));
    return [...official, ...manualProducts.filter(product => !officialIsins.has(product.isin.toUpperCase()))];
  }, [catalog?.products, manualProducts]);
  const issuerProducts = useMemo(() => [
    ...products,
    ...mapIssuerCatalogRecords(bnpData?.products ?? []),
    ...mapIssuerCatalogRecords(fortuneoData?.products ?? [])
  ], [products,bnpData,fortuneoData]);
  const issuerScopedProducts = useMemo(() => issuerFilter === "Tous"
    ? issuerProducts
    : issuerProducts.filter(product => (product.issuer ?? "Amundi") === issuerFilter),
    [issuerProducts,issuerFilter]);
  const documentedAvIsins = useMemo(() => new Set([
    ...getDocumentedAvIsins(assuranceVieSeed),
    ...Object.keys(amundiAvContractCounts).map(isin=>isin.toUpperCase()),
    ...(fortuneoData?.products ?? []).map(product=>product.isin.toUpperCase())
  ]), [amundiAvContractCounts, fortuneoData]);
  // Compteurs d'éligibilité calculés sur les ISIN distincts du périmètre émetteur affiché.
  const assuranceVieEligibleCount = useMemo(() => new Set(
    issuerScopedProducts.filter(product => documentedAvIsins.has(product.isin.toUpperCase())).map(product => product.isin.toUpperCase())
  ).size, [issuerScopedProducts, documentedAvIsins]);
  const peaEligibleCount = useMemo(() => new Set(
    issuerScopedProducts.filter(product => (product.issuer ?? "Amundi") === "Amundi" && verifiedPeaIsins.has(product.isin.toUpperCase())).map(product => product.isin.toUpperCase())
  ).size, [issuerScopedProducts, verifiedPeaIsins]);
  const ctoOnlyCount = useMemo(() => new Set(
    issuerScopedProducts.filter(product => isCtoOnlyEtf(product.isin, product.issuer ?? "Amundi", documentedAvIsins, verifiedPeaIsins, amundiAvEvidenceComplete, peaEvidenceComplete)).map(product => product.isin.toUpperCase())
  ).size, [issuerScopedProducts, documentedAvIsins, verifiedPeaIsins, amundiAvEvidenceComplete, peaEvidenceComplete]);
  const filtered = useMemo(() => issuerScopedProducts.filter(p => {
    const matchesVenue = filters.venue === "Toutes"
      || (p.listings?.some(listing => (listing.exchangePlace || exchangeFromTicker(listing.ticker)) === filters.venue)
        ?? (p.exchangePlace === filters.venue || exchangeFromTicker(p.ticker) === filters.venue));
    const inAv = documentedAvIsins.has(p.isin.toUpperCase());
    const inPea = (p.issuer ?? "Amundi") === "Amundi" && verifiedPeaIsins.has(p.isin.toUpperCase());
    const ctoOnly = isCtoOnlyEtf(p.isin, p.issuer ?? "Amundi", documentedAvIsins, verifiedPeaIsins, amundiAvEvidenceComplete, peaEvidenceComplete);
    const eligible = eligibilityFilter === "all" || (eligibilityFilter === "assurance-vie" && inAv)
      || (eligibilityFilter === "pea" && inPea) || (eligibilityFilter === "both" && inAv && inPea)
      || (eligibilityFilter === "cto-only" && ctoOnly);
    const srriValue = getCatalogSrriValue(p.srri);
    const matchesSrri = srriFilter === "Toutes"
      || (srriFilter === "Non disponible" ? srriValue === null : srriValue === Number(srriFilter));
    const matchesTer = matchesPublishedPercentRange(p.ongoingCharges, { min: terMin, max: terMax });
    const matchesPerformance = matchesPublishedPercentRange(p[performancePeriod], { min: performanceMin, max: performanceMax });
    return eligible && matchesSrri && matchesTer && matchesPerformance && matchesAmundiSearch(p, search)
      && matchesAmundiFilters(p, { ...filters, venue: "Toutes" }, exchangeFromTicker(p.ticker))
      && matchesVenue;
  }), [issuerScopedProducts, search, filters, srriFilter, eligibilityFilter, documentedAvIsins, verifiedPeaIsins, amundiAvEvidenceComplete, peaEvidenceComplete, terMin, terMax, performancePeriod, performanceMin, performanceMax]);
  const calculatedPerformance = (product: AmundiCatalogProduct, period: EtfPerformanceSort): number | null => {
    const returns = historyByIsin[product.isin.toUpperCase()]?.trailingReturns;
    const calculated = period === "performance1y" ? returns?.oneYear
      : period === "performance3y" ? returns?.threeYears
      : period === "performance5y" ? returns?.fiveYears : returns?.tenYears;
    const official = period === "performance1y" ? product.performance1y
      : period === "performance3y" ? product.performance3y
      : period === "performance5y" ? product.performance5y : product.performance10y;
    return resolveEtfPerformanceDisplay(official, calculated?.returnPct).value;
  };
  const sortedFiltered = useMemo(() => [...filtered].sort((a,b) => {
    if (riskSort === "srriAsc" || riskSort === "srriDesc") {
      const avRisk = getCatalogSrriValue(a.srri);
      const bvRisk = getCatalogSrriValue(b.srri);
      if (avRisk === null && bvRisk === null) return a.name.localeCompare(b.name, "fr");
      if (avRisk === null) return 1;
      if (bvRisk === null) return -1;
      return riskSort === "srriAsc" ? avRisk - bvRisk : bvRisk - avRisk;
    }
    if (performanceSort === "none") return a.name.localeCompare(b.name, "fr");
    const av = calculatedPerformance(a, performanceSort);
    const bv = calculatedPerformance(b, performanceSort);
    if (av === null && bv === null) return a.name.localeCompare(b.name, "fr");
    if (av === null) return 1;
    if (bv === null) return -1;
    return bv - av;
  }), [filtered, performanceSort, riskSort, historyByIsin]);
  const overviewPerformanceValue = (product: AmundiCatalogProduct, period: EtfPerformanceSort) => {
    const calculated = calculatedPerformance(product, period);
    const official = period === "performance1y" ? product.performance1y
      : period === "performance3y" ? product.performance3y
      : period === "performance5y" ? product.performance5y : product.performance10y;
    return resolveEtfPerformanceDisplay(official, calculated).value;
  };
  const overviewSortedProducts = useMemo(() => [...issuerProducts].sort((a,b) => {
    const av = overviewPerformanceValue(a, overviewPerformanceSort);
    const bv = overviewPerformanceValue(b, overviewPerformanceSort);
    if (av === null && bv === null) return a.name.localeCompare(b.name, "fr");
    if (av === null) return 1;
    if (bv === null) return -1;
    return bv - av;
  }), [issuerProducts, overviewPerformanceSort, historyByIsin]);
  useEffect(() => {
    if (page !== "overview" && page !== "etfs") return;
    if (!catalog && !catalogError) return;
    const sourcesSettled = (bnpData !== null || bnpError !== null)
      && (fortuneoData !== null || fortuneoError !== null);
    if (!sourcesSettled) return;
    if (historyAutoLoadGenerationRef.current !== historyAutoLoadGeneration) {
      historyAutoLoadGenerationRef.current = historyAutoLoadGeneration;
      historyAutoLoadedIsins.current.clear();
    }
    const uniqueProducts = [...new Map(issuerProducts.map(product => [product.isin.toUpperCase(), product])).values()];
    let cancelled = false;
    let nextIndex = 0;
    const worker = async () => {
      while (!cancelled) {
        const product = uniqueProducts[nextIndex++];
        if (!product) return;
        const isin = product.isin.toUpperCase();
        if (historyAutoLoadedIsins.current.has(isin)) continue;
        historyAutoLoadedIsins.current.add(isin);
        await loadEtfHistory(product, { archive: false, forceRefresh: historyAutoLoadGeneration > 0 });
      }
    };
    void Promise.all(Array.from({ length: Math.min(3, uniqueProducts.length) }, () => worker()));
    return () => { cancelled = true; };
  }, [page, catalog, catalogError, bnpData, bnpError, fortuneoData, fortuneoError, issuerProducts, historyAutoLoadGeneration]);
  const firstFilteredIndexByIsin = useMemo(() => {
    const indices = new Map<string, number>();
    sortedFiltered.forEach((product, index) => {
      if (!indices.has(product.isin)) indices.set(product.isin, index);
    });
    return indices;
  }, [sortedFiltered]);
  const groups = useMemo(() => groupProducts(sortedFiltered), [sortedFiltered]);
  const visibleGroups = groups;
  const visibleEtfs = sortedFiltered;
  const resultCount = grouped ? groups.length : sortedFiltered.length;
  const visibleResultCount = resultCount;
  const issuerCatalogLoading = issuerFilter === "Fortuneo" ? fortuneoLoading
    : issuerFilter === "BNP Paribas" ? bnpLoading
      : issuerFilter === "Amundi" ? loading
        : issuerFilter === "Tous" ? loading || bnpLoading || fortuneoLoading
          : false;
  const currencies = unique(issuerScopedProducts.map(p=>p.currency));
  const venues = unique(issuerScopedProducts.flatMap(p => p.listings?.length
    ? p.listings.map(listing => listing.exchangePlace || exchangeFromTicker(listing.ticker))
    : [p.exchangePlace || exchangeFromTicker(p.ticker)]));
  const sfdrs = unique(issuerScopedProducts.map(p=>p.sfdr));
  const exposures = unique(issuerScopedProducts.map(p=>p.exposure));

  const addManualProduct = () => {
    const isin = manualDraft.isin.trim().toUpperCase();
    const name = manualDraft.name.trim();
    const nav = manualDraft.nav.trim();
    const navDate = manualDraft.navDate.trim();
    const source = manualDraft.manualSource.trim();
    if (!name || !/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) {
      setManualError("Renseigne un nom et un ISIN valide de 12 caractères.");
      return;
    }
    if (issuerProducts.some(product => product.isin.toUpperCase() === isin)) {
      setManualError("Cet ISIN existe déjà dans le catalogue ou dans tes ajouts manuels.");
      return;
    }
    if (nav && (!navDate || !source)) {
      setManualError("Pour saisir une VL, indique obligatoirement sa date et l'URL de sa source.");
      return;
    }
    if (nav && !/^\d{2}\/\d{2}\/\d{4}$/.test(navDate)) {
      setManualError("La date de la VL doit être au format JJ/MM/AAAA.");
      return;
    }
    if (nav && (() => { try { const url = new URL(source); return url.protocol !== "https:" && url.protocol !== "http:"; } catch { return true; } })()) {
      setManualError("L'URL de la source de la VL doit être valide.");
      return;
    }
    if (nav && (!Number.isFinite(Number(nav.replace(",", "."))) || Number(nav.replace(",", ".")) <= 0)) {
      setManualError("La valeur liquidative doit être un nombre positif.");
      return;
    }
    const product: AmundiCatalogProduct = {
      name, isin, ticker: manualDraft.ticker.trim(), wkn: manualDraft.wkn.trim(),
      currency: manualDraft.currency.trim().toUpperCase() || "EUR",
      exposure: manualDraft.exposure.trim() || null, sfdr: manualDraft.sfdr.trim() || null,
      ongoingCharges: manualDraft.ongoingCharges.trim() || null,
      assetsUnderManagement: null, nav: nav ? nav.replace(",", ".") : null,
      navDate: navDate || null, performanceYtd: null, performance1y: null,
      performance3y: null, performance5y: null, performance10y: null, srri: null,
      sourceUrl: source || "Saisie manuelle", sourceType: "manual",
      manualSource: source || null, manualAddedAt: new Date().toISOString()
    };
    setManualProducts(current => [...current, product]);
    setManualDraft({ name:"", isin:"", ticker:"", wkn:"", currency:"EUR", exposure:"", sfdr:"", ongoingCharges:"", nav:"", navDate:"", manualSource:"" });
    setManualError(null);
    setShowManualForm(false);
    void loadEuronext([product]);
  };
  const removeManualProduct = (isin: string) => setManualProducts(current => current.filter(product => product.isin !== isin));
  const resetFilters = () => { setSearch(""); setFilters(emptyFilters); setSrriFilter("Toutes"); setTerMin(""); setTerMax(""); setPerformanceMin(""); setPerformanceMax(""); setPerformancePeriod("performance5y"); };
  const hasFilters = search.length > 0 || srriFilter !== "Toutes" || Boolean(terMin || terMax || performanceMin || performanceMax) || Object.values(filters).some(v=>v!=="Toutes");
  const saveCurrentSearch = () => {
    const name = window.prompt("Nom de cette recherche");
    if (!name?.trim()) return;
    const state = {terMin,terMax,performancePeriod,performanceMin,performanceMax,currency:filters.currency,venue:filters.venue,sfdr:filters.sfdr,exposure:filters.exposure,issuerFilter,srriFilter,eligibilityFilter,search};
    const next = [...savedSearches.filter(item=>item.name!==name.trim()),{name:name.trim(),state}];
    setSavedSearches(next);
    localStorage.setItem("investpilot.etfSearches",JSON.stringify(next));
  };
  const restoreSearch = (name:string) => {
    const item=savedSearches.find(entry=>entry.name===name); if(!item)return;
    const state=item.state;
    setTerMin(state.terMin);setTerMax(state.terMax);setPerformancePeriod(state.performancePeriod);
    setPerformanceMin(state.performanceMin);setPerformanceMax(state.performanceMax);
    setFilters({currency:state.currency,venue:state.venue,sfdr:state.sfdr,exposure:state.exposure});
    setIssuerFilter(state.issuerFilter ?? "Tous");setSrriFilter(state.srriFilter);setEligibilityFilter(state.eligibilityFilter);setSearch(state.search);
  };
  const deleteSavedSearch = (name:string) => {
    const next=savedSearches.filter(item=>item.name!==name);setSavedSearches(next);
    localStorage.setItem("investpilot.etfSearches",JSON.stringify(next));
  };
  const nav = [
    { id: "overview" as const, label: "Vue d'ensemble", icon: ChartNoAxesCombined },
    { id: "etfs" as const, label: "Catalogue ETF", icon: Layers3 },
    { id: "epargne-salariale" as const, label: "Épargne salariale", icon: BriefcaseBusiness },
    { id: "assurance" as const, label: "Assurance-vie", icon: ShieldCheck },
    { id: "portfolio" as const, label: "Portefeuille", icon: Wallet },
    { id: "sources" as const, label: "Sources & données", icon: Database },
  ];

  const todayLabel = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const appVersion = APP_VERSION;

  const salaryAssetClasses = useMemo(() => [...new Set(salarySeed.products.map(fund => fund.assetClass || "Non renseigné"))].sort((a,b)=>a.localeCompare(b,"fr")), []);
  const filteredSalaryFunds = useMemo(() => salarySeed.products.filter(fund => {
    const query = salarySearch.trim().toLocaleLowerCase("fr");
    const text = [fund.name,fund.isin,fund.assetClass,fund.shareClass,fund.amfCode].filter(Boolean).join(" ").toLocaleLowerCase("fr");
    const riskMatches = salaryRiskFilter === "Tous" || String(fund.riskLevel ?? "") === salaryRiskFilter;
    const solidarityMatches = salarySolidarityFilter === "Tous" || (salarySolidarityFilter === "Oui" && fund.solidarity === true) || (salarySolidarityFilter === "Non" && fund.solidarity === false) || (salarySolidarityFilter === "Non renseigné" && fund.solidarity == null);
    return (!query || text.includes(query)) && (salaryAssetFilter === "Toutes" || (fund.assetClass || "Non renseigné") === salaryAssetFilter) && riskMatches && solidarityMatches;
  }), [salarySearch,salaryAssetFilter,salaryRiskFilter,salarySolidarityFilter]);
  const salaryAssetBreakdown = useMemo(() => {const counts=new Map<string,number>();for(const fund of salarySeed.products){const key=fund.assetClass||"Non renseigné";counts.set(key,(counts.get(key)??0)+1);}return [...counts.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"fr"));}, []);
  const salaryKnownRiskCount = salarySeed.products.filter(fund => fund.riskLevel != null).length;
  const salarySolidarityKnownCount = salarySeed.products.filter(fund => fund.solidarity != null).length;
  const salarySolidarityCount = salarySeed.products.filter(fund => fund.solidarity === true).length;
  const salaryLoadedHistoryCount = Object.values(fcpeHistoryByIsin).filter(history => history.status === "ok").length;
  const salaryFreshHistoryCount = Object.values(fcpeHistoryByIsin).filter(history => history.status === "ok" && history.freshness === "fresh").length;
  const salaryStaleHistoryCount = Object.values(fcpeHistoryByIsin).filter(history => history.status === "ok" && history.freshness === "stale").length;

  return <main className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e=>{e.preventDefault();window.location.hash="overview";setPage("overview");}}><span className="brand-mark">I</span><span>invest<span className="brand-light">pilot</span></span></a>
      <div className="workspace-label">ESPACE PERSONNEL</div>
      <nav>{nav.map(({id,label,icon:Icon})=><button key={id} className={`nav-item ${page===id?"active":""}`} onClick={()=>{window.location.hash=id;setPage(id);}}><Icon size={18}/>{label}</button>)}</nav>
      <div className="sidebar-bottom"><div className="integrity"><ShieldCheck size={17}/><span>Mode factuel activé</span></div><p>Les données non vérifiées ne sont jamais présentées comme des faits.</p><span className="version">VERSION {APP_VERSION}</span></div>
    </aside>
    <section className="main-content">
      <header className="topbar"><div><span className="eyebrow">{page==="etfs"?"UNIVERS D'INVESTISSEMENT":page==="epargne-salariale"?"PEE · PER COLLECTIF · FCPE":page==="assurance"?"COMPARATEUR DE CONTRATS":page==="portfolio"?"SUIVI PERSONNEL":page==="sources"?"TRAÇABILITÉ":"TABLEAU DE BORD"}</span><h1>{page==="etfs"?(issuerFilter==="Tous"?"Catalogue ETF multi-émetteurs":`Catalogue des ETF ${issuerFilter}`):page==="epargne-salariale"?"Catalogue de l’épargne salariale":page==="assurance"?"Comparer les assurances-vie":page==="portfolio"?"Votre portefeuille":page==="sources"?"Sources & qualité des données":"Décider sur des faits."}</h1><div className="page-meta"><span>{todayLabel}</span><span className="meta-separator">·</span><span>InvestPilot v{appVersion}</span></div></div><div className="topbar-right"><button className="secondary-button" onClick={()=>void refreshAll()} disabled={refreshing} title="Actualiser toutes les sources disponibles"><RefreshCw size={15} className={refreshing?"spin":""}/>{refreshing?"Actualisation…":"Actualiser les données"}</button><span className="status-dot"/>{refreshing?"Synchronisation en cours":lastRefreshAt?`Actualisé à ${new Date(lastRefreshAt).toLocaleTimeString("fr-FR")}`:catalog?"Catalogue source accessible":"Sources en attente"}<span className="avatar">P</span></div></header>

      {page==="overview"&&<>
        <section className="intro"><div><div className="eyebrow pale">VOTRE COCKPIT D'INVESTISSEMENT</div><h2>Moins d'intuition.<br/><em>Plus de preuves.</em></h2><p>Comparer, comprendre et arbitrer à partir de données vérifiables — jamais à partir de chiffres inventés.</p></div><div className="intro-stamp"><BadgeCheck size={18}/><span>Engagement<br/><strong>zéro donnée inventée</strong></span></div></section>
        <section className="section-heading"><div><span className="eyebrow">SITUATION ACTUELLE</span><h2>Vos indicateurs</h2></div><span className="muted small">En attente de connexion aux sources</span></section>
        <div className="metric-grid"><article className="metric-card"><div className="metric-label">Portefeuille analysé <Wallet size={17}/></div><div className="metric-value">—</div><div className="metric-note">Aucune donnée importée</div></article><article className="metric-card"><div className="metric-label">ETF Amundi <FileSpreadsheet size={17}/></div><div className="metric-value">{catalog?.sourceTotal ?? "—"}</div><div className="metric-note">Catalogue officiel à synchroniser</div></article><article className="metric-card"><div className="metric-label">Dernière actualisation <Activity size={17}/></div><div className="metric-value">—</div><div className="metric-note">Pas de flux de marché connecté</div></article><article className="metric-card"><div className="metric-label">Alertes de fiabilité <CircleAlert size={17}/></div><div className="metric-value">—</div><div className="metric-note">Contrôles en cours de construction</div></article></div>
        <section className="fx-section dashboard-etf-summary-section">
          <div className="section-heading">
            <div><span className="eyebrow">SÉLECTION ETF</span><h2>Performances et historique disponible</h2><p className="muted small">Priorité aux performances officielles publiées par l’émetteur ; les calculs InvestPilot sur historiques vérifiés complètent les périodes absentes. Vert : émetteur ; orange : calcul InvestPilot ; gris : donnée indisponible.</p></div>
            <label className="filter-control sort-control"><span>Meilleure performance</span><select aria-label="Classer la vue d’ensemble par meilleure performance" value={overviewPerformanceSort} onChange={e=>setOverviewPerformanceSort(e.target.value as "performance1y" | "performance3y" | "performance5y" | "performance10y")}><option value="performance1y">Sur 1 an</option><option value="performance3y">Sur 3 ans</option><option value="performance5y">Sur 5 ans</option><option value="performance10y">Sur 10 ans</option></select></label><button className="secondary-button" type="button" onClick={()=>{window.location.hash="etfs";setPage("etfs");}}>Voir le catalogue complet</button>
          </div>
          {!issuerProducts.length&&!loading?<div className="history-empty">Aucun catalogue émetteur disponible pour le moment.</div>:null}
          {loading&&!catalog?<div className="history-empty">Chargement du catalogue ETF…</div>:null}
          {issuerProducts.length>0&&<div className="dashboard-etf-summary-scroll"><div className="dashboard-etf-summary-table">
            <div className="dashboard-etf-summary-head"><span>ETF / PREMIÈRE OBSERVATION</span><span>1 AN</span><span>3 ANS</span><span>5 ANS</span><span>10 ANS</span><span>RISQUE</span><span>SOURCE</span></div>
            {overviewSortedProducts.map(product=>{
              const history=historyByIsin[product.isin];
              const sinceFirst=history?.points?.length?calculateSinceLaunchReturn(history.points):null;
              const isLoading=Boolean(historyLoadingByIsin[product.isin]);
              const calculated=history?.trailingReturns;
              const periods=[
                resolveEtfPerformanceDisplay(product.performance1y,calculated?.oneYear?.returnPct),
                resolveEtfPerformanceDisplay(product.performance3y,calculated?.threeYears?.returnPct),
                resolveEtfPerformanceDisplay(product.performance5y,calculated?.fiveYears?.returnPct),
                resolveEtfPerformanceDisplay(product.performance10y,calculated?.tenYears?.returnPct)
              ];
              return <div className="dashboard-etf-summary-row" key={product.isin+"-"+product.ticker}>
                <span className="dashboard-etf-summary-name"><strong>{product.name}</strong><small>ISIN : {product.isin} · {product.ticker||"Cotation non publiée"} · {product.issuer??"Amundi"}</small>
                  <small className="dashboard-etf-first-observation"><b>Depuis 1ère observation disponible :</b> {sinceFirst?<>{new Date(sinceFirst.startDate+"T00:00:00Z").toLocaleDateString("fr-FR",{timeZone:"UTC"})} · <span className={performanceSignClass(sinceFirst.returnPct)}>{sinceFirst.returnPct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} %</span>{" (calcul InvestPilot · "}{history?.adjusted?"cours ajustés par la source":"cours bruts, distributions non intégrées"}{")"}</>:history?.points?.length?"Historique insuffisant pour calculer une performance":history?"Historique inexploitable":"Historique non chargé"}</small>
                  {!sinceFirst&&<button className="history-toggle text-button" type="button" disabled={Object.values(historyLoadingByIsin).some(Boolean)} onClick={()=>void loadEtfHistory(product)}>{isLoading?"Chargement de l’historique…":"Charger l’historique"}</button>}
                </span>
                {periods.map((item,index)=>{
                  const available=item.value!==null;
                  const sourceClass=item.source==="issuer"?"dashboard-etf-summary-official":item.source==="calculated"?"dashboard-etf-summary-calculated":"dashboard-etf-summary-unavailable";
                  return <span className={`${sourceClass} ${available?performanceSignClass(item.value!):""}`} key={index}>
                    {available?item.value!.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" %":"—"}
                    {available?<small className="dashboard-etf-summary-cell-source">{item.source==="issuer"?"Émetteur":"InvestPilot"}</small>:null}
                  </span>;
                })}
                <span className="dashboard-etf-summary-risk">{product.srri&&/^[1-7]$/.test(String(product.srri))?<><strong>{product.srri} / 7</strong><small>SRRI officiel · source émetteur</small></>:"Non disponible"}</span>
                <span className="dashboard-etf-summary-source">{periods.some(item=>item.source==="issuer")?"Émetteur + calculs":periods.some(item=>item.source==="calculated")?"Calcul InvestPilot":"Indisponible"}</span>
              </div>;
            })}
          </div></div>}
        </section>
        <section className="fx-section dashboard-history-section">
          <div className="section-heading"><div><span className="eyebrow">MARCHÉS · HISTORIQUES</span><h2>Un graphique par ETF</h2><p className="muted small">Chaque historique est préchargé automatiquement après synchronisation des catalogues, avec une concurrence limitée. Les quatre rendements sont calculés sur la même série vérifiée ; aucune valeur manquante n'est inventée ou interpolée.</p></div></div>
          {!issuerProducts.length&&!loading?<div className="history-empty">Aucun catalogue émetteur disponible pour le moment.</div>:null}
          {loading&&!catalog?<div className="history-empty">Chargement du catalogue ETF…</div>:null}
          {issuerProducts.length>0&&<div className="dashboard-etf-chart-list">
            {(overviewSortedProducts).map(product=>{
              const history=historyByIsin[product.isin];
              const isLoading=Boolean(historyLoadingByIsin[product.isin]);
              const period=dashboardHistoryPeriods[product.isin]??"year";
              return <article className="dashboard-etf-chart-card" key={product.isin}>
                <div className="dashboard-etf-chart-title"><div><strong>{product.name}</strong><small>ISIN : {product.isin} · {product.ticker?`Ticker : ${product.ticker}`:"Cotation non publiée"} · {product.issuer??"Amundi"} · {product.currency??"Devise non renseignée"}</small><div className="dashboard-etf-returns" aria-label="Performances officielles et calculées"><span className="dashboard-etf-returns-legend"><span className="is-official">Vert · Émetteur vérifié</span><span className="is-calculated">Orange · Calcul InvestPilot</span><span className="is-unavailable">Gris · Indisponible</span></span>{([{label:"1 an",value:history?.trailingReturns?.oneYear,officialValue:product.performance1y},{label:"3 ans",value:history?.trailingReturns?.threeYears,officialValue:product.performance3y},{label:"5 ans",value:history?.trailingReturns?.fiveYears,officialValue:product.performance5y},{label:"10 ans",value:history?.trailingReturns?.tenYears,officialValue:product.performance10y}] as const).map(item=><span className="dashboard-etf-return" key={item.label}><small>{item.label}</small><span className="dashboard-etf-return-values"><span className={`dashboard-etf-return-source is-official${item.officialValue?"":" is-unavailable"} ${performanceSignClass(parsePerformance(item.officialValue))}`}><small>Émetteur</small><strong>{item.officialValue??"—"}</strong></span><span className={`dashboard-etf-return-source is-calculated${item.value?"":" is-unavailable"} ${performanceSignClass(item.value?.returnPct)}`}><small>InvestPilot</small><strong>{item.value?`${item.value.returnPct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} %`:"—"}</strong></span></span></span>)}{(()=>{const sinceLaunch=history?.points?.length?calculateSinceLaunchReturn(history.points):null;return <span className="dashboard-etf-return dashboard-etf-return-since-launch"><small>Depuis 1ère observation disponible</small><span className={`dashboard-etf-return-source is-calculated${sinceLaunch?"":" is-unavailable"} ${performanceSignClass(sinceLaunch?.returnPct)}`}><strong>{sinceLaunch?`${sinceLaunch.returnPct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} %`:"—"}</strong><small>{sinceLaunch?`${sinceLaunch.startDate} → ${sinceLaunch.endDate} · ${history?.currency??"devise non renseignée"} · ${history?.adjusted?"cours ajustés":"cours bruts, hors distributions"}`:"Charger l’historique pour vérifier"}</small></span></span>;})()}</div>{history?.trailingReturns&&<small className="dashboard-etf-returns-date">Période mesurée jusqu’au {history.trailingReturns.oneYear?.endDate??history.trailingReturns.threeYears?.endDate??history.trailingReturns.fiveYears?.endDate??history.trailingReturns.tenYears?.endDate??"—"} · {history.adjusted?"cours ajustés par la source":"cours bruts : dividendes et distributions non intégrés"}</small>}</div><button className="secondary-button" type="button" disabled={isLoading||Boolean(history?.points?.length)||!product.ticker} onClick={()=>void loadEtfHistory(product)}>{isLoading?<><RefreshCw size={14} className="spin"/> Chargement…</>:history?.points?.length?"Historique chargé":!product.ticker||history?.status==="unsupported_verified_listing"?"Cotation non vérifiée":"Charger le graphique"}</button></div>
                {history?.points?.length?<MarketHistoryChart title={product.name} history={history} period={period} onPeriodChange={next=>setDashboardHistoryPeriods(current=>({...current,[product.isin]:next}))} officialPerformances={{oneYear:product.performance1y,threeYears:product.performance3y,fiveYears:product.performance5y,tenYears:product.performance10y}}/>:history?<div className="history-empty">{history.message??"Aucun historique exploitable pour cette cotation."}</div>:<div className="dashboard-etf-chart-placeholder">Graphique indépendant de cet ETF · historique non encore chargé</div>}
              </article>;
            })}
          </div>}
          {catalog&&issuerProducts.filter(product=>Boolean(product.ticker)).length===0?<div className="history-empty">Aucun ETF ne dispose actuellement d’une cotation vérifiée : impossible de tracer une courbe fiable.</div>:null}
        </section>
        <section className="fx-section"><div className="section-heading"><div><span className="eyebrow">REPÈRES DE CHANGE</span><h2>Références quotidiennes BCE</h2></div><button className="secondary-button" onClick={()=>void loadFx()} disabled={fxLoading}><RefreshCw size={14}/> Actualiser</button></div><div className="fx-grid">{fxData?.observations.map(item=><article className="fx-card" key={item.currency}><div className="fx-currency"><Globe2 size={15}/> EUR / {item.currency}</div><strong>{item.status==="ok"&&item.rate!==null?item.rate.toLocaleString("fr-FR",{minimumFractionDigits:4,maximumFractionDigits:4}):"Indisponible"}</strong><small>{item.observationDate?("Référence du "+new Date(item.observationDate+"T00:00:00Z").toLocaleDateString("fr-FR")):"Aucune observation récente"}</small></article>) || <div className="fx-empty">{fxLoading?"Chargement des taux BCE…":fxError||"Données BCE non disponibles"}</div>}</div><p className="fx-source">Source : <a href="https://data.ecb.europa.eu/data/datasets/EXR" target="_blank" rel="noreferrer">Banque centrale européenne</a> · Taux de référence quotidiens, non assimilables à des cours de transaction. Collecte : {fxData?.retrievedAt?new Date(fxData.retrievedAt).toLocaleString("fr-FR"):"en attente"} · Toute observation de plus de 7 jours est masquée.</p></section>
        <section className="section-heading"><div><span className="eyebrow">MÉTHODE</span><h2>Notre règle de décision</h2></div><span className="tag"><ShieldCheck size={14}/> Factuel uniquement</span></section>
        <div className="principle-grid">{[{title:"Source obligatoire",detail:"Chaque chiffre renvoie à une source identifiable.",icon:Database},{title:"Date visible",detail:"La date de collecte et la fraîcheur sont affichées.",icon:Activity},{title:"Fait ≠ analyse",detail:"Observations, calculs et scénarios sont séparés.",icon:ShieldCheck}].map(({title,detail,icon:Icon},i)=><article className="principle-card" key={title}><div className="principle-top"><span>0{i+1}</span><Icon size={19}/></div><h3>{title}</h3><p>{detail}</p></article>)}</div>
        <section className="decision-panel"><div className="decision-icon"><BookOpen size={20}/></div><div><span className="eyebrow">AIDE À LA DÉCISION</span><h2>Aucune recommandation sans éléments vérifiables.</h2><p>Chaque analyse présentera les faits observés, les calculs reproductibles, les limites des données et les risques. Une conclusion pourra être « données insuffisantes ».</p></div><div className="decision-mark"><ArrowUpRight size={20}/><ArrowDownRight size={20}/></div></section>
      </>}

      {page==="etfs"&&<section className="catalog-page">
        <section className="issuer-selector" aria-label="Choisir un émetteur">
          <div className="issuer-selector-heading">
            <div><span className="eyebrow">CATALOGUES ETF</span><strong>Choisir un émetteur</strong><small>Les catalogues disponibles sont regroupés ici.</small></div>
            <span className="issuer-source-count">5 émetteurs référencés</span>
          </div>
          <div className="issuer-tabs" role="group" aria-label="Filtrer par émetteur">
            {issuerOptions.map(option=><button key={option.label} type="button" className={issuerFilter===option.label?"active":""} aria-pressed={issuerFilter===option.label} onClick={()=>{setIssuerFilter(option.label);setEligibilityFilter("all");setSearch("");setFilters(emptyFilters);setSrriFilter("Toutes");}}>{option.label==="Tous"?"Tous les émetteurs":option.label}</button>)}
          </div>
        </section>
        <div className="eligibility-tabs" role="group" aria-label="Filtrer par enveloppe">
          <span className="eligibility-tabs-label">ENVELOPPE</span>
          <button type="button" className={eligibilityFilter==="all"?"active":""} onClick={()=>setEligibilityFilter("all")}>Tous les ETF</button>
          <button type="button" className={eligibilityFilter==="assurance-vie"?"active":""} onClick={()=>setEligibilityFilter("assurance-vie")}>Assurance-vie ({assuranceVieEligibleCount})</button>
          <button type="button" className={eligibilityFilter==="pea"?"active":""} onClick={()=>{setIssuerFilter("Amundi");setEligibilityFilter("pea");setSearch("");setFilters(emptyFilters);setSrriFilter("Toutes");}}>PEA ({peaEligibleCount})</button>
          <button type="button" className={eligibilityFilter==="both"?"active":""} onClick={()=>setEligibilityFilter("both")}>Les deux</button>
          <button type="button" className={eligibilityFilter==="cto-only"?"active":""} onClick={()=>setEligibilityFilter("cto-only")} disabled={!amundiAvEvidenceComplete||!peaEvidenceComplete}>CTO uniquement ({ctoOnlyCount})</button>
        </div>
        {eligibilityFilter!=="all"&&<div className="eligibility-notice">
          {eligibilityFilter==="assurance-vie"?`Preuves AV : supports explicitement listés dans les référentiels Lucya CNP / Fortuneo Vie et ISIN avec accès AV publié par Amundi (${Object.keys(amundiAvContractCounts).length} références ; ${amundiAvEvidenceStatus}).`
            :eligibilityFilter==="pea"?`PEA : ${peaEligibleCount} ETF du catalogue Amundi correspondent à ${verifiedPeaIsins.size} ISIN du référentiel officiel (${peaEvidenceStatus}). Aucun classement PEA n'est extrapolé aux autres émetteurs.`
            :eligibilityFilter==="both"?`Intersection stricte des preuves Assurance-vie et PEA Amundi : ${verifiedPeaIsins.size} ISIN PEA ; ${peaEvidenceStatus}.`
            :`CTO uniquement : ETF Amundi absent des référentiels AV et PEA Amundi collectés. Filtre désactivé si une collecte est partielle ou indisponible. Les autres émetteurs restent non classés faute de référentiel PEA vérifié.`}
        </div>}
        {(issuerFilter==="iShares"||issuerFilter==="Xtrackers")&&<div className="eligibility-notice" role="status"><strong>{issuerFilter} — indisponible : autorisation ou source à régulariser.</strong> {issuerFilter==="iShares"?"La source renvoie actuellement une erreur HTTP 500. Les conditions de réutilisation nécessitent une autorisation préalable. Aucun produit n’est chargé tant que la source et les droits de republication ne sont pas régularisés.":"Le connecteur actuel ne fournit plus de catalogue exploitable. Les conditions de réutilisation nécessitent un accord écrit. Aucun produit n’est chargé tant que la source et les droits de republication ne sont pas régularisés."} L’émetteur reste référencé, mais n’alimente ni le catalogue actif ni les flux de données.</div>}
        <div className="catalog-intro"><div><span className="eyebrow">{issuerFilter==="Tous"?"MULTI-ÉMETTEURS · SOURCES PUBLIQUES":(issuerFilter==="iShares"||issuerFilter==="Xtrackers")?"ÉMETTEUR RÉFÉRENCÉ · CATALOGUE INDISPONIBLE":issuerFilter.toUpperCase()+" · SOURCE PUBLIQUE"}</span><h2>Le catalogue, lisible à votre rythme.</h2><p>Produits identifiés par ISIN à partir des sources officielles disponibles. Les données de marché, performances et éligibilités ne sont affichées que lorsqu'elles sont justifiées.</p></div><div className="catalog-count"><Layers3 size={19}/><span><strong>{issuerScopedProducts.length} produits chargés</strong><small>{catalog?.retrievedAt?new Date(catalog.retrievedAt).toLocaleString("fr-FR"):"Sources en cours de synchronisation"}</small></span></div></div>
        <div className="catalog-toolbar"><div className="search-field"><Search size={17}/><input aria-label="Rechercher un ETF" placeholder="Nom, ISIN, ticker, WKN ou indice…" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button className="clear-search" onClick={()=>setSearch("")} aria-label="Effacer">×</button>}</div><button className={`secondary-button ${showFilters?"selected":""}`} onClick={()=>setShowFilters(v=>!v)}><SlidersHorizontal size={16}/> Filtres <ChevronDown size={14}/></button><label className="filter-control sort-control"><span>Performance décroissante</span><select aria-label="Trier les ETF par performance décroissante" value={performanceSort} onChange={e=>{setPerformanceSort(e.target.value as EtfPerformanceSort | "none");setRiskSort("none");}}><option value="none">Sans tri performance</option><option value="performance1y">Performance sur 1 an</option><option value="performance3y">Performance sur 3 ans</option><option value="performance5y">Performance sur 5 ans</option><option value="performance10y">Performance sur 10 ans</option></select></label><label className="filter-control sort-control risk-sort-control"><span>Trier le risque (SRRI)</span><select aria-label="Trier les ETF par risque SRRI" value={riskSort} onChange={e=>{setRiskSort(e.target.value as EtfRiskSort);setPerformanceSort("none");}}><option value="none">Sans tri risque</option><option value="srriAsc">Risque croissant (1 → 7)</option><option value="srriDesc">Risque décroissant (7 → 1)</option></select></label><div className="view-switch"><button className={grouped?"chosen":""} onClick={()=>setGrouped(true)}>Par produit</button><button className={!grouped?"chosen":""} onClick={()=>setGrouped(false)}>Par cotation</button></div><button className="refresh-button" onClick={()=>{if(issuerFilter==="Amundi")void loadCatalog();else if(issuerFilter==="BNP Paribas")void loadBnpCatalog();else if(issuerFilter==="Fortuneo")void loadFortuneoCatalog();else{void loadCatalog();void loadBnpCatalog();void loadFortuneoCatalog();}}} disabled={loading||bnpLoading||fortuneoLoading} title="Actualiser les catalogues"><RefreshCw size={16} className={loading||bnpLoading||fortuneoLoading?"spin":""}/></button></div>
        <div className="manual-entry-bar"><div><strong>Un ETF manque au catalogue ?</strong><small>Ajoute-le localement sans le faire passer pour une donnée Amundi vérifiée.</small></div><button className="secondary-button" onClick={()=>setShowManualForm(value=>!value)}>{showManualForm?"Fermer":"Ajouter un ETF manuellement"}</button></div>
        {showManualForm&&<section className="manual-entry-panel">
          <div className="manual-entry-heading"><strong>Ajout manuel d'un ETF</strong><span>Enregistré dans ce navigateur uniquement</span></div>
          <div className="manual-entry-grid">
            <label>Nom du fonds *<input value={manualDraft.name} onChange={e=>setManualDraft(d=>({...d,name:e.target.value}))} placeholder="Nom exact du fonds"/></label>
            <label>ISIN *<input value={manualDraft.isin} onChange={e=>setManualDraft(d=>({...d,isin:e.target.value.toUpperCase()}))} placeholder="LU0000000000" maxLength={12}/></label>
            <label>Ticker / mnémonique<input value={manualDraft.ticker} onChange={e=>setManualDraft(d=>({...d,ticker:e.target.value}))} placeholder="Ex. ETF FP"/></label>
            <label>WKN<input value={manualDraft.wkn} onChange={e=>setManualDraft(d=>({...d,wkn:e.target.value}))}/></label>
            <label>Devise<input value={manualDraft.currency} onChange={e=>setManualDraft(d=>({...d,currency:e.target.value.toUpperCase()}))} maxLength={3}/></label>
            <label>Indice / exposition<input value={manualDraft.exposure} onChange={e=>setManualDraft(d=>({...d,exposure:e.target.value}))} placeholder="Ex. MSCI World"/></label>
            <label>Classification SFDR<input value={manualDraft.sfdr} onChange={e=>setManualDraft(d=>({...d,sfdr:e.target.value}))} placeholder="Article 8"/></label>
            <label>Frais courants<input value={manualDraft.ongoingCharges} onChange={e=>setManualDraft(d=>({...d,ongoingCharges:e.target.value}))} placeholder="0,20 %"/></label>
            <label>VL (facultative)<input value={manualDraft.nav} onChange={e=>setManualDraft(d=>({...d,nav:e.target.value}))} placeholder="Ex. 125,43"/></label>
            <label>Date de la VL<input value={manualDraft.navDate} onChange={e=>setManualDraft(d=>({...d,navDate:e.target.value}))} placeholder="JJ/MM/AAAA"/></label>
            <label className="manual-source-field">URL de la source (obligatoire si VL saisie)<input value={manualDraft.manualSource} onChange={e=>setManualDraft(d=>({...d,manualSource:e.target.value}))} placeholder="https://..."/></label>
          </div>
          {manualError&&<p className="manual-entry-error">{manualError}</p>}
          <div className="manual-entry-actions"><span>* Champs obligatoires. Aucune VL n'est créée automatiquement.</span><button className="primary-button" onClick={addManualProduct}>Enregistrer cet ETF</button></div>
        </section>}
        {showFilters&&<div className="filter-panel">
          <label className="filter-control"><span>Devise de la part</span><select value={filters.currency} onChange={e=>setFilters(p=>({...p,currency:e.target.value}))}><option>Toutes</option>{currencies.map(v=><option key={v}>{v}</option>)}</select></label>
          <label className="filter-control"><span>Place (déduite du ticker source)</span><select value={filters.venue} onChange={e=>setFilters(p=>({...p,venue:e.target.value}))}><option>Toutes</option>{venues.map(v=><option key={v}>{v}</option>)}</select></label>
          <label className="filter-control"><span>Classification SFDR</span><select value={filters.sfdr} onChange={e=>setFilters(p=>({...p,sfdr:e.target.value}))}><option>Toutes</option>{sfdrs.map(v=><option key={v}>{v}</option>)}</select></label>
          <label className="filter-control"><span>Exposition publiée</span><select value={filters.exposure} onChange={e=>setFilters(p=>({...p,exposure:e.target.value}))}><option>Toutes</option>{exposures.map(v=><option key={v}>{v}</option>)}</select></label>
          <label className="filter-control"><span>Risque SRRI</span><select aria-label="Filtrer par risque SRRI" value={srriFilter} onChange={e=>setSrriFilter(e.target.value)}><option value="Toutes">Toutes les classes</option>{[1,2,3,4,5,6,7].map(value=><option key={value} value={String(value)}>SRRI {value} / 7</option>)}<option value="Non disponible">Non disponible</option></select></label>
          <label className="filter-control"><span>TER minimum (%)</span><input type="number" min="0" step="0.01" value={terMin} onChange={e=>setTerMin(e.target.value)} placeholder="Sans minimum"/></label>
          <label className="filter-control"><span>TER maximum (%)</span><input type="number" min="0" step="0.01" value={terMax} onChange={e=>setTerMax(e.target.value)} placeholder="Sans maximum"/></label>
          <label className="filter-control"><span>Performance officielle</span><select value={performancePeriod} onChange={e=>setPerformancePeriod(e.target.value as typeof performancePeriod)}><option value="performance1y">1 an</option><option value="performance3y">3 ans</option><option value="performance5y">5 ans</option><option value="performance10y">10 ans</option></select></label>
          <label className="filter-control"><span>Performance min. (%)</span><input type="number" step="0.01" value={performanceMin} onChange={e=>setPerformanceMin(e.target.value)} placeholder="Sans minimum"/></label>
          <label className="filter-control"><span>Performance max. (%)</span><input type="number" step="0.01" value={performanceMax} onChange={e=>setPerformanceMax(e.target.value)} placeholder="Sans maximum"/></label>
          <button className="secondary-button" type="button" onClick={saveCurrentSearch}>Enregistrer la recherche</button>
          {savedSearches.length>0&&<label className="filter-control"><span>Recherches favorites</span><select defaultValue="" onChange={e=>{if(e.target.value)restoreSearch(e.target.value);e.target.value="";}}><option value="">Charger une recherche…</option>{savedSearches.map(item=><option key={item.name} value={item.name}>{item.name}</option>)}</select></label>}
          {savedSearches.length>0&&<div className="saved-search-list">{savedSearches.map(item=><button type="button" key={item.name} className="reset-button" onClick={()=>deleteSavedSearch(item.name)} aria-label={"Supprimer "+item.name}>Supprimer « {item.name} »</button>)}</div>}
          <button className="reset-button" onClick={resetFilters} disabled={!hasFilters}><FilterX size={15}/> Réinitialiser</button>
        </div>}
        <div className="catalog-summary"><div><strong>{visibleResultCount} résultats affichés sur {issuerScopedProducts.length} produits chargés</strong><span> · {groups.length} ISIN dans le résultat filtré</span></div><span className={`data-status ${issuerFilter==="Amundi"&&catalog?.completeness==="complete"?"verified":"warning"}`}><i/>{issuerFilter==="Amundi"&&catalog?.completeness==="complete"?"Contrôle Amundi complet":"Couverture partielle : exhaustivité non démontrée"}</span></div>
        <div className="certification-legend" aria-label="Légende des statuts de vérification"><strong>Fiabilité des données</strong><span className="certification-label certification-certified"><i aria-hidden="true"/>Certifié</span><span className="certification-label certification-partial"><i aria-hidden="true"/>Partiellement vérifié</span><span className="certification-label certification-unverified"><i aria-hidden="true"/>Non vérifié</span><small>Les statuts sont attribués par famille de données : une VL ou un SRRI certifié ne certifie pas les cours ni les historiques.</small></div>
        {catalog?.audit&&<div className="catalog-audit-grid" aria-label="Contrôle d'exhaustivité du catalogue Amundi">
          <div><small>Enregistrements de l'API</small><strong>{catalog.audit.apiProductRecords}</strong></div>
          <div><small>Produits actifs Amundi</small><strong>{catalog.audit.activeProductRecords}</strong></div>
          <div><small>Exclus (visibilité France)</small><strong>{catalog.audit.excludedByFranceInstitutionalVisibility}</strong></div>
          <div><small>ISIN distincts visibles</small><strong>{catalog.audit.uniqueVisibleIsinCount}</strong></div>
          <div><small>VL sans valeur</small><strong>{catalog.audit.missingNavCount}</strong></div>
          <div><small>VL sans date</small><strong>{catalog.audit.navWithoutPublicationDateCount}</strong></div>
          <div><small>Fiches avec ticker</small><strong>{catalog.audit.productsWithTicker ?? "n.c."} / {catalog.audit.uniqueVisibleIsinCount}</strong></div>
          <div><small>Devises valides</small><strong>{catalog.audit.productsWithCurrency ?? "n.c."} / {catalog.audit.uniqueVisibleIsinCount}</strong></div>
          <div><small>Frais TER renseignés</small><strong>{catalog.audit.productsWithTer ?? "n.c."} / {catalog.audit.uniqueVisibleIsinCount}</strong></div>
          <div><small>SRRI renseignés</small><strong>{catalog.audit.productsWithSrri ?? "n.c."} / {catalog.audit.uniqueVisibleIsinCount}</strong></div>
          <div><small>ISIN avec cotations</small><strong>{catalog.audit.productsWithListing ?? "n.c."} / {catalog.audit.uniqueVisibleIsinCount}</strong></div>
          <div><small>Cotations distinctes</small><strong>{catalog.audit.totalDistinctListings ?? "n.c."}</strong></div>
          <div><small>Fiches sans nom</small><strong>{catalog.audit.missingNameCount ?? "n.c."}</strong></div>
          <div><small>Places incohérentes</small><strong>{catalog.audit.productsWithListingPlaceMismatch ?? "n.c."}</strong></div>
          <div><small>Suffixes de place non reconnus</small><strong>{catalog.audit.listingsWithoutRecognizedVenue ?? "n.c."}</strong></div>
          <div><small>Performances 1 an</small><strong>{catalog.audit.performanceCoverage?.oneYear ?? "n.c."} / {catalog.audit.uniqueVisibleIsinCount}</strong></div>
          <p>Le contrôle ISIN valide le périmètre et l’unicité du catalogue ; la couverture des autres champs est mesurée séparément. Cela ne certifie pas les cours de marché ni les historiques.</p>
        </div>}
        {issuerCatalogLoading&&<div className="catalog-message"><RefreshCw className="spin" size={18}/> Chargement des catalogues officiels…</div>}
        {bnpError&&issuerFilter==="BNP Paribas"&&<div className="catalog-error"><CircleAlert size={18}/><span>{bnpError}</span><button onClick={()=>void loadBnpCatalog()}>Réessayer</button></div>}
        {fortuneoError&&issuerFilter==="Fortuneo"&&<div className="catalog-error"><CircleAlert size={18}/><span>{fortuneoError}</span><button onClick={()=>void loadFortuneoCatalog()}>Réessayer</button></div>}
        {issuerFilter==="Fortuneo"&&fortuneoData?.notice&&<div className="eligibility-notice">{fortuneoData.notice}</div>}
        {issuerFilter==="BNP Paribas"&&bnpData?.notice&&<div className="eligibility-notice">{bnpData.notice}</div>}
        {catalogError&&(issuerFilter==="Amundi"||issuerFilter==="Tous")&&<div className="catalog-error"><CircleAlert size={18}/><span>{catalogError}</span><button onClick={()=>void loadCatalog()}>Réessayer</button></div>}
        {issuerFilter==="Amundi"&&<div className="eligibility-notice">Les performances multi-annuelles reprises du finder officiel Amundi sont des rendements cumulés, et non annualisés. La fiche détaillée Amundi présente séparément les deux méthodes.</div>}
        {!issuerCatalogLoading&&(issuerFilter!=="Amundi"||!catalogError)&&(catalog||issuerScopedProducts.length>0)&&<div className="catalog-table-wrap">
          <div className="catalog-table-head"><span>PRODUIT / COTATION</span><span>ISIN</span><span>DEVISE</span><span>FRAIS</span><span>VL AMUNDI / PART</span><span>DATE DE PUBLICATION</span><span>DERNIER COURS · EURONEXT PARIS</span><span>PERFORMANCES AMUNDI</span><span>RISQUE SRRI</span><span>ÉTAT</span></div>
          {grouped?visibleGroups.map(group=><div className="product-group" key={group.key}>
            <button className="product-parent" onClick={()=>setExpanded(old=>{const next=new Set(old);next.has(group.key)?next.delete(group.key):next.add(group.key);return next;})}><span className="product-name"><span className="expand-icon">{expanded.has(group.key)?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</span><span><strong>{group.product.name||"Produit sans nom"}</strong><small>{group.product.instrumentType==="ETP"?"ETP":"ETF"} · {group.listings.length} cotation(s) référencée(s) · {group.product.exposure||"Exposition non renseignée"}</small><small>Dividendes distribués : <strong>{dividendDistributionLabel(group.product.dividendDistribution ?? "unverified")}</strong></small>{group.product.provider&&<small>Gestionnaire : {group.product.provider}</small>}{group.product.description&&<small>{group.product.description}</small>}</span></span><span className="mono">{group.isin}</span><span>{group.product.currency||"—"}</span><span>{group.product.ongoingCharges||"—"}</span><span className="nav-value">{group.product.nav ? `${formatAmount(group.product.nav)} ${group.product.currency}` : "Indisponible"}</span><span className="nav-date">{group.product.navDate ? `VL du ${group.product.navDate}` : "Date non publiée"}</span><span className={`market-value ${isEuronextParisListing(group.product) && euronextTrades[group.isin]?.status==="trade_found"?"market-value-current":""}`}>{isEuronextParisListing(group.product) && euronextTrades[group.isin]?.status==="trade_found" ? `${formatAmount(euronextTrades[group.isin].price)} ${euronextTrades[group.isin].currency||"devise non confirmée"}` : isEuronextParisListing(group.product) && euronextLoading?"Chargement…":isEuronextParisListing(group.product)?"Indisponible":"Non coté à Paris"}<small>{isEuronextParisListing(group.product) ? (euronextTrades[group.isin]?.tradeTime?new Date(euronextTrades[group.isin].tradeTime!).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"Aucun échange identifié sur 1 h") : "Flux Euronext Paris non applicable"}</small></span><span className="performance-value">{([["1 an",historyByIsin[group.isin]?.trailingReturns?.oneYear],["3 ans",historyByIsin[group.isin]?.trailingReturns?.threeYears],["5 ans",historyByIsin[group.isin]?.trailingReturns?.fiveYears],["10 ans",historyByIsin[group.isin]?.trailingReturns?.tenYears]] as const).map(([label,value])=><span key={label}>{label} <strong className={value&&typeof value==="object"?performanceSignClass(Number(value.returnPct)):undefined}>{value&&typeof value==="object"?Number(value.returnPct).toLocaleString("fr-FR",{maximumFractionDigits:2})+" %":"—"}</strong></span>)}</span><small className="performance-status">{(()=>{const history=historyByIsin[group.isin];const returns=history?.trailingReturns;const incomplete=!returns?.oneYear||!returns?.threeYears||!returns?.fiveYears||!returns?.tenYears;return history?.points?.length?`${incomplete?"Historique trop court pour les périodes manquantes":"Rendements calculés"} · ${history.adjusted?"cours ajustés par la source":"cours bruts, distributions non intégrées"}`:history?.message??(history?"Historique indisponible":Boolean(historyLoadingByIsin[group.isin])?"Historique en cours de chargement":"Historique en attente");})()}</small><span className="risk-value">{group.product.srri&&/^[1-7]$/.test(group.product.srri)?<><strong>{group.product.srri} / 7</strong><small>SRRI Amundi</small></>:"Indisponible"}</span><span className="source-status-cell">{group.product.issuer==="Amundi"||!group.product.issuer?<CertificationLabel product={group.product}/>:<span className="source-tag">SOURCE {group.product.issuer.toUpperCase()}</span>}<span className={`source-tag ${group.product.sourceType==="manual"?"manual-source-tag":""}`}>{group.product.sourceType==="manual"?"AJOUT MANUEL":group.product.issuer? "SOURCE "+group.product.issuer.toUpperCase():"SOURCE AMUNDI"}</span></span></button>
            <EtfExternalLinks product={{ isin: group.product.isin, name: group.product.name, ticker: group.product.ticker, exchangePlace: group.product.exchangePlace }}/> 
            <button className="history-toggle text-button" onClick={()=>toggleEtfHistory(group.product)}>{historyOpenIsin===group.isin?"Masquer le graphique":"Graphique historique"}</button>
            <button className="history-toggle text-button" onClick={()=>toggleEsmaReference(group.isin)}>{esmaReferenceLoadingByIsin[group.isin] ? "Consultation ESMA…" : esmaReferenceOpenIsin===group.isin ? "Masquer les références ESMA" : "Places déclarées (ESMA)"}</button>
            {esmaReferenceOpenIsin===group.isin&&<EsmaReferenceContent loading={Boolean(esmaReferenceLoadingByIsin[group.isin])} error={esmaReferenceErrorByIsin[group.isin]??null} reference={esmaReferenceByIsin[group.isin]}/>}
            {group.product.sourceType==="manual"&&<button className="remove-manual-button" onClick={()=>removeManualProduct(group.isin)}>Retirer cet ajout manuel</button>}
            {expanded.has(group.key)&&<div className="listing-detail">{group.listings.map((item,i)=><Fragment key={item.ticker+"-"+i}><div className="listing-row"><span><strong>{item.ticker}</strong><small>{item.exchangePlace || exchangeFromTicker(item.ticker)}</small></span><span className="mono">{item.isin}</span><span>{item.currency}</span><span>{item.ongoingCharges||"—"}</span><span className="nav-value">{item.nav ? `${formatAmount(item.nav)} ${item.currency}` : "Indisponible"}</span><span className="nav-date">{item.navDate ? `VL du ${item.navDate}` : "Date non publiée"}</span><span className={`market-value ${isEuronextParisListing(item) && euronextTrades[item.isin]?.status==="trade_found"?"market-value-current":""}`}>{isEuronextParisListing(item) && euronextTrades[item.isin]?.status==="trade_found" ? `${formatAmount(euronextTrades[item.isin].price)} ${euronextTrades[item.isin].currency||"devise non confirmée"}` : isEuronextParisListing(item) && euronextLoading?"Chargement…":isEuronextParisListing(item)?"Indisponible":"Non coté à Paris"}<small>{isEuronextParisListing(item) ? (euronextTrades[item.isin]?.tradeTime?new Date(euronextTrades[item.isin].tradeTime!).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"Aucun échange identifié sur 1 h") : "Flux Euronext Paris non applicable"}</small></span><span className="performance-value">{([["1 an",historyByIsin[item.isin]?.trailingReturns?.oneYear],["3 ans",historyByIsin[item.isin]?.trailingReturns?.threeYears],["5 ans",historyByIsin[item.isin]?.trailingReturns?.fiveYears],["10 ans",historyByIsin[item.isin]?.trailingReturns?.tenYears]] as const).map(([label,value])=><span key={label}>{label} <strong className={value&&typeof value==="object"?performanceSignClass(Number(value.returnPct)):undefined}>{value&&typeof value==="object"?Number(value.returnPct).toLocaleString("fr-FR",{maximumFractionDigits:2})+" %":"—"}</strong></span>)}</span><small className="performance-status">{(()=>{const history=historyByIsin[item.isin];const returns=history?.trailingReturns;const incomplete=!returns?.oneYear||!returns?.threeYears||!returns?.fiveYears||!returns?.tenYears;return history?.points?.length?`${incomplete?"Historique trop court pour les périodes manquantes":"Rendements calculés"} · ${history.adjusted?"cours ajustés par la source":"cours bruts, distributions non intégrées"}`:history?.message??(history?"Historique indisponible":Boolean(historyLoadingByIsin[item.isin])?"Historique en cours de chargement":"Historique en attente");})()}</small><span className="risk-value">{item.srri&&/^[1-7]$/.test(item.srri)?<><strong>{item.srri} / 7</strong><small>SRRI Amundi</small></>:"Indisponible"}</span><span className="source-status-cell">{item.issuer==="Amundi"||!item.issuer?<CertificationLabel product={item}/>:<span className="source-tag">SOURCE {item.issuer.toUpperCase()}</span>}<span className={`source-tag ${item.sourceType==="manual"?"manual-source-tag":""}`}>{item.sourceType==="manual"?"AJOUT MANUEL":item.issuer? "SOURCE "+item.issuer.toUpperCase():"SOURCE AMUNDI"}<button className="history-toggle text-button" onClick={()=>toggleEtfHistory(item)}>{historyOpenIsin===item.isin?"Masquer":"Graphique"}</button></span>{item.sourceType==="manual"&&<button className="remove-manual-button" onClick={()=>removeManualProduct(item.isin)} aria-label={"Supprimer "+item.name}>Retirer</button>}</span></div>{historyOpenIsin===item.isin&&<div className="history-chart-wrap">{Boolean(historyLoadingByIsin[item.isin])?<div className="history-empty">Chargement de l’historique du marché…</div>:historyByIsin[item.isin]?<MarketHistoryChart title={item.name} history={historyByIsin[item.isin]} officialPerformances={{oneYear:item.performance1y,threeYears:item.performance3y,fiveYears:item.performance5y,tenYears:item.performance10y}}/>:null}</div>}
            {firstFilteredIndexByIsin.get(item.isin)===i&&<><button className="history-toggle text-button" onClick={()=>toggleEsmaReference(item.isin)}>{esmaReferenceLoadingByIsin[item.isin] ? "Consultation ESMA…" : esmaReferenceOpenIsin===item.isin ? "Masquer les références ESMA" : "Places déclarées (ESMA)"}</button>{esmaReferenceOpenIsin===item.isin&&<EsmaReferenceContent loading={Boolean(esmaReferenceLoadingByIsin[item.isin])} error={esmaReferenceErrorByIsin[item.isin]??null} reference={esmaReferenceByIsin[item.isin]}/>}</>}</Fragment>)}</div>}
            {historyOpenIsin===group.isin&&<div className="history-chart-wrap">{Boolean(historyLoadingByIsin[group.isin])?<div className="history-empty">Chargement de l’historique du marché…</div>:historyByIsin[group.isin]?<MarketHistoryChart title={group.product.name} history={historyByIsin[group.isin]} officialPerformances={{oneYear:group.product.performance1y,threeYears:group.product.performance3y,fiveYears:group.product.performance5y,tenYears:group.product.performance10y}}/>:null}</div>}
          </div>):visibleEtfs.map((item,i)=><Fragment key={item.isin+"-"+item.ticker+"-"+i}><div className="listing-row standalone"><span><strong>{item.name}</strong><small>{item.instrumentType==="ETP"?"ETP":"ETF"} · {item.ticker} · {exchangeFromTicker(item.ticker)}</small><small>Dividendes distribués : <strong>{dividendDistributionLabel(item.dividendDistribution ?? "unverified")}</strong></small>{item.provider&&<small>Gestionnaire : {item.provider}</small>}{item.description&&<small>{item.description}</small>}<EtfExternalLinks product={item}/><button className="history-toggle text-button" type="button" aria-expanded={historyOpenIsin===item.isin} onClick={()=>toggleEtfHistory(item)}>{historyOpenIsin===item.isin?"Masquer le graphique":"Graphique historique"}</button></span><span className="mono">{item.isin}</span><span>{item.currency}</span><span>{item.ongoingCharges||"—"}</span><span className="nav-value">{item.nav ? `${item.nav} ${item.currency}` : "Indisponible"}</span><span className="nav-date">{item.navDate ? `VL du ${item.navDate}` : "Date non publiée"}</span><span className={`market-value ${isEuronextParisListing(item) && euronextTrades[item.isin]?.status==="trade_found"?"market-value-current":""}`}>{isEuronextParisListing(item) && euronextTrades[item.isin]?.status==="trade_found" ? `${euronextTrades[item.isin].price} ${euronextTrades[item.isin].currency||"devise non confirmée"}` : isEuronextParisListing(item) && euronextLoading?"Chargement…":isEuronextParisListing(item)?"Indisponible":"Non coté à Paris"}<small>{isEuronextParisListing(item) ? (euronextTrades[item.isin]?.tradeTime?new Date(euronextTrades[item.isin].tradeTime!).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"Aucun échange identifié sur 1 h") : "Flux Euronext Paris non applicable"}</small></span><span className="performance-value">{([["1 an",historyByIsin[item.isin]?.trailingReturns?.oneYear],["3 ans",historyByIsin[item.isin]?.trailingReturns?.threeYears],["5 ans",historyByIsin[item.isin]?.trailingReturns?.fiveYears],["10 ans",historyByIsin[item.isin]?.trailingReturns?.tenYears]] as const).map(([label,value])=><span key={label}>{label} <strong className={value&&typeof value==="object"?performanceSignClass(Number(value.returnPct)):undefined}>{value&&typeof value==="object"?Number(value.returnPct).toLocaleString("fr-FR",{maximumFractionDigits:2})+" %":"—"}</strong></span>)}</span><small className="performance-status">{(()=>{const history=historyByIsin[item.isin];const returns=history?.trailingReturns;const incomplete=!returns?.oneYear||!returns?.threeYears||!returns?.fiveYears||!returns?.tenYears;return history?.points?.length?`${incomplete?"Historique trop court pour les périodes manquantes":"Rendements calculés"} · ${history.adjusted?"cours ajustés par la source":"cours bruts, distributions non intégrées"}`:history?.message??(history?"Historique indisponible":Boolean(historyLoadingByIsin[item.isin])?"Historique en cours de chargement":"Historique en attente");})()}</small><span className="risk-value">{item.srri&&/^[1-7]$/.test(item.srri)?<><strong>{item.srri} / 7</strong><small>SRRI Amundi</small></>:"Indisponible"}</span><span className="source-status-cell">{item.issuer==="Amundi"||!item.issuer?<CertificationLabel product={item}/>:<span className="source-tag">SOURCE {item.issuer.toUpperCase()}</span>}<span className={`source-tag ${item.sourceType==="manual"?"manual-source-tag":""}`}>{item.sourceType==="manual"?"AJOUT MANUEL":item.issuer?"SOURCE "+item.issuer.toUpperCase():"SOURCE AMUNDI"}</span></span>{item.sourceType==="manual"&&<button className="remove-manual-button" onClick={()=>removeManualProduct(item.isin)} aria-label={"Supprimer "+item.name}>Retirer</button>}</div>{historyOpenIsin===item.isin&&<div className="history-chart-wrap">{Boolean(historyLoadingByIsin[item.isin])?<div className="history-empty">Chargement de l’historique du marché…</div>:historyByIsin[item.isin]?<MarketHistoryChart title={item.name} history={historyByIsin[item.isin]} officialPerformances={{oneYear:item.performance1y,threeYears:item.performance3y,fiveYears:item.performance5y,tenYears:item.performance10y}}/>:null}</div>}</Fragment>)}
          {filtered.length===0&&<div className="catalog-message">Aucun produit ne correspond à ces critères.</div>}
        </div>}
        {!issuerCatalogLoading&&!catalogError&&!catalog&&issuerScopedProducts.length===0&&<div className="catalog-message">Les catalogues seront chargés à l'ouverture de cette page.</div>}
        {catalog&&<div className="catalog-footnote">{euronextError&&<p className="catalog-error">{euronextError}</p>}<p>Performances historiques 1, 3, 5 et 10 ans et SRRI 1–7 : caractéristiques publiées par Amundi, indisponibles lorsqu'aucune valeur n'est fournie. Ces performances ne sont pas des rendements annuels calendaires. Transactions Euronext : {euronextLoading?"actualisation…":euronextRetrievedAt?`collectées le ${new Date(euronextRetrievedAt).toLocaleString("fr-FR")}`:"non disponibles"}. Dernier échange Euronext sur la dernière heure, avec un délai de publication maximal annoncé de 15 minutes. Horodatages source UTC ; affichage en heure de Paris. Les absences de transaction ne sont jamais remplacées par une VL. <a href="https://marketdata.euronext.com/data-reporting-service/trades-file" target="_blank" rel="noreferrer">Source Euronext et conditions</a>. <button className="text-button" onClick={()=>void loadEuronext(catalog.products)} disabled={euronextLoading}>Actualiser les échanges</button></p><p className="catalog-legal-disclaimer">© 2026 Euronext N.V. All Rights Reserved. The information, data, analysis and delayed (pre- and post-)trade data contained herein (i) include the proprietary information of Euronext and its content providers, (ii) may not be copied or further disseminated, by any media whatsoever, except as specifically authorized by Euronext, (iii) do not constitute investment advice, (iv) are provided solely for informational purposes and (v) are not warranted to be complete, accurate or timely.</p>Source : <a href={catalog.source} target="_blank" rel="noreferrer">outil de recherche Amundi ETF</a>. Collecte : {catalog.retrievedAt?new Date(catalog.retrievedAt).toLocaleString("fr-FR"):"non connue"}. La VL est publiée par Amundi et n'est pas le cours négocié en Bourse. Les cours temps réel ne sont pas encore connectés.</div>}
      </section>}

      {page==="assurance"&&<section className="catalog-page">
        <div className="catalog-intro"><div><span className="eyebrow">ASSURANCE-VIE · DONNÉES OUVERTES</span><h2>Comparer les contrats sur leurs chiffres publiés.</h2><p>Tous les contrats AV de la base sont affichés, même avec 0 ETF. Classement des fonds euros sur 1, 3, 5 et 8 ans ; les unités de compte restent comparables séparément.</p></div><div className="catalog-count"><ShieldCheck size={19}/><span><strong>{assuranceData?.contractCount??"—"} contrats AV</strong><small>{assuranceData?.retrievedAt?new Date(assuranceData.retrievedAt).toLocaleString("fr-FR"):"Synchronisation non effectuée"}</small></span></div></div>
        <div className="catalog-toolbar"><div className="search-field"><Search size={17}/><input aria-label="Rechercher un contrat d'assurance-vie" placeholder="Contrat, assureur ou courtier…" value={assuranceSearch} onChange={e=>setAssuranceSearch(e.target.value)}/>{assuranceSearch&&<button className="clear-search" onClick={()=>setAssuranceSearch("")} aria-label="Effacer">×</button>}</div><button className="secondary-button" onClick={()=>void loadAssuranceVie()} disabled={assuranceLoading}><RefreshCw size={15} className={assuranceLoading?"spin":""}/> Actualiser</button></div>
        {assuranceLoading&&<div className="catalog-message"><RefreshCw className="spin" size={18}/> Chargement des fichiers publics…</div>}
        {assuranceError&&<div className="catalog-error"><CircleAlert size={18}/><span>{assuranceError}</span><button onClick={()=>void loadAssuranceVie()}>Réessayer</button></div>}
        {assuranceData?.contracts&&<><div className="catalog-summary"><div><strong>{filteredAssuranceContracts.length} contrats affichés sur {assuranceData.contractCount}</strong><span> · {assuranceData.sourceCoverage?.feeAssuranceVieRows??assuranceData.contractCount} contrats AV recensés dans la source · PER exclus · base non exhaustive du marché</span></div><span className="data-status verified"><i/>Sources ouvertes</span></div>
          <section className="insurance-performance-panel">
            <div className="insurance-performance-heading"><div><span className="eyebrow">CLASSEMENT DES PERFORMANCES</span><h3>Fonds euros · classement par rendement</h3><p>Choisis l'horizon pour trier les contrats du meilleur au moins performant. Les quatre horizons restent visibles dans le tableau.</p></div><div className="insurance-period-switch" aria-label="Horizon de classement">{(["1","3","5","8"] as AssuranceSortPeriod[]).map(period=><button key={period} className={assuranceSortPeriod===period?"active":""} onClick={()=>setAssuranceSortPeriod(period)}>{period} an{period==="1"?"":"s"}</button>)}</div></div>
            <div className="insurance-performance-note">Rendement annualisé composé (CAGR), calculé à partir des taux annuels nets de frais de gestion du contrat et bruts de prélèvements sociaux. Dernière année publiée : {assuranceData.performanceEndYear??2025}. Les contrats sans fonds euros ou sans historique complet restent dans la liste, en bas, avec « n.c. ».</div>
            <div className="insurance-performance-table">
              <div className="insurance-performance-head"><span>RANG / CONTRAT / FONDS EUROS</span>{(["1","3","5","8"] as AssuranceSortPeriod[]).map(period=><span className={assuranceSortPeriod===period?"sorted-period":""} key={period}>{period} AN{period==="1"?"":"S"}</span>)}</div>
              {filteredAssuranceContracts.map((contract,index)=>{
                const selected=contract.euroPerformance?.[assuranceSortPeriod];
                const ranked=selected?.annualizedPct!==null && selected?.annualizedPct!==undefined;
                return <div className="insurance-performance-row" key={contract.slug}>
                  <span className="insurance-contract-cell"><b>{ranked?index+1:"—"}</b><strong>{contract.name}</strong>{contract.distributor&&<small className="insurance-contract-distributor">{contract.distributor}</small>}<small>{contract.insurer??"Assureur non renseigné"} · {contract.euroFund??"Fonds euros non référencé"}</small><small>{contract.etfCount??"n.c."} ETF · {contract.supportCount??"n.c."} supports · {contract.management??"Gestion non précisée"}</small><button className="text-button history-toggle" onClick={()=>void toggleAssuranceHistory(contract.slug)}>{assuranceHistorySlug===contract.slug?"Masquer l’historique":"Historique annuel"}</button></span>
                  {(["1","3","5","8"] as AssuranceSortPeriod[]).map(period=>{
                    const result=contract.euroPerformance?.[period];
                    return <span className={assuranceSortPeriod===period?"sorted-period":""} key={period}>{result?.annualizedPct===null||result?.annualizedPct===undefined?"n.c.":<><strong>{result.annualizedPct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} % / an</strong><small>{result.cumulativePct===null?"":result.cumulativePct.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" % cumulés"}</small></>}</span>;
                  })}
                </div>;
              })}
              {filteredAssuranceContracts.length===0&&<div className="catalog-message">Aucun contrat ne correspond à cette recherche.</div>}
            </div>
            {assuranceHistorySlug&&(()=>{const selected=filteredAssuranceContracts.find(contract=>contract.slug===assuranceHistorySlug);return selected?<><AnnualRateChart title={selected.name+" · "+(selected.euroFund??"Fonds euros")} rates={selected.annualRates??[]} sourceUrl={selected.rateSourceUrl} checkedAt={selected.rateCheckedAt}/>{assuranceHistoryLoadingBySlug[selected.slug]?<div className="history-empty" role="status">Chargement des archives D1…</div>:assuranceHistoryErrorBySlug[selected.slug]?<div className="history-error" role="alert"><span>{assuranceHistoryErrorBySlug[selected.slug]}</span><button type="button" className="secondary-button" onClick={()=>void loadAssuranceHistory(selected.slug)} disabled={assuranceHistoryLoadingBySlug[selected.slug]}>Réessayer</button></div>:assuranceHistoryBySlug[selected.slug]?<AssuranceSnapshotChart title={selected.name} history={assuranceHistoryBySlug[selected.slug]}/>:null}</>:null;})()}
          </section>
          <div className="catalog-summary"><strong>Frais et caractéristiques des contrats</strong><span className="muted small">Les données ETF et supports sont informatives, jamais un filtre</span></div>
          <div className="catalog-table-wrap insurance-table"><div className="insurance-table-head"><span>CONTRAT / ASSUREUR</span><span>FRAIS VERSEMENT</span><span>GESTION UC</span><span>GESTION €</span><span>ARBITRAGE</span><span>FONDS € 2025</span><span>ETF / SUPPORTS</span><span>MINIMUM</span></div>
          {filteredAssuranceContracts.map(c=><div className="insurance-row" key={c.slug}><span><strong>{c.name}</strong>{c.distributor&&<small className="insurance-contract-distributor">{c.distributor}</small>}<small>{c.insurer??"Assureur non renseigné"}</small><small>Frais vérifiés : {c.feeCheckedAt??"n.c."} · Taux vérifié : {c.rateCheckedAt??"n.c."}</small><small>{c.contractSourceUrl&&<a href={c.contractSourceUrl} target="_blank" rel="noreferrer">Source tarif</a>} {c.rateSourceUrl&&<a href={c.rateSourceUrl} target="_blank" rel="noreferrer">Source taux</a>}</small></span><span>{c.entryFeePct===null?"n.c.":formatAmount(c.entryFeePct)+" %"}</span><span>{c.ucManagementFeePct===null?"n.c.":formatAmount(c.ucManagementFeePct)+" %"}</span><span>{c.euroManagementFeePct===null?"n.c.":formatAmount(c.euroManagementFeePct)+" %"}</span><span>{c.arbitrationFeePct===null?"n.c.":formatAmount(c.arbitrationFeePct)+" %"}</span><span className="nav-value">{c.euroRate2025Pct===null?"2025 : n.c.":"2025 : "+formatAmount(c.euroRate2025Pct)+" %"}<small>{c.euroRate2024Pct===null?"2024 : n.c.":"2024 : "+formatAmount(c.euroRate2024Pct)+" %"} · {c.euroFund??"Fonds non précisé"}</small></span><span>{c.etfCount===null?"n.c.":c.etfCount} ETF / {c.supportCount===null?"n.c.":c.supportCount}</span><span>{c.minimumInitialEur===null?"n.c.":formatAmount(c.minimumInitialEur)+" €"}</span></div>)}
          </div>
          <div className="catalog-footnote"><p>Les performances classées ici concernent exclusivement les fonds euros, pas les unités de compte ni la performance d'un mandat piloté. Les taux annuels sources sont nets des frais de gestion du contrat et bruts des prélèvements sociaux ; bonus conditionnels exclus. Les UC doivent être comparées support par support et par ISIN, avec leur propre historique.</p><p>{assuranceData.methodology} Licence : {assuranceData.sourceLicense}. Collecte InvestPilot : {new Date(assuranceData.retrievedAt??"").toLocaleString("fr-FR")}.</p><p>Sources : <a href={assuranceData.sourceUrls?.fees} target="_blank" rel="noreferrer">frais des contrats</a> · <a href={assuranceData.sourceUrls?.euroRates} target="_blank" rel="noreferrer">historique des taux fonds euros</a> · <a href="https://www.data.gouv.fr/" target="_blank" rel="noreferrer">data.gouv.fr</a>. Les dates de vérification et les sources des assureurs sont disponibles dans les jeux de données d'origine.</p></div>
        </>}
      </section>}
      {page==="epargne-salariale"&&<section className="catalog-page">
        <div className="catalog-intro"><div><span className="eyebrow">PEE · PER COLLECTIF · FCPE</span><h2>Un univers distinct des ETF et de l’assurance-vie.</h2><p>Référentiel Amundi et CIES, avec identification par ISIN et catégorie de part. Le catalogue est partiel : il ne prétend pas couvrir tous les supports de tous les teneurs de compte.</p></div><div className="catalog-count"><BriefcaseBusiness size={19}/><span><strong>{salarySeed.products.length} parts / ISIN référencés</strong><small>Sources publiques · couverture partielle</small></span></div></div>
        <div className="salary-intro-grid"><article><span className="eyebrow">DISPOSITIFS</span><strong>PEE / PEI</strong><p>Plans d’épargne entreprise et interentreprises.</p></article><article><span className="eyebrow">RETRAITE COLLECTIVE</span><strong>PERECO / PERCO</strong><p>Supports accessibles dans les plans collectifs.</p></article><article><span className="eyebrow">FORME DES FONDS</span><strong>FCPE et autres fonds</strong><p>Parts et catégories conservées séparément par ISIN.</p></article></div>
        <div className="salary-source-note"><Database size={18}/><div><strong>Référentiel Amundi / CIES : couverture partielle</strong><p>{salarySeed.coverageNote} Les identités et catégories sont rapprochées du registre CIES 2024 et, pour certaines lignes, de la documentation produit Amundi. Les dernières VL sont chargées automatiquement depuis la source officielle Amundi à l’ouverture de cette page, par lots limités pour préserver la source. La fraîcheur est affichée séparément ; une VL ancienne reste signalée comme telle. Les performances et frais restent non importés tant qu'ils ne sont pas vérifiés.</p><a href="https://www.amundi-ee.com/epargnant" target="_blank" rel="noreferrer">Amundi Épargne Salariale</a> · <a href="https://www.ci-es.org/site/wp-content/uploads/2024/09/CIES-Fonds-labellises-septembre-2024-1.pdf" target="_blank" rel="noreferrer">Registre des fonds labellisés CIES 2024</a></div></div>
        <div className="salary-kpi-grid">
          <article><span>Parts référencées</span><strong>{salarySeed.products.length}</strong><small>ISIN distincts · référentiel partiel</small></article>
          <article><span>Risque documenté</span><strong>{salaryKnownRiskCount}/{salarySeed.products.length}</strong><small>Échelle SRRI 1 à 7 · données manquantes signalées</small></article>
          <article><span>Parts solidaires</span><strong>{salarySolidarityCount}</strong><small>Sur {salarySolidarityKnownCount} parts avec statut renseigné</small></article>
          <article><span>Historiques vérifiés chargés</span><strong>{salaryLoadedHistoryCount}/{salarySeed.products.length}</strong><small>{salaryFreshHistoryCount} récents · {salaryStaleHistoryCount} anciens</small></article>
        </div>
        <section className="salary-allocation-panel"><strong>Répartition du référentiel par classe d’actifs</strong><div className="salary-allocation-grid">{salaryAssetBreakdown.map(([assetClass,count])=><div className="salary-allocation-item" key={assetClass}><div><span>{assetClass}</span><b>{count} fonds · {(count/salarySeed.products.length*100).toLocaleString("fr-FR",{maximumFractionDigits:1})} %</b></div><div className="salary-allocation-track"><i style={{width:(count/salarySeed.products.length*100)+"%"}}/></div></div>)}</div></section>
        <div className="salary-controls">
          <label><span>Recherche fonds / ISIN / code AMF</span><input type="search" value={salarySearch} onChange={event=>setSalarySearch(event.target.value)} placeholder="Rechercher…"/></label>
          <label><span>Classe d’actifs</span><select value={salaryAssetFilter} onChange={event=>setSalaryAssetFilter(event.target.value)}><option value="Toutes">Toutes</option>{salaryAssetClasses.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
          <label><span>Risque SRRI</span><select value={salaryRiskFilter} onChange={event=>setSalaryRiskFilter(event.target.value)}><option value="Tous">Tous</option>{[1,2,3,4,5,6,7].map(value=><option key={value} value={String(value)}>{value}/7</option>)}</select></label>
          <label><span>Solidaire</span><select value={salarySolidarityFilter} onChange={event=>setSalarySolidarityFilter(event.target.value)}><option value="Tous">Tous</option><option value="Oui">Oui</option><option value="Non">Non</option><option value="Non renseigné">Non renseigné</option></select></label>
          <button type="button" className="secondary-button" onClick={()=>{setSalarySearch("");setSalaryAssetFilter("Toutes");setSalaryRiskFilter("Tous");setSalarySolidarityFilter("Tous");}}>Réinitialiser</button>
        </div>
        <div className="catalog-summary"><div><strong>{salarySeed.products.length} parts / ISIN référencés</strong><span> · Référentiel partiel, non exhaustif</span></div><span className="data-status warning"><i/>Catalogue partiel</span></div>
        <div className="salary-table-wrap"><table className="data-table"><thead><tr><th>Fonds / part</th><th>ISIN</th><th>Classe d’actifs</th><th>Risque</th><th>Solidaire</th><th>Dernière VL Amundi</th><th>Performance</th><th>Sources</th></tr></thead><tbody>{filteredSalaryFunds.map(fund=>{
          const history=fcpeHistoryByIsin[fund.isin];
          const isLoading=fcpeHistoryLoadingByIsin[fund.isin]===true;
          return <Fragment key={fund.isin}><tr><td><div className="salary-fund-heading"><strong>{fund.name}</strong><span className={`salary-risk-chip ${fund.riskLevel != null ? `is-known risk-${fund.riskLevel}` : "is-unknown"}`}><b>{fund.riskLevel != null ? `${fund.riskLevel}/7` : "Non documenté"}</b><small>Risque SRRI</small></span></div><small>{fund.legalForm} · {fund.shareClass ? "Part " + fund.shareClass : "Catégorie à confirmer"} · Amundi</small></td><td>{fund.isin}</td><td>{fund.assetClass}</td><td>{fund.riskLevel != null ? fund.riskLevel + "/7" : "Non communiqué"}</td><td>{fund.solidarity === true ? "Oui" : fund.solidarity === false ? "Non" : "Non précisé"}</td><td>{history?.status==="ok" ? <><strong>{formatAmount(history.latestNav)} {history.currency}</strong><small>{history.latestNavDate} · {history.freshness==="fresh"?"VL récente":"VL ancienne"} · {history.latestNavAgeDays} j</small></> : fund.nav !== null && fund.nav !== undefined ? formatAmount(fund.nav) : "Non chargée"}<button className="text-button" type="button" disabled={isLoading} onClick={()=>void loadFcpeHistory(fund.isin)}>{isLoading?"Chargement…":history?.status==="ok"?"Actualiser la VL":"Charger la VL Amundi"}</button>{history?.status==="ok"&&<button className="text-button" type="button" onClick={()=>setFcpeHistoryOpenIsin(current=>current===fund.isin?null:fund.isin)}>{fcpeHistoryOpenIsin===fund.isin?"Masquer l'historique":"Voir l'historique"}</button>}{history&&history.status!=="ok"&&<small>{history.reason??history.message??history.status}</small>}</td><td>{history?.status==="ok"?<div className="salary-performance-grid">{([[ "1 an",history.performances?.oneYear ],[ "3 ans",history.performances?.threeYears ],[ "5 ans",history.performances?.fiveYears ]] as const).map(([label,value])=><span key={label}><b>{label}</b>{value?<><strong>{value.cumulativePct.toLocaleString("fr-FR",{maximumFractionDigits:2})} % cumulés</strong><small>{value.annualizedPct.toLocaleString("fr-FR",{maximumFractionDigits:2})} % / an</small></>:<small>n.c.</small>}</span>)}</div>:fund.performance??"Non importée"}</td><td>{fund.source.productPage && <><a href={fund.source.productPage} target="_blank" rel="noreferrer">Fiche Amundi</a> · </>}{fund.source.factsheet && <><a href={fund.source.factsheet} target="_blank" rel="noreferrer">Reporting</a> · </>}{fund.source.keyInformationDocument && <><a href={fund.source.keyInformationDocument} target="_blank" rel="noreferrer">DIC</a> · </>}{fund.source.identityEvidence && <a href={fund.source.identityEvidence} target="_blank" rel="noreferrer">Preuve identité</a>}</td></tr></Fragment>;
        })}</tbody></table></div>
        {fcpeHistoryOpenIsin && fcpeHistoryByIsin[fcpeHistoryOpenIsin]?.status === "ok" && <section className="salary-history-expanded" aria-label="Graphique historique du fonds sélectionné">
          <div className="section-heading"><div><span className="eyebrow">HISTORIQUE DES VALEURS LIQUIDATIVES</span><h3>{salarySeed.products.find(fund => fund.isin === fcpeHistoryOpenIsin)?.name ?? fcpeHistoryOpenIsin}</h3></div><button className="text-button" type="button" onClick={() => setFcpeHistoryOpenIsin(null)}>Masquer le graphique</button></div>
          <FcpeHistoryChart history={fcpeHistoryByIsin[fcpeHistoryOpenIsin]}/>
        </section>}
        <p className="catalog-footnote">Fraîcheur InvestPilot : une VL est signalée « récente » si elle date de 30 jours calendaires maximum à la collecte ; au-delà, l'historique reste consultable mais la VL est signalée ancienne. Ce seuil est une règle de prudence de l'application, pas une fréquence de publication garantie par Amundi.</p>
      </section>}

      {page==="portfolio"&&<section className="portfolio-page">
        <div className="portfolio-intro">
          <div><span className="eyebrow">SUIVI PERSONNEL · ALERTES DE SEUIL</span><h2>Surveille tes positions, sans bruit inutile.</h2><p>Les positions et seuils sont enregistrés dans ce navigateur. La devise affichée pour les seuils est celle retournée avec la clôture de marché ; elle n'est pas déduite de la devise de la part.</p></div>
          <button className="primary-button" type="button" onClick={()=>void refreshPortfolioQuotes()} disabled={portfolioRefreshing || !portfolioPositions.length}><RefreshCw size={15} className={portfolioRefreshing?"spin":""}/>{portfolioRefreshing?"Contrôle en cours…":"Contrôler les nouvelles cotations"}</button>
        </div>
        <div className="portfolio-disclaimer"><CircleAlert size={16}/><span>Surveillance sur nouvelles clôtures quotidiennes disponibles, pas un flux temps réel. Le contrôle actuel rapproche l'ISIN/ticker du catalogue Amundi et le symbole Yahoo, mais la validation indépendante du MIC et de la devise de transaction reste incomplète : ces alertes locales sont expérimentales, pas des signaux certifiés. Les cours anciens, futurs, absents ou sans clôture brute/devise exploitable sont rejetés. Les emails ne sont pas activés.</span></div>
        <section className="portfolio-add-panel">
          <div className="section-heading"><div><span className="eyebrow">CONSTITUER LE PORTEFEUILLE</span><h3>Ajouter une position</h3></div></div>
          {!catalog?<p className="muted small">Chargement du catalogue officiel nécessaire pour ajouter des ETF vérifiés.</p>:<div className="portfolio-add-grid">
            <label>ETF / ISIN<select value={portfolioDraft.isin} onChange={event=>setPortfolioDraft(current=>({...current,isin:event.target.value}))}><option value="">Choisir un ETF du catalogue</option>{catalog.products.filter(product=>product.ticker).map(product=><option key={product.isin} value={product.isin}>{product.name} · {product.isin} · {product.ticker}</option>)}</select></label>
            <label>Quantité détenue<input type="number" min="0" step="any" value={portfolioDraft.quantity} onChange={event=>setPortfolioDraft(current=>({...current,quantity:event.target.value}))} placeholder="Ex. 12"/></label>
            <label>Seuil bas (devise de cotation à confirmer)<input type="number" min="0" step="any" value={portfolioDraft.lower} onChange={event=>setPortfolioDraft(current=>({...current,lower:event.target.value}))} placeholder="Facultatif"/></label>
            <label>Seuil haut (devise de cotation à confirmer)<input type="number" min="0" step="any" value={portfolioDraft.upper} onChange={event=>setPortfolioDraft(current=>({...current,upper:event.target.value}))} placeholder="Facultatif"/></label>
            <button className="primary-button" type="button" onClick={addPortfolioPosition}>Ajouter la position</button>
          </div>}
          {portfolioError&&<p className="portfolio-error">{portfolioError}</p>}
        </section>
        <section className="portfolio-global-panel">
          <div><span className="eyebrow">SEUILS DU PORTEFEUILLE GLOBAL</span><h3>Valeur totale surveillée</h3><p>Le total n'est calculé que si toutes les positions disposent d'une clôture brute récente en EUR à la même date d'observation. Sinon, il reste non communiqué.</p></div>
          <div className="portfolio-global-inputs"><label>Seuil bas global (€)<input type="number" min="0" value={portfolioGlobalLower} onChange={event=>{setPortfolioGlobalLower(event.target.value);setPortfolioGlobalSide(null);}} placeholder="Facultatif"/></label><label>Seuil haut global (€)<input type="number" min="0" value={portfolioGlobalUpper} onChange={event=>{setPortfolioGlobalUpper(event.target.value);setPortfolioGlobalSide(null);}} placeholder="Facultatif"/></label></div>
        </section>
        {portfolioRefreshMessage&&<div className="portfolio-refresh-message">{portfolioRefreshMessage}</div>}
        <div className="portfolio-summary-grid">
          <article><span>Positions</span><strong>{portfolioPositions.length}</strong></article>
          <article><span>Valeur estimée (cours bruts récents en EUR)</span><strong>{portfolioGlobalValue ? portfolioGlobalValue.value.toLocaleString("fr-FR",{style:"currency",currency:"EUR"}) : "n.c."}</strong><small>{portfolioGlobalValue ? "Clôtures brutes en EUR · " + portfolioGlobalValue.quoteDate : "Cours manquants, anciens, dates différentes ou devises mixtes"}</small></article>
          <article><span>Alertes enregistrées</span><strong>{portfolioAlerts.length}</strong></article>
        </div>
        <div className="portfolio-position-list">
          {portfolioPositions.map(position=><article className="portfolio-position" key={position.isin}>
            <div className="portfolio-position-heading"><div><strong>{position.name}</strong><small>{position.isin} · {position.ticker} · {position.quantity} part(s) · devise de part : {position.currency}</small></div><button className="text-button" type="button" onClick={()=>{setPortfolioPositions(current=>current.filter(item=>item.isin!==position.isin));setPortfolioGlobalSide(null);}}>Retirer</button></div>
            <div className="portfolio-position-data"><div><span>Dernière clôture brute</span><strong>{position.lastQuote===null?"Non chargée":position.lastQuote.toLocaleString("fr-FR",{maximumFractionDigits:4})+" "+(position.marketCurrency??"devise inconnue")}</strong><small>{position.lastQuoteDate??"Aucune date"} · Source Yahoo Finance</small></div><div><span>Valeur de la ligne</span><strong>{position.lastQuote===null?"n.c.":(position.lastQuote*position.quantity).toLocaleString("fr-FR",{maximumFractionDigits:2})+" "+(position.marketCurrency??"devise inconnue")}</strong></div><label>Seuil bas ({position.marketCurrency??"devise inconnue"})<input aria-label={"Seuil bas "+position.name} type="number" min="0" value={position.lower??""} onChange={event=>updatePortfolioThreshold(position.isin,"lower",event.target.value)}/></label><label>Seuil haut ({position.marketCurrency??"devise inconnue"})<input aria-label={"Seuil haut "+position.name} type="number" min="0" value={position.upper??""} onChange={event=>updatePortfolioThreshold(position.isin,"upper",event.target.value)}/></label></div>
            <div className="portfolio-position-foot">{position.lastQuote===null?<span className="portfolio-state">En attente de cotation</span>:!isFreshRawPortfolioQuote(position.quoteBasis,position.lastQuote,position.lastQuoteDate)?<span className="portfolio-state warning">Cours ancien — seuil non évalué</span>:(position.lastQuote!==null && isFreshRawPortfolioQuote(position.quoteBasis,position.lastQuote,position.lastQuoteDate) ? classifyThresholdSide(position.lastQuote,{lower:position.lower,upper:position.upper}) : position.lastSide)==="below"?<span className="portfolio-state danger">Sous le seuil bas</span>:(position.lastQuote!==null && isFreshRawPortfolioQuote(position.quoteBasis,position.lastQuote,position.lastQuoteDate) ? classifyThresholdSide(position.lastQuote,{lower:position.lower,upper:position.upper}) : position.lastSide)==="above"?<span className="portfolio-state warning">Au-dessus du seuil haut</span>:<span className="portfolio-state">Dans la fourchette</span>}<span>Dernière collecte : {position.lastRetrievedAt?new Date(position.lastRetrievedAt).toLocaleString("fr-FR"):"n.c."}</span></div>
          </article>)}
          {!portfolioPositions.length&&<div className="history-empty">Aucune position enregistrée. Ajoute un ETF pour commencer à définir tes seuils.</div>}
        </div>
        <section className="portfolio-alert-history"><div className="section-heading"><div><span className="eyebrow">JOURNAL DES FRANCHISSEMENTS</span><h3>Historique des alertes</h3></div></div>
          {portfolioAlerts.length?<div className="portfolio-alert-list">{portfolioAlerts.map(alert=><article key={alert.id}><span className={alert.side==="lower"?"portfolio-state danger":"portfolio-state warning"}>{alert.side==="lower"?"Seuil bas franchi":"Seuil haut franchi"}</span><strong>{alert.name}</strong><span>{alert.quote.toLocaleString("fr-FR",{maximumFractionDigits:4})} {alert.currency??"devise inconnue"} · seuil {alert.threshold.toLocaleString("fr-FR",{maximumFractionDigits:4})} {alert.currency??"devise inconnue"}</span><small>Cotation du {alert.quoteDate} · Détecté le {new Date(alert.detectedAt).toLocaleString("fr-FR")}</small></article>)}</div>:<div className="history-empty">Aucun franchissement détecté.</div>}
        </section>
      </section>}
      {page==="sources"&&<section className="placeholder-page"><Database size={24}/><h2>Sources & qualité des données</h2><p>Catalogue : outil de recherche officiel Amundi. Cotations temps réel : fournisseur de marché et droits de diffusion à configurer. Aucune valeur liquidative n'est assimilée à un cours boursier.</p></section>}
      <FixedHorizontalScrollbar />
      <footer><span>INVESTPILOT · 2026</span><span>Les performances passées ne préjugent pas des performances futures.</span></footer>
    </section>
  </main>;
}
export default App;

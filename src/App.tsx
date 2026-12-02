import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ChangeEvent } from "react";
import { Globe2, Activity, ArrowDownRight, ArrowUpRight, BadgeCheck, BookOpen, BriefcaseBusiness, ChartNoAxesCombined, ChevronDown, ChevronRight, CircleAlert, Database, FileSpreadsheet, FilterX, Layers3, RefreshCw, Search, ShieldCheck, SlidersHorizontal, Wallet } from "lucide-react";
import type { AmundiCatalogProduct, AmundiCatalogResponse, EtfRiskIndicator } from "./lib/catalog";
import salarySeed from "../data/amundi-epargne-salariale-verified.json";
import assuranceVieSeed from "../data/assurance-vie-uc-risk-verified.json";
import { filterByEligibility, getDocumentedAvIsins, getAvContractEvidence, type EligibilityFilter } from "./lib/etf-eligibility";

type Page = "overview" | "etfs" | "epargne-salariale" | "assurance" | "portfolio" | "sources";
type Filters = { currency: string; venue: string; sfdr: string; exposure: string };
type EuronextTrade = { isin:string; status:string; price:string|null; currency?:string; tradeTime?:string; publicationTime?:string; quantity?:string };
type EuronextResponse = { status:string; source?:string; sourceName?:string; retrievedAt?:string; delayPolicy?:string; results?:EuronextTrade[]; message?:string };
type AssuranceRiskSupport = { isin:string; name:string; riskIndicator:EtfRiskIndicator|null };
type AssuranceContract = { slug:string; name:string; insurer:string|null; distributor:string|null; management:string|null; entryFeePct:number|null; ucManagementFeePct:number|null; euroManagementFeePct:number|null; arbitrationFeePct:number|null; supportCount:number|null; etfCount:number|null; scpiCount:number|null; minimumInitialEur:number|null; euroFund:string|null; euroRate2025Pct:number|null; euroRate2024Pct:number|null; euroRate2023Pct:number|null; feeCheckedAt:string|null; rateCheckedAt:string|null; contractSourceUrl:string|null; rateSourceUrl:string|null; detailUrl:string|null; riskSupports:AssuranceRiskSupport[] };
type AssuranceResponse = { status:string; sourceName?:string; retrievedAt?:string; sourceLicense?:string; sourceUrls?:{fees:string;euroRates:string}; methodology?:string; rateDefinition?:string; contractCount?:number; contracts?:AssuranceContract[]; message?:string };
type BnpProduct = { issuer:"BNP Paribas"; name:string; isin:string; sourceUrl:string; productUrl:string };
type BnpResponse = { status:string; source:string; retrievedAt?:string; productCount?:number; completeness?:"partial"|"complete"; notice?:string; products:BnpProduct[] };
type IsharesProduct = { issuer:"iShares"; name:string; ticker:string|null; isin:string; shareCurrency:string|null; domicile:string|null; assetsUnderManagement:string|null; aumDate:string|null; distributionType:string|null; sourceUrl:string };
type IsharesResponse = { status:string; source:string; retrievedAt?:string; productCount?:number; completeness?:"partial"|"complete"; notice?:string; products:IsharesProduct[] };
type XtrackersProduct = { issuer:"Xtrackers"; name:string; isin:string; assetClass:string|null; terPct:number|null; shareCurrency:string|null; assetsUnderManagement:string|null; currencyExposure:string|null; distributionPolicy:string|null; launchDate:string|null; sourceUrl:string };
type XtrackersResponse = { status:string; source:string; retrievedAt?:string; productCount?:number; completeness?:"partial"|"complete"; notice?:string; products:XtrackersProduct[] };
const emptyFilters: Filters = { currency: "Toutes", venue: "Toutes", sfdr: "Toutes", exposure: "Toutes" };

type IssuerFilter = "Tous" | "Amundi" | "BNP Paribas" | "HSBC" | "iShares" | "SPDR" | "Xtrackers";
const issuerOptions: { label: IssuerFilter; connected: boolean }[] = [
  { label: "Tous", connected: true },
  { label: "Amundi", connected: true },
  { label: "BNP Paribas", connected: true },
  { label: "HSBC", connected: false },
  { label: "iShares", connected: true },
  { label: "SPDR", connected: false },
  { label: "Xtrackers", connected: true },
];

function formatAmount(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const raw = typeof value === "number" ? String(value) : value.trim();
  const normalized = raw.replace(/\\s/g, "").replace(",", ".");
  const numeric = Number(normalized);
  return Number.isFinite(numeric)
    ? numeric.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : raw;
}

function exchangeFromTicker(ticker: string): string {
  const suffix = ticker.trim().split(/\s+/).pop()?.toUpperCase();
  const map: Record<string, string> = { FP: "Euronext Paris", GY: "Xetra", LN: "London Stock Exchange", IM: "Euronext Milan", SW: "SIX Swiss Exchange", NA: "Euronext Amsterdam", BB: "Euronext Brussels", SM: "BME", GR: "Frankfurt", SS: "Nasdaq Stockholm" };
  return suffix ? map[suffix] ?? suffix : "Non identifié";
}
function exchangeForProduct(product: AmundiCatalogProduct): string {
  if (product.issuer !== "Amundi") return "Non identifiée";
  return exchangeFromTicker(product.ticker);
}
function unique(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => Boolean(v && v.trim())))].sort((a,b)=>a.localeCompare(b,"fr"));
}
function parsePerformance(value: string | null | undefined): number | null {
  if (!value) return null;
  const normalized = value.replace(/\s/g, "").replace(/%/g, "").replace(/,/g, ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
function renderRiskIndicator(indicator: EtfRiskIndicator | null | undefined) {
  if (!indicator) return <span className="risk-unavailable" title="Indice officiel non vérifié dans un DIC exploitable">Non vérifié</span>;
  return <span className="risk-indicator"><strong>{indicator.type} {indicator.value}/7</strong><small>DIC du {new Date(indicator.documentDate+"T00:00:00Z").toLocaleDateString("fr-FR")} · vérifié le {new Date(indicator.checkedAt+"T00:00:00Z").toLocaleDateString("fr-FR")} · <a href={indicator.sourceUrl} target="_blank" rel="noreferrer">Document</a></small></span>;
}
function groupProducts(products: AmundiCatalogProduct[]) {
  const map = new Map<string, AmundiCatalogProduct[]>();
  for (const product of products) map.set(product.isin, [...(map.get(product.isin) ?? []), product]);
  return [...map.entries()].map(([isin, listings]) => ({ isin, product: listings[0], listings }));
}
function FixedHorizontalScrollbar() {
  const [metrics, setMetrics] = useState({ visible: false, left: 0, width: 0, max: 0, value: 0 });
  const targetRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".main-content");
    if (!root) return;
    const mainRoot = root;

    let targets: HTMLElement[] = [];
    const onTargetScroll = (event: Event) => update(event.currentTarget as HTMLElement);
    const update = (target: HTMLElement) => {
      targetRef.current = target;
      const rect = target.getBoundingClientRect();
      const max = Math.max(0, target.scrollWidth - target.clientWidth);
      setMetrics({ visible: max > 1, left: Math.max(0, rect.left), width: Math.max(0, rect.width), max, value: target.scrollLeft });
    };
    const resizeObserver = new ResizeObserver(refresh);
    const mutationObserver = new MutationObserver(refresh);
    function refresh() {
      const previous = targets;
      targets = Array.from(mainRoot.querySelectorAll<HTMLElement>(".catalog-table-wrap, .insurance-table, .table-wrap"))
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

    resizeObserver.observe(root);
    mutationObserver.observe(root, { childList: true, subtree: true });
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
  const [eligibilityFilter, setEligibilityFilter] = useState<EligibilityFilter>("all");
  const [xtrackersData, setXtrackersData] = useState<XtrackersResponse|null>(null);
  const [xtrackersLoading, setXtrackersLoading] = useState(false);
  const [xtrackersError, setXtrackersError] = useState<string|null>(null);
  const [bnpData, setBnpData] = useState<BnpResponse|null>(null);
  const [bnpLoading, setBnpLoading] = useState(false);
  const [bnpError, setBnpError] = useState<string|null>(null);
  const [isharesData, setIsharesData] = useState<IsharesResponse|null>(null);
  const [isharesLoading, setIsharesLoading] = useState(false);
  const [isharesError, setIsharesError] = useState<string|null>(null);
  const [verifiedPeaIsins, setVerifiedPeaIsins] = useState<Set<string>>(new Set());
  const [amundiAvContractCounts, setAmundiAvContractCounts] = useState<Record<string,number>>({});
  const [amundiAvEvidenceStatus, setAmundiAvEvidenceStatus] = useState("non chargé");
  const [peaEvidenceStatus, setPeaEvidenceStatus] = useState("non chargé");
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [showFilters, setShowFilters] = useState(true);
  const [grouped, setGrouped] = useState(false);
  const [performanceSort, setPerformanceSort] = useState<"performance1y" | "performanceYtd">("performance1y");
  const [visibleEtfCount, setVisibleEtfCount] = useState(30);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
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
  const [salarySearch, setSalarySearch] = useState("");
  const [salaryAssetClass, setSalaryAssetClass] = useState("Toutes");
  const [salaryLegalForm, setSalaryLegalForm] = useState("Toutes");
  const [salaryRisk, setSalaryRisk] = useState("Toutes");
  const [salarySolidarity, setSalarySolidarity] = useState("Toutes");
  const loadFx = async () => { setFxLoading(true); setFxError(null); try { const response = await fetch("/api/market/fx", {headers:{Accept:"application/json"}}); const data = await response.json(); if (!response.ok) throw new Error("Source BCE indisponible"); setFxData(data); } catch (error) { setFxError(error instanceof Error ? error.message : "Source BCE indisponible"); } finally { setFxLoading(false); } };
  useEffect(() => { void refreshAll(); }, []);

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

  const loadXtrackersCatalog = async () => {
    setXtrackersLoading(true); setXtrackersError(null);
    try {
      const response = await fetch("/api/catalog/xtrackers", {headers:{Accept:"application/json"}});
      const data = await response.json() as XtrackersResponse;
      if (!response.ok || data.status !== "ok") throw new Error("Catalogue public Xtrackers indisponible ou format modifié.");
      setXtrackersData(data);
    } catch(error) {
      setXtrackersError(error instanceof Error ? error.message : "Erreur de lecture du catalogue Xtrackers.");
    } finally { setXtrackersLoading(false); }
  };
  const loadBnpCatalog = async () => {
    setBnpLoading(true); setBnpError(null);
    try {
      const response = await fetch("/api/catalog/bnp-paribas", {headers:{Accept:"application/json"}});
      const data = await response.json() as BnpResponse;
      if (!response.ok || data.status !== "ok") throw new Error("Sélection publique BNP Paribas indisponible ou format modifié.");
      setBnpData(data);
    } catch(error) {
      setBnpError(error instanceof Error ? error.message : "Erreur de lecture de la sélection BNP Paribas.");
    } finally { setBnpLoading(false); }
  };
  const loadIsharesCatalog = async () => {
    setIsharesLoading(true); setIsharesError(null);
    try {
      const response = await fetch("/api/catalog/ishares", {headers:{Accept:"application/json"}});
      const data = await response.json() as IsharesResponse;
      if (!response.ok || data.status !== "ok") throw new Error("Catalogue public iShares indisponible ou format source modifié.");
      setIsharesData(data);
    } catch(error) {
      setIsharesError(error instanceof Error ? error.message : "Erreur de lecture du catalogue iShares.");
    } finally { setIsharesLoading(false); }
  };
  const loadAmundiAvEvidence = async () => {
    try {
      const response = await fetch("/api/catalog/amundi-av", {headers:{Accept:"application/json"}});
      const data = await response.json() as {status:string;contractCounts?:Record<string,number>;completeness?:string};
      if (!response.ok || data.status !== "ok" || !data.contractCounts) throw new Error("Preuve AV Amundi indisponible.");
      setAmundiAvContractCounts(data.contractCounts);
      setAmundiAvEvidenceStatus(data.completeness === "source_pages_fetched" ? "pages source récupérées" : "partiel");
    } catch { setAmundiAvEvidenceStatus("indisponible"); }
  };
  const loadPeaEligibility = async () => {
    try {
      const response = await fetch("/api/catalog/amundi-pea", {headers:{Accept:"application/json"}});
      const data = await response.json() as {status:string;isins?:string[];completeness?:string};
      if (!response.ok || data.status !== "ok" || !Array.isArray(data.isins)) throw new Error("Référentiel PEA Amundi indisponible.");
      setVerifiedPeaIsins(new Set(data.isins));
      setPeaEvidenceStatus(data.completeness === "source_pages_fetched" ? "pages source récupérées" : "partiel");
    } catch {
      setPeaEvidenceStatus("indisponible");
    }
  };
  const loadCatalog = async () => {
    setLoading(true); setCatalogError(null);
    try {
      const response = await fetch("/api/catalog/amundi", { headers: { Accept: "application/json" } });
      const data = await response.json() as AmundiCatalogResponse;
      if (!response.ok || data.status !== "ok") throw new Error(data.status === "unparsed_source" ? "La page Amundi a changé de format. Aucune donnée n'a été importée." : "La source Amundi est momentanément indisponible.");
      setCatalog(data);
      await loadEuronext(data.products);
      void loadPeaEligibility();
      void loadAmundiAvEvidence();
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : "Erreur inconnue lors du chargement.");
    } finally { setLoading(false); }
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
    try {
      await Promise.all([loadFx(), loadCatalog(), loadAssuranceVie(), loadXtrackersCatalog(), loadIsharesCatalog(), loadBnpCatalog()]);
      setLastRefreshAt(new Date().toISOString());
    } finally { setRefreshing(false); }
  };
  useEffect(() => { if (page === "etfs" && catalog === null && !loading && !catalogError) void loadCatalog(); if (page === "assurance" && assuranceData === null && !assuranceLoading && !assuranceError) void loadAssuranceVie(); }, [page]);

  const products = catalog?.products ?? [];
  const salaryFiltered = useMemo(() => salarySeed.products.filter(fund => {
    const query = salarySearch.trim().toLocaleLowerCase("fr");
    const matchesSearch = !query || [fund.name, fund.isin, fund.amfCode ?? "", fund.legalForm, fund.assetClass, fund.shareClass ?? ""]
      .some(value => String(value).toLocaleLowerCase("fr").includes(query));
    return matchesSearch
      && (salaryAssetClass === "Toutes" || fund.assetClass === salaryAssetClass)
      && (salaryLegalForm === "Toutes" || fund.legalForm === salaryLegalForm)
      && (salaryRisk === "Toutes" || String(fund.riskLevel ?? "Non communiqué") === salaryRisk)
      && (salarySolidarity === "Toutes" || (salarySolidarity === "Oui" ? fund.solidarity === true : fund.solidarity === false));
  }), [salarySearch, salaryAssetClass, salaryLegalForm, salaryRisk, salarySolidarity]);
  const resetSalaryFilters = () => {
    setSalarySearch("");
    setSalaryAssetClass("Toutes");
    setSalaryLegalForm("Toutes");
    setSalaryRisk("Toutes");
    setSalarySolidarity("Toutes");
  };
  const bnpMappedProducts = useMemo<AmundiCatalogProduct[]>(() => (bnpData?.products ?? []).map(item => ({
    issuer: "BNP Paribas", ticker: "", wkn: "", name: item.name, isin: item.isin,
    currency: "", ongoingCharges: null, assetsUnderManagement: null, sfdr: null, exposure: null,
    nav: null, navDate: null, performanceYtd: null, performance1y: null, sourceUrl: item.sourceUrl, riskIndicator: null
  })), [bnpData]);
  const isharesMappedProducts = useMemo<AmundiCatalogProduct[]>(() => (isharesData?.products ?? []).map(item => ({
    issuer: "iShares", ticker: item.ticker ?? "", wkn: "", name: item.name, isin: item.isin,
    currency: item.shareCurrency ?? "", ongoingCharges: null, assetsUnderManagement: item.assetsUnderManagement,
    sfdr: null, exposure: null, nav: null, navDate: null, performanceYtd: null, performance1y: null,
    sourceUrl: item.sourceUrl, riskIndicator: null
  })), [isharesData]);
  const xtrackersMappedProducts = useMemo<AmundiCatalogProduct[]>(() => (xtrackersData?.products ?? []).map(item => ({
    issuer: "Xtrackers", ticker: "", wkn: "", name: item.name, isin: item.isin,
    currency: item.shareCurrency ?? "",
    ongoingCharges: item.terPct === null ? null : item.terPct.toLocaleString("fr-FR") + " %",
    assetsUnderManagement: item.assetsUnderManagement, sfdr: null, exposure: item.assetClass,
    nav: null, navDate: null, performanceYtd: null, performance1y: null,
    sourceUrl: item.sourceUrl, riskIndicator: null
  })), [xtrackersData]);
  const issuerScopedProducts = useMemo(
    () => issuerFilter === "Xtrackers" ? xtrackersMappedProducts : issuerFilter === "iShares" ? isharesMappedProducts : issuerFilter === "BNP Paribas" ? bnpMappedProducts : issuerFilter === "Tous" ? [...products, ...xtrackersMappedProducts, ...isharesMappedProducts, ...bnpMappedProducts] : products.filter(product => product.issuer === issuerFilter),
    [products, xtrackersMappedProducts, isharesMappedProducts, bnpMappedProducts, issuerFilter]
  );
  const documentedAvIsins = useMemo(() => new Set([...getDocumentedAvIsins(assuranceVieSeed), ...Object.keys(amundiAvContractCounts)]), [amundiAvContractCounts]);
  const avContractEvidence = useMemo(() => getAvContractEvidence(assuranceVieSeed), []);
  const avContractLabels: Record<string, string> = { "lucya-cnp": "Lucya CNP", "fortuneo-vie": "Fortuneo Vie" };
  const avEvidenceLabel = (isin: string) => {
    const contracts = avContractEvidence.get(isin) ?? [];
    return contracts.length ? `AV documentée : ${contracts.map(contract => avContractLabels[contract] ?? contract).join(" · ")}` : amundiAvContractCounts[isin] ? `Amundi : référencé dans ${amundiAvContractCounts[isin]} contrats AV (source émetteur)` : "";
  };
  // Le référentiel PEA connecté est le filtre public officiel Amundi ; il ne prouve pas l'éligibilité des autres émetteurs.
  // Chaque émetteur s’affiche indépendamment du succès du chargement Amundi.
  const issuerCatalogLoading = issuerFilter === "Amundi" ? loading
    : issuerFilter === "BNP Paribas" ? bnpLoading
    : issuerFilter === "iShares" ? isharesLoading
    : issuerFilter === "Xtrackers" ? xtrackersLoading
    : loading || bnpLoading || isharesLoading || xtrackersLoading;
  const issuerCatalogReady = issuerFilter === "Amundi" ? catalog !== null
    : issuerFilter === "BNP Paribas" ? bnpData !== null
    : issuerFilter === "iShares" ? isharesData !== null
    : issuerFilter === "Xtrackers" ? xtrackersData !== null
    : catalog !== null || bnpData !== null || isharesData !== null || xtrackersData !== null;
  const filtered = useMemo(() => filterByEligibility(issuerScopedProducts.filter(p => {
    const haystack = [p.name,p.isin,p.ticker,p.wkn,p.exposure].join(" ").toLowerCase();
    return (!search || haystack.includes(search.toLowerCase()))
      && (filters.currency === "Toutes" || p.currency === filters.currency)
      && (filters.venue === "Toutes" || exchangeForProduct(p) === filters.venue)
      && (filters.sfdr === "Toutes" || p.sfdr === filters.sfdr)
      && (filters.exposure === "Toutes" || p.exposure === filters.exposure);
  }), eligibilityFilter, documentedAvIsins, verifiedPeaIsins), [issuerScopedProducts, search, filters, eligibilityFilter, documentedAvIsins, verifiedPeaIsins]);
  const sortedFiltered = useMemo(() => [...filtered].sort((a,b) => {
    const av = parsePerformance(a[performanceSort]);
    const bv = parsePerformance(b[performanceSort]);
    if (av === null && bv === null) return a.name.localeCompare(b.name, "fr");
    if (av === null) return 1;
    if (bv === null) return -1;
    return bv - av;
  }), [filtered, performanceSort]);
  const groups = useMemo(() => groupProducts(sortedFiltered), [sortedFiltered]);
  const visibleGroups = useMemo(() => groups.slice(0, visibleEtfCount), [groups, visibleEtfCount]);
  const visibleEtfs = useMemo(() => sortedFiltered.slice(0, visibleEtfCount), [sortedFiltered, visibleEtfCount]);
  const resultCount = grouped ? groups.length : sortedFiltered.length;
  const visibleResultCount = grouped ? visibleGroups.length : visibleEtfs.length;
  useEffect(() => { setVisibleEtfCount(30); }, [search, filters, performanceSort, grouped, issuerFilter, eligibilityFilter]);
  const currencies = unique(issuerScopedProducts.map(p=>p.currency));
  const venues = unique(issuerScopedProducts.filter(p=>p.issuer==="Amundi").map(p=>exchangeFromTicker(p.ticker)));
  const sfdrs = unique(issuerScopedProducts.map(p=>p.sfdr));
  const exposures = unique(issuerScopedProducts.map(p=>p.exposure));

  const resetFilters = () => { setSearch(""); setFilters(emptyFilters); };
  const hasFilters = search.length > 0 || Object.values(filters).some(v=>v!=="Toutes");
  const nav = [
    { id: "overview" as const, label: "Vue d'ensemble", icon: ChartNoAxesCombined },
    { id: "etfs" as const, label: "Catalogue ETF", icon: Layers3 },
    { id: "epargne-salariale" as const, label: "Épargne salariale", icon: BriefcaseBusiness },
    { id: "assurance" as const, label: "Assurance-vie", icon: ShieldCheck },
    { id: "portfolio" as const, label: "Portefeuille", icon: Wallet },
    { id: "sources" as const, label: "Sources & données", icon: Database },
  ];

  const todayLabel = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const appVersion = "0.11.2";

  return <main className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e=>{e.preventDefault();window.location.hash="overview";setPage("overview");}}><span className="brand-mark">I</span><span>invest<span className="brand-light">pilot</span></span></a>
      <div className="workspace-label">ESPACE PERSONNEL</div>
      <nav>{nav.map(({id,label,icon:Icon})=><button key={id} className={`nav-item ${page===id?"active":""}`} onClick={()=>{window.location.hash=id;setPage(id);}}><Icon size={18}/>{label}</button>)}</nav>
      <div className="sidebar-bottom"><div className="integrity"><ShieldCheck size={17}/><span>Mode factuel activé</span></div><p>Les données non vérifiées ne sont jamais présentées comme des faits.</p><span className="version">VERSION {appVersion}</span></div>
    </aside>
    <section className="main-content">
      <header className="topbar"><div><span className="eyebrow">{page==="etfs"?"UNIVERS D'INVESTISSEMENT":page==="assurance"?"COMPARATEUR DE CONTRATS":page==="portfolio"?"SUIVI PERSONNEL":page==="sources"?"TRAÇABILITÉ":"TABLEAU DE BORD"}</span><h1>{page==="etfs"?(issuerFilter==="Xtrackers"?"Catalogue des ETF Xtrackers":issuerFilter==="iShares"?"Catalogue des ETF iShares":issuerFilter==="BNP Paribas"?"Catalogue des ETF BNP Paribas":issuerFilter==="Tous"?"Catalogue ETF multi-émetteurs":"Catalogue des ETF / ETP Amundi"):page==="epargne-salariale"?"Catalogue de l’épargne salariale":page==="assurance"?"Comparer les assurances-vie":page==="portfolio"?"Votre portefeuille":page==="sources"?"Sources & qualité des données":"Décider sur des faits."}</h1><div className="page-meta"><span>{todayLabel}</span><span className="meta-separator">·</span><span>InvestPilot v{appVersion}</span></div></div><div className="topbar-right"><button className="secondary-button" onClick={()=>void refreshAll()} disabled={refreshing} title="Actualiser toutes les sources disponibles"><RefreshCw size={15} className={refreshing?"spin":""}/>{refreshing?"Actualisation…":"Actualiser les données"}</button><span className="status-dot"/>{refreshing?"Synchronisation en cours":lastRefreshAt?`Actualisé à ${new Date(lastRefreshAt).toLocaleTimeString("fr-FR")}`:catalog?"Catalogue source accessible":"Sources en attente"}<span className="avatar">P</span></div></header>

      {page==="overview"&&<>
        <section className="intro"><div><div className="eyebrow pale">VOTRE COCKPIT D'INVESTISSEMENT</div><h2>Moins d'intuition.<br/><em>Plus de preuves.</em></h2><p>Comparer, comprendre et arbitrer à partir de données vérifiables — jamais à partir de chiffres inventés.</p></div><div className="intro-stamp"><BadgeCheck size={18}/><span>Engagement<br/><strong>zéro donnée inventée</strong></span></div></section>
        <section className="section-heading"><div><span className="eyebrow">SITUATION ACTUELLE</span><h2>Vos indicateurs</h2></div><span className="muted small">En attente de connexion aux sources</span></section>
        <div className="metric-grid"><article className="metric-card"><div className="metric-label">Portefeuille analysé <Wallet size={17}/></div><div className="metric-value">—</div><div className="metric-note">Aucune donnée importée</div></article><article className="metric-card"><div className="metric-label">ETF Amundi <FileSpreadsheet size={17}/></div><div className="metric-value">{catalog?.sourceTotal ?? "—"}</div><div className="metric-note">Catalogue officiel à synchroniser</div></article><article className="metric-card"><div className="metric-label">Dernière actualisation <Activity size={17}/></div><div className="metric-value">—</div><div className="metric-note">Pas de flux de marché connecté</div></article><article className="metric-card"><div className="metric-label">Alertes de fiabilité <CircleAlert size={17}/></div><div className="metric-value">—</div><div className="metric-note">Contrôles en cours de construction</div></article></div>
        <section className="fx-section"><div className="section-heading"><div><span className="eyebrow">REPÈRES DE CHANGE</span><h2>Références quotidiennes BCE</h2></div><button className="secondary-button" onClick={()=>void loadFx()} disabled={fxLoading}><RefreshCw size={14}/> Actualiser</button></div><div className="fx-grid">{fxData?.observations.map(item=><article className="fx-card" key={item.currency}><div className="fx-currency"><Globe2 size={15}/> EUR / {item.currency}</div><strong>{item.status==="ok"&&item.rate!==null?item.rate.toLocaleString("fr-FR",{minimumFractionDigits:4,maximumFractionDigits:4}):"Indisponible"}</strong><small>{item.observationDate?("Référence du "+new Date(item.observationDate+"T00:00:00Z").toLocaleDateString("fr-FR")):"Aucune observation récente"}</small></article>) || <div className="fx-empty">{fxLoading?"Chargement des taux BCE…":fxError||"Données BCE non disponibles"}</div>}</div><p className="fx-source">Source : <a href="https://data.ecb.europa.eu/data/datasets/EXR" target="_blank" rel="noreferrer">Banque centrale européenne</a> · Taux de référence quotidiens, non assimilables à des cours de transaction. Collecte : {fxData?.retrievedAt?new Date(fxData.retrievedAt).toLocaleString("fr-FR"):"en attente"} · Toute observation de plus de 7 jours est masquée.</p></section>
        <section className="section-heading"><div><span className="eyebrow">MÉTHODE</span><h2>Notre règle de décision</h2></div><span className="tag"><ShieldCheck size={14}/> Factuel uniquement</span></section>
        <div className="principle-grid">{[{title:"Source obligatoire",detail:"Chaque chiffre renvoie à une source identifiable.",icon:Database},{title:"Date visible",detail:"La date de collecte et la fraîcheur sont affichées.",icon:Activity},{title:"Fait ≠ analyse",detail:"Observations, calculs et scénarios sont séparés.",icon:ShieldCheck}].map(({title,detail,icon:Icon},i)=><article className="principle-card" key={title}><div className="principle-top"><span>0{i+1}</span><Icon size={19}/></div><h3>{title}</h3><p>{detail}</p></article>)}</div>
        <section className="decision-panel"><div className="decision-icon"><BookOpen size={20}/></div><div><span className="eyebrow">AIDE À LA DÉCISION</span><h2>Aucune recommandation sans éléments vérifiables.</h2><p>Chaque analyse présentera les faits observés, les calculs reproductibles, les limites des données et les risques. Une conclusion pourra être « données insuffisantes ».</p></div><div className="decision-mark"><ArrowUpRight size={20}/><ArrowDownRight size={20}/></div></section>
      </>}

      {page==="etfs"&&<section className="catalog-page">
        <div className="issuer-tabs" aria-label="Filtrer par émetteur"><span className="issuer-tabs-label">ÉMETTEUR</span>{issuerOptions.map(option=><button key={option.label} type="button" className={`${issuerFilter===option.label?"active":""} ${!option.connected?"not-connected":""}`} onClick={()=>{if(option.connected){setIssuerFilter(option.label);if(option.label==="Xtrackers"&&!xtrackersData&&!xtrackersLoading)void loadXtrackersCatalog();if(option.label==="iShares"&&!isharesData&&!isharesLoading)void loadIsharesCatalog();if(option.label==="BNP Paribas"&&!bnpData&&!bnpLoading)void loadBnpCatalog();}}} disabled={!option.connected} title={option.connected?"Afficher les ETF de cet émetteur":"Catalogue non connecté : aucune donnée affichée"} aria-label={option.connected?option.label:`${option.label}, catalogue non connecté`}>{option.label}{!option.connected&&<small> · à connecter</small>}</button>)}<span className="issuer-scope">« Tous » regroupe Amundi, Xtrackers, iShares et BNP Paribas. Sources autres qu'Amundi partielles ; cotations de marché non connectées.</span></div>
        <div className="eligibility-tabs" aria-label="Filtrer par enveloppe"><span className="eligibility-tabs-label">ENVELOPPE / ÉLIGIBILITÉ</span><button type="button" className={eligibilityFilter==="all"?"active":""} onClick={()=>setEligibilityFilter("all")}>Tous les ETF</button><button type="button" className={eligibilityFilter==="assurance-vie"?"active":""} onClick={()=>setEligibilityFilter("assurance-vie")}>Assurance-vie</button><button type="button" className={eligibilityFilter==="pea"?"active":""} onClick={()=>setEligibilityFilter("pea")}>PEA vérifié</button><button type="button" className={eligibilityFilter==="both"?"active":""} onClick={()=>setEligibilityFilter("both")}>Les deux</button></div>
        {eligibilityFilter!=="all"&&<div className="eligibility-notice">{eligibilityFilter==="assurance-vie"?`Liste issue des contrats documentés Lucya CNP / Fortuneo Vie et du compteur officiel Amundi : ${Object.keys(amundiAvContractCounts).length} ISIN indiqués comme référencés dans au moins un contrat (état : ${amundiAvEvidenceStatus}). Le nombre de contrats Amundi est publié par ISIN, sans détail des noms de contrats dans ce tableau.`:eligibilityFilter==="pea"?`Référentiel Amundi officiel : ${verifiedPeaIsins.size} ISIN relevés (état : ${peaEvidenceStatus}). Il ne vaut pas preuve PEA pour les autres émetteurs.`:`Intersection stricte entre les preuves AV (contrats documentés et compteur Amundi) et le filtre PEA officiel Amundi (${verifiedPeaIsins.size} ISIN ; ${peaEvidenceStatus}). Pas d'extrapolation aux autres émetteurs.`}</div>}
        <div className="catalog-intro"><div><span className="eyebrow">{issuerFilter==="Xtrackers"?"XTRACKERS · SOURCE OFFICIELLE":issuerFilter==="iShares"?"ISHARES · SOURCE OFFICIELLE":issuerFilter==="Tous"?"AMUNDI + XTRACKERS + ISHARES + BNP PARIBAS · SOURCES PUBLIQUES":"AMUNDI · SOURCE OFFICIELLE"}</span><h2>Le catalogue, lisible à votre rythme.</h2><p>Produits identifiés par ISIN à partir des sources officielles. Les cotations et cours ne sont affichés que lorsqu'ils sont explicitement récupérés.</p></div><div className="catalog-count"><Layers3 size={19}/><span><strong>{issuerFilter==="Xtrackers"?(xtrackersData?.productCount??"—"):issuerFilter==="iShares"?(isharesData?.productCount??"—"):issuerFilter==="BNP Paribas"?(bnpData?.productCount??"—"):issuerFilter==="Tous"?((catalog?.productCount??products.length)+xtrackersMappedProducts.length+isharesMappedProducts.length+bnpMappedProducts.length):(catalog?.productCount??"—")} produits référencés</strong><small>{catalog?.retrievedAt?new Date(catalog.retrievedAt).toLocaleString("fr-FR"):"Synchronisation non effectuée"}</small></span></div></div>
        <div className="catalog-toolbar"><div className="search-field"><Search size={17}/><input aria-label="Rechercher un ETF" placeholder="Nom, ISIN, ticker, WKN ou indice…" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button className="clear-search" onClick={()=>setSearch("")} aria-label="Effacer">×</button>}</div><button className={`secondary-button ${showFilters?"selected":""}`} onClick={()=>setShowFilters(v=>!v)}><SlidersHorizontal size={16}/> Filtres <ChevronDown size={14}/></button><label className="filter-control sort-control"><span>Trier par rendement</span><select aria-label="Trier les ETF par rendement" value={performanceSort} onChange={e=>setPerformanceSort(e.target.value as "performance1y" | "performanceYtd")}><option value="performance1y">Performance 1 an (décroissant)</option><option value="performanceYtd">Performance depuis le début de l’année</option></select></label><div className="view-switch"><button className={grouped?"chosen":""} onClick={()=>setGrouped(true)}>Par produit</button><button className={!grouped?"chosen":""} onClick={()=>setGrouped(false)}>Par cotation</button></div><button className="refresh-button" onClick={()=>{if(issuerFilter==="Xtrackers")void loadXtrackersCatalog();else if(issuerFilter==="iShares")void loadIsharesCatalog();else if(issuerFilter==="BNP Paribas")void loadBnpCatalog();else if(issuerFilter==="Tous"){void loadCatalog();void loadXtrackersCatalog();void loadIsharesCatalog();void loadBnpCatalog();}else void loadCatalog();}} disabled={loading||xtrackersLoading||isharesLoading||bnpLoading} title="Actualiser le catalogue"><RefreshCw size={16} className={loading||xtrackersLoading||isharesLoading||bnpLoading?"spin":""}/></button></div>
        {showFilters&&<div className="filter-panel">
          <label className="filter-control"><span>Devise de la part</span><select value={filters.currency} onChange={e=>setFilters(p=>({...p,currency:e.target.value}))}><option>Toutes</option>{currencies.map(v=><option key={v}>{v}</option>)}</select></label>
          <label className="filter-control"><span>Place (uniquement si identifiée par le ticker)</span><select value={filters.venue} onChange={e=>setFilters(p=>({...p,venue:e.target.value}))}><option>Toutes</option>{venues.map(v=><option key={v}>{v}</option>)}</select></label>
          <label className="filter-control"><span>Classification SFDR</span><select value={filters.sfdr} onChange={e=>setFilters(p=>({...p,sfdr:e.target.value}))}><option>Toutes</option>{sfdrs.map(v=><option key={v}>{v}</option>)}</select></label>
          <label className="filter-control"><span>Exposition publiée</span><select value={filters.exposure} onChange={e=>setFilters(p=>({...p,exposure:e.target.value}))}><option>Toutes</option>{exposures.map(v=><option key={v}>{v}</option>)}</select></label>
          <button className="reset-button" onClick={resetFilters} disabled={!hasFilters}><FilterX size={15}/> Réinitialiser</button>
        </div>}
        <div className="catalog-summary"><div><strong>{visibleResultCount} résultats affichés sur {resultCount}</strong><span> · {groups.length} ISIN dans le résultat filtré</span></div><span className={`data-status ${issuerFilter==="Amundi"&&catalog?.completeness==="complete"?"verified":"warning"}`}><i/>{issuerFilter==="Amundi"?(catalog?.completeness==="complete"?"Audit complet : total officiel rapproché":"Audit incomplet : exhaustivité non démontrée"):"Couverture partielle : ne pas assimiler à un catalogue exhaustif"}</span></div>
        {issuerFilter==="Amundi"&&catalog&&<div className="catalog-audit-grid" aria-label="Contrôle d’exhaustivité du catalogue Amundi">
          <div><small>Produits annoncés par Amundi</small><strong>{catalog.sourceTotal??"Indisponible"}</strong></div>
          <div><small>ISIN distincts récupérés</small><strong>{catalog.productCount??new Set(products.map(product=>product.isin)).size}</strong></div>
          <div><small>Cotations récupérées</small><strong>{catalog.listingCount??products.length}</strong></div>
          <div><small>Pages récupérées</small><strong>{catalog.pageCount??"Indisponible"}</strong></div>
          <div><small>Pages en échec</small><strong>{catalog.failedPageCount??"Indisponible"}</strong></div>
          <div><small>Pagination</small><strong>{catalog.paginationTruncated===true?"Non terminée":catalog.completeness==="complete"?"Terminée":"Non démontrée"}</strong></div>
          <p>{catalog.completeness==="complete"?"Le nombre d’ISIN distincts récupérés correspond au total officiel et les pages détectées ont été traitées.":"Le total officiel est affiché séparément du nombre d’ISIN réellement récupérés. Tant que les deux ne correspondent pas et que toutes les pages ne sont pas contrôlées, le catalogue reste partiel."}</p>
        </div>}
        {issuerCatalogLoading&&<div className="catalog-message"><RefreshCw className="spin" size={18}/> {issuerFilter==="BNP Paribas"?"Chargement de la sélection publique BNP Paribas…":issuerFilter==="iShares"?"Chargement du catalogue public iShares…":issuerFilter==="Xtrackers"?"Chargement du catalogue public Xtrackers…":issuerFilter==="Amundi"?"Chargement du catalogue officiel Amundi…":"Actualisation des catalogues disponibles…"}</div>}
        {bnpError&&issuerFilter==="BNP Paribas"&&<div className="catalog-error"><CircleAlert size={18}/><span>{bnpError}</span><button onClick={()=>void loadBnpCatalog()}>Réessayer</button></div>}
        {issuerFilter==="BNP Paribas"&&bnpData&&<div className="eligibility-notice">{bnpData.notice} Source : <a href={bnpData.source} target="_blank" rel="noreferrer">sélection particuliers BNP Paribas</a>.</div>}
        {isharesError&&issuerFilter==="iShares"&&<div className="catalog-error"><CircleAlert size={18}/><span>{isharesError}</span><button onClick={()=>void loadIsharesCatalog()}>Réessayer</button></div>}
        {issuerFilter==="iShares"&&isharesData&&<div className="eligibility-notice">{isharesData.notice} Source : <a href={isharesData.source} target="_blank" rel="noreferrer">catalogue public BlackRock/iShares</a>.</div>}
        {xtrackersError&&issuerFilter==="Xtrackers"&&<div className="catalog-error"><CircleAlert size={18}/><span>{xtrackersError}</span><button onClick={()=>void loadXtrackersCatalog()}>Réessayer</button></div>}
        {issuerFilter==="Xtrackers"&&xtrackersData&&<div className="eligibility-notice">{xtrackersData.notice} Source : <a href={xtrackersData.source} target="_blank" rel="noreferrer">recherche officielle Xtrackers</a>.</div>}
        {catalogError&&(issuerFilter==="Amundi"||issuerFilter==="Tous")&&<div className="catalog-error"><CircleAlert size={18}/><span>{catalogError}{issuerFilter==="Tous"?" Les autres émetteurs restent consultables indépendamment.":""}</span><button onClick={()=>void loadCatalog()}>Réessayer Amundi</button></div>}
        {issuerCatalogReady&&<div className="catalog-table-wrap">
          <div className="catalog-table-head"><span>PRODUIT / COTATION</span><span>ISIN</span><span>DEVISE</span><span>FRAIS</span><span>RISQUE (DIC)</span><span>VL / PART</span><span>DATE DE PUBLICATION</span><span>{issuerFilter==="Amundi"?"DERNIER ÉCHANGE Euronext":issuerFilter==="Tous"?"EURONEXT AMUNDI UNIQUEMENT":"COTATION MARCHÉ NON CONNECTÉE"}</span><span>ÉTAT</span></div>
          {grouped?visibleGroups.map(group=><div className="product-group" key={group.isin}>
            <button className="product-parent" onClick={()=>setExpanded(old=>{const next=new Set(old);next.has(group.isin)?next.delete(group.isin):next.add(group.isin);return next;})}><span className="product-name"><span className="expand-icon">{expanded.has(group.isin)?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</span><span><strong>{group.product.name||"Produit sans nom"}</strong><small>{group.product.instrumentType==="ETP"?"ETP":"ETF"} · {group.listings.length} cotation(s) référencée(s) · {group.product.exposure||"Exposition non renseignée"} · Performance 1 an : {group.product.performance1y ?? "non publiée"}{avEvidenceLabel(group.isin) ? ` · ${avEvidenceLabel(group.isin)}` : ""}</small></span></span><span className="mono">{group.isin}</span><span>{group.product.currency||"—"}</span><span>{group.product.ongoingCharges||"—"}</span>{renderRiskIndicator(group.product.riskIndicator)}<span className="nav-value">{group.product.nav ? `${formatAmount(group.product.nav)} ${group.product.currency}` : "Indisponible"}</span><span className="nav-date">{group.product.navDate ? `VL du ${group.product.navDate}` : "Date non publiée"}</span><span className="market-value">{group.product.issuer==="Amundi"?(euronextTrades[group.isin]?.status==="trade_found"?`${formatAmount(euronextTrades[group.isin].price)} ${euronextTrades[group.isin].currency||group.product.currency}`:euronextLoading?"Chargement…":"Indisponible"):"Non connecté"}<small>{group.product.issuer==="Amundi"?(euronextTrades[group.isin]?.tradeTime?new Date(euronextTrades[group.isin].tradeTime!).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"Aucun échange identifié sur 1 h"):"Pas de flux de marché connecté pour cet émetteur"}</small></span><span className="source-tag">SOURCE {group.product.issuer}</span></button>
            {expanded.has(group.isin)&&<div className="listing-detail">{group.listings.map((item,i)=><div className="listing-row" key={item.ticker+"-"+i}><span><strong>{item.ticker}</strong><small>{exchangeForProduct(item)}</small></span><span className="mono">{item.isin}</span><span>{item.currency}</span><span>{item.ongoingCharges||"—"}</span>{renderRiskIndicator(item.riskIndicator)}<span className="nav-value">{item.nav ? `${formatAmount(item.nav)} ${item.currency}` : "Indisponible"}</span><span className="nav-date">{item.navDate ? `VL du ${item.navDate}` : "Date non publiée"}</span><span className="market-value">{item.issuer==="Amundi"?(euronextTrades[item.isin]?.status==="trade_found"?`${formatAmount(euronextTrades[item.isin].price)} ${euronextTrades[item.isin].currency||item.currency}`:euronextLoading?"Chargement…":"Indisponible"):"Non connecté"}<small>{item.issuer==="Amundi"?(euronextTrades[item.isin]?.tradeTime?new Date(euronextTrades[item.isin].tradeTime!).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"Aucun échange identifié sur 1 h"):"Pas de flux de marché connecté pour cet émetteur"}</small></span><span className="source-tag">VL, pas un cours live</span></div>)}</div>}
          </div>):visibleEtfs.map((item,i)=><div className="listing-row standalone" key={item.isin+"-"+item.ticker+"-"+i}><span><strong>{item.name}</strong><small>{item.instrumentType==="ETP"?"ETP":"ETF"} · {item.ticker} · {exchangeForProduct(item)} · Performance 1 an : {item.performance1y ?? "non publiée"}{avEvidenceLabel(item.isin) ? ` · ${avEvidenceLabel(item.isin)}` : ""}</small></span><span className="mono">{item.isin}</span><span>{item.currency}</span><span>{item.ongoingCharges||"—"}</span>{renderRiskIndicator(item.riskIndicator)}<span className="nav-value">{item.nav ? `${item.nav} ${item.currency}` : "Indisponible"}</span><span className="nav-date">{item.navDate ? `VL du ${item.navDate}` : "Date non publiée"}</span><span className="market-value">{item.issuer==="Amundi"&&euronextTrades[item.isin]?.status==="trade_found" ? `${euronextTrades[item.isin].price} ${euronextTrades[item.isin].currency||item.currency}` : item.issuer==="Amundi"&&euronextLoading?"Chargement…":"Indisponible"}<small>{item.issuer==="Amundi"&&euronextTrades[item.isin]?.tradeTime?new Date(euronextTrades[item.isin].tradeTime!).toLocaleString("fr-FR",{timeZone:"Europe/Paris"}):"Aucun échange identifié pour cet émetteur"}</small></span><span className="source-tag">SOURCE {item.issuer}</span></div>)}
          {filtered.length===0&&<div className="catalog-message">Aucun produit ne correspond à ces critères.</div>}
        </div>}
        {!loading&&!catalogError&&catalog&&resultCount>visibleResultCount&&<div className="catalog-pagination"><span>Affichage limité à {visibleResultCount} résultats pour garder le catalogue lisible.</span><button className="secondary-button" onClick={()=>setVisibleEtfCount(count=>Math.min(count+30,resultCount))}>Afficher les {Math.min(30,resultCount-visibleResultCount)} suivants</button></div>}
        {!issuerCatalogLoading&&!issuerCatalogReady&&<div className="catalog-message">{issuerFilter==="BNP Paribas"?"Le catalogue BNP Paribas n’est pas encore chargé.":issuerFilter==="iShares"?"Le catalogue iShares n’est pas encore chargé.":issuerFilter==="Xtrackers"?"Le catalogue Xtrackers n’est pas encore chargé.":"Le catalogue sera chargé au chargement de la page."}</div>}
        {catalog&&(issuerFilter==="Amundi"||issuerFilter==="Tous")&&<div className="catalog-footnote">{euronextError&&<p className="catalog-error">{euronextError}</p>}<p>Transactions Euronext : {euronextLoading?"actualisation…":euronextRetrievedAt?`collectées le ${new Date(euronextRetrievedAt).toLocaleString("fr-FR")}`:"non disponibles"}. Dernier échange Euronext sur la dernière heure, avec un délai de publication maximal annoncé de 15 minutes. Horodatages source UTC ; affichage en heure de Paris. Les absences de transaction ne sont jamais remplacées par une VL. <a href="https://marketdata.euronext.com/data-reporting-service/trades-file" target="_blank" rel="noreferrer">Source Euronext et conditions</a>. <button className="text-button" onClick={()=>void loadEuronext(catalog.products)} disabled={euronextLoading}>Actualiser les échanges</button></p>Source : <a href={catalog.source} target="_blank" rel="noreferrer">outil de recherche Amundi ETF</a>. Collecte : {catalog.retrievedAt?new Date(catalog.retrievedAt).toLocaleString("fr-FR"):"non connue"}. La VL est publiée par Amundi et n'est pas le cours négocié en Bourse. Les cours temps réel ne sont pas encore connectés. Indice de risque : seule la classe publiée dans le DIC officiel est affichée ; les données non vérifiées restent signalées « Non vérifié ». Le SRI PRIIPs et le SRRI UCITS sont distingués et ne sont pas recalculés. Référence réglementaire : <a href="https://eur-lex.europa.eu/eli/reg_del/2017/653/2023-01-01/eng" target="_blank" rel="noreferrer">règlement PRIIPs, annexe III</a>.</div>}
      </section>}

      {page==="assurance"&&<section className="catalog-page">
        <div className="catalog-intro"><div><span className="eyebrow">ASSURANCE-VIE · DONNÉES OUVERTES</span><h2>Comparer les contrats sur leurs chiffres publiés.</h2><p>Frais contractuels, nombre de supports et taux des fonds euros. Les données manquantes restent non renseignées ; aucun score ni classement n'est inventé.</p></div><div className="catalog-count"><ShieldCheck size={19}/><span><strong>{assuranceData?.contractCount??"—"} contrats AV</strong><small>{assuranceData?.retrievedAt?new Date(assuranceData.retrievedAt).toLocaleString("fr-FR"):"Synchronisation non effectuée"}</small></span></div></div>
        <div className="catalog-toolbar"><div className="search-field"><Search size={17}/><input aria-label="Rechercher un contrat d'assurance-vie" placeholder="Contrat, assureur ou courtier…" value={assuranceSearch} onChange={e=>setAssuranceSearch(e.target.value)}/>{assuranceSearch&&<button className="clear-search" onClick={()=>setAssuranceSearch("")} aria-label="Effacer">×</button>}</div><button className="secondary-button" onClick={()=>void loadAssuranceVie()} disabled={assuranceLoading}><RefreshCw size={15} className={assuranceLoading?"spin":""}/> Actualiser</button></div>
        {assuranceLoading&&<div className="catalog-message"><RefreshCw className="spin" size={18}/> Chargement des fichiers publics…</div>}
        {assuranceError&&<div className="catalog-error"><CircleAlert size={18}/><span>{assuranceError}</span><button onClick={()=>void loadAssuranceVie()}>Réessayer</button></div>}
        {assuranceData?.contracts&&<><div className="catalog-summary"><div><strong>{assuranceData.contracts.filter(c=>[c.name,c.insurer,c.distributor].some(v=>v?.toLowerCase().includes(assuranceSearch.toLowerCase()))).length} contrats affichés</strong><span> · Assurance-vie uniquement, PER exclus</span></div><span className="data-status verified"><i/>Sources ouvertes</span></div>
          <div className="catalog-table-wrap insurance-table"><div className="insurance-table-head"><span>CONTRAT / ASSUREUR</span><span>FRAIS VERSEMENT</span><span>GESTION UC</span><span>GESTION €</span><span>ARBITRAGE</span><span>FONDS € 2025</span><span>ETF / SUPPORTS</span><span>MINIMUM</span></div>
          {assuranceData.contracts.filter(c=>[c.name,c.insurer,c.distributor].some(v=>v?.toLowerCase().includes(assuranceSearch.toLowerCase()))).map(c=><div className="insurance-row" key={c.slug}><span><strong>{c.name}</strong><small>{c.insurer??"Assureur non renseigné"}{c.distributor?" · "+c.distributor:""}</small><small>Frais vérifiés : {c.feeCheckedAt??"n.c."} · Taux vérifié : {c.rateCheckedAt??"n.c."}</small><small>{c.contractSourceUrl&&<a href={c.contractSourceUrl} target="_blank" rel="noreferrer">Source tarif</a>} {c.rateSourceUrl&&<a href={c.rateSourceUrl} target="_blank" rel="noreferrer">Source taux</a>}</small><small>Risque des UC : {c.riskSupports.filter(s=>s.riskIndicator!==null).length} indice(s) vérifié(s) / {c.supportCount??"?"} supports annoncés</small>{c.riskSupports.map(s=><small key={s.isin}>{s.name} · {s.isin} : {s.riskIndicator?<><strong>{s.riskIndicator.type} {s.riskIndicator.value}/7</strong> · document assureur du {s.riskIndicator.documentDate} · <a href={s.riskIndicator.sourceUrl} target="_blank" rel="noreferrer">Source assureur</a></>:"Non vérifié"}</small>)}</span><span>{c.entryFeePct===null?"n.c.":c.entryFeePct.toLocaleString("fr-FR")+" %"}</span><span>{c.ucManagementFeePct===null?"n.c.":c.ucManagementFeePct.toLocaleString("fr-FR")+" %"}</span><span>{c.euroManagementFeePct===null?"n.c.":c.euroManagementFeePct.toLocaleString("fr-FR")+" %"}</span><span>{c.arbitrationFeePct===null?"n.c.":c.arbitrationFeePct.toLocaleString("fr-FR")+" %"}</span><span className="nav-value">{c.euroRate2025Pct===null?"2025 : n.c.":"2025 : "+c.euroRate2025Pct.toLocaleString("fr-FR")+" %"}<small>{c.euroRate2024Pct===null?"2024 : n.c.":"2024 : "+c.euroRate2024Pct.toLocaleString("fr-FR")+" %"} · {c.euroFund??"Fonds non précisé"}</small></span><span>{c.etfCount===null?"n.c.":c.etfCount} ETF / {c.supportCount===null?"n.c.":c.supportCount}</span><span>{c.minimumInitialEur===null?"n.c.":c.minimumInitialEur.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" €"}</span></div>)}
          </div>
          <div className="catalog-footnote"><p>Les taux fonds euros 2025 sont nets des frais de gestion du contrat et bruts des prélèvements sociaux ; ils excluent les bonus conditionnels. Ils ne constituent pas des cours boursiers. Les unités de compte n'ont pas de risque unique par contrat : chaque support doit être identifié par ISIN et son propre DIC. Le fonds en euros est traité séparément et ne reçoit pas artificiellement un SRI.</p><p>{assuranceData.methodology} Licence : {assuranceData.sourceLicense}. Collecte InvestPilot : {new Date(assuranceData.retrievedAt??"").toLocaleString("fr-FR")}.</p><p>Sources : <a href={assuranceData.sourceUrls?.fees} target="_blank" rel="noreferrer">frais des contrats</a> · <a href={assuranceData.sourceUrls?.euroRates} target="_blank" rel="noreferrer">taux fonds euros</a> · <a href="https://www.data.gouv.fr/" target="_blank" rel="noreferrer">data.gouv.fr</a>. Les dates de vérification des lignes et les sources des assureurs sont disponibles dans les jeux de données d'origine.</p></div>
        </>}
      </section>}
      {page==="epargne-salariale"&&<section className="catalog-page"><div className="catalog-intro"><div><span className="eyebrow">PEE · PER COLLECTIF · FCPE</span><h2>Un univers distinct des ETF et de l’assurance-vie.</h2><p>Fonds proposés dans les dispositifs d’épargne salariale : FCPE, fonds actions, obligataires, diversifiés et actionnariat salarié. Chaque part sera identifiée par son ISIN.</p></div><div className="catalog-count"><BriefcaseBusiness size={19}/><span><strong>Catalogue dédié</strong><small>Sources publiques à connecter</small></span></div></div><div className="salary-intro-grid"><article><span className="eyebrow">DISPOSITIFS</span><strong>PEE / PEI</strong><p>Plans d’épargne entreprise et interentreprises.</p></article><article><span className="eyebrow">RETRAITE COLLECTIVE</span><strong>PERECO / PERCO</strong><p>Supports accessibles dans les plans collectifs.</p></article><article><span className="eyebrow">FORME DES FONDS</span><strong>FCPE et autres fonds</strong><p>Parts et catégories conservées séparément par ISIN.</p></article></div><div className="salary-source-note"><Database size={18}/><div><strong>Référentiel Amundi / CIES : couverture partielle</strong><p>Les identités et catégories de parts sont rapprochées du registre CIES 2024 et, pour certaines lignes, de la documentation produit Amundi. Le référentiel ne prétend pas couvrir tous les supports distribués par tous les teneurs de compte. VL, performances et frais ne sont pas importés sans valeur datée et vérifiable.</p><a href="https://www.amundi-ee.com/epargnant" target="_blank" rel="noreferrer">Amundi Épargne Salariale</a> · <a href="https://www.ci-es.org/site/wp-content/uploads/2024/09/CIES-Fonds-labellises-septembre-2024-1.pdf" target="_blank" rel="noreferrer">Registre des fonds labellisés CIES 2024</a></div></div><div className="salary-toolbar catalog-toolbar">
          <div className="search-field"><Search size={16}/><input aria-label="Rechercher un fonds d’épargne salariale" placeholder="Nom, ISIN, code AMF ou part…" value={salarySearch} onChange={event=>setSalarySearch(event.target.value)}/>{salarySearch&&<button className="clear-search" onClick={()=>setSalarySearch("")} aria-label="Effacer la recherche">×</button>}</div>
          <label className="filter-control"><span>Classe d’actifs</span><select value={salaryAssetClass} onChange={event=>setSalaryAssetClass(event.target.value)}><option>Toutes</option>{[...new Set(salarySeed.products.map(fund=>fund.assetClass))].sort().map(value=><option key={value}>{value}</option>)}</select></label>
          <label className="filter-control"><span>Type de fonds</span><select value={salaryLegalForm} onChange={event=>setSalaryLegalForm(event.target.value)}><option>Toutes</option>{[...new Set(salarySeed.products.map(fund=>fund.legalForm))].sort().map(value=><option key={value}>{value}</option>)}</select></label>
          <label className="filter-control"><span>Risque</span><select value={salaryRisk} onChange={event=>setSalaryRisk(event.target.value)}><option>Toutes</option>{[...new Set(salarySeed.products.map(fund=>String(fund.riskLevel ?? "Non communiqué")))].sort().map(value=><option key={value}>{value}</option>)}</select></label>
          <label className="filter-control"><span>Fonds solidaire</span><select value={salarySolidarity} onChange={event=>setSalarySolidarity(event.target.value)}><option>Toutes</option><option>Oui</option><option>Non</option></select></label>
          <button className="reset-button" onClick={resetSalaryFilters} disabled={!salarySearch&&! [salaryAssetClass,salaryLegalForm,salaryRisk,salarySolidarity].some(value=>value!=="Toutes")}><FilterX size={15}/> Réinitialiser</button>
        </div>
        <div className="catalog-summary"><div><strong>{salaryFiltered.length} parts affichées sur {salarySeed.products.length}</strong><span> · {salarySeed.coverageNote}</span></div><span className="data-status warning"><i/>Catalogue partiel</span></div>
        <div className="table-wrap salary-table-wrap"><table className="data-table salary-table"><thead><tr><th>Fonds / part</th><th>ISIN</th><th>Classe d’actifs</th><th>Risque</th><th>Solidaire</th><th>VL</th><th>Performance</th><th>Sources</th></tr></thead><tbody>{salaryFiltered.map(fund=><tr key={fund.isin}><td><strong>{fund.name}</strong><small>{fund.legalForm} · {fund.shareClass ? `Part ${fund.shareClass}` : "Catégorie à confirmer"} · Amundi</small></td><td>{fund.isin}</td><td>{fund.assetClass}</td><td>{fund.riskLevel != null ? `${fund.riskLevel}/7` : "Non communiqué"}</td><td>{fund.solidarity === true ? "Oui" : fund.solidarity === false ? "Non" : "Non précisé"}</td><td>{fund.nav !== null && fund.nav !== undefined ? formatAmount(fund.nav) : "Non importée"}</td><td>{fund.performance ?? "Non importée"}</td><td>{fund.source.productPage && <><a href={fund.source.productPage} target="_blank" rel="noreferrer">Fiche Amundi</a> · </>}{fund.source.factsheet && <><a href={fund.source.factsheet} target="_blank" rel="noreferrer">Reporting</a> · </>}{fund.source.keyInformationDocument && <><a href={fund.source.keyInformationDocument} target="_blank" rel="noreferrer">DIC</a> · </>}{fund.source.identityEvidence && <a href={fund.source.identityEvidence} target="_blank" rel="noreferrer">Preuve identité</a>}</td></tr>)}</tbody></table>
        {salaryFiltered.length===0&&<div className="catalog-message">Aucun fonds ne correspond à ces critères.</div>}</div></section>}
      {page==="portfolio"&&<section className="placeholder-page"><Wallet size={24}/><h2>Suivi du portefeuille</h2><p>Cette section sera activée avec l'import des positions et le rapprochement des ISIN.</p></section>}
      {page==="sources"&&<section className="placeholder-page"><Database size={24}/><h2>Sources & qualité des données</h2><p>Catalogue : outil de recherche officiel Amundi. Cotations temps réel : fournisseur de marché et droits de diffusion à configurer. Aucune valeur liquidative n'est assimilée à un cours boursier.</p></section>}
      <FixedHorizontalScrollbar />
      <footer><span>INVESTPILOT · 2026</span><span>Les performances passées ne préjugent pas des performances futures.</span></footer>
    </section>
  </main>;
}
export default App;

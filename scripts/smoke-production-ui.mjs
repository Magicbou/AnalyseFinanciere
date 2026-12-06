import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const baseUrl = process.env.INVESTPILOT_BASE_URL || "https://analysefinanciere.boudas-pascal.workers.dev";
const outputDir = "artifacts";
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 });
const pageErrors = [];
page.on("pageerror", error => pageErrors.push(error.message));

try {
  await page.goto(new URL("/#etfs", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.getByRole("group", { name: "Filtrer par émetteur" }).waitFor({ timeout: 60_000 });
  await page.getByRole("button", { name: "Fortuneo", exact: true }).click();

  await page.waitForFunction(() =>
    document.querySelector(".catalog-count strong")?.textContent?.trim() === "38 produits chargés",
    null,
    { timeout: 60_000 }
  );
  await page.waitForFunction(() =>
    document.querySelectorAll(".listing-row.standalone").length === 38,
    null,
    { timeout: 60_000 }
  );

  const isinValues = (await page.locator(".listing-row.standalone .mono").allTextContents())
    .map(value => value.trim().toUpperCase());
  const uniqueIsins = new Set(isinValues);
  if (isinValues.length !== 38 || uniqueIsins.size !== 38
    || isinValues.some(isin => !/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin))) {
    throw new Error("Fortuneo UI does not render exactly 38 unique valid ISIN rows: " + JSON.stringify({
      rows: isinValues.length, unique: uniqueIsins.size, invalid: isinValues.filter(isin => !/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin))
    }));
  }

  const searchValue = await page.getByRole("textbox", { name: "Rechercher un ETF" }).inputValue();
  const srriValue = await page.getByRole("combobox", { name: "Filtrer par risque SRRI" }).inputValue();
  const allProductsActive = await page.getByRole("button", { name: "Tous les ETF", exact: true }).evaluate(el => el.classList.contains("active"));
  if (searchValue !== "" || srriValue !== "Toutes" || !allProductsActive) {
    throw new Error("Fortuneo selection retained an unintended search or filter: " + JSON.stringify({ searchValue, srriValue, allProductsActive }));
  }
  await page.screenshot({ path: outputDir + "/fortuneo-38-visible.png", fullPage: true });

  await page.goto(new URL("/#epargne-salariale", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll(".salary-risk-chip").length === 68, null, { timeout: 60_000 });
  await page.locator(".salary-history-expanded .history-line-chart").waitFor({ timeout: 180_000 });
  const chartCount = await page.locator(".salary-history-expanded .history-line-chart").count();
  if (chartCount !== 1) throw new Error("Expected one rendered FCPE VL chart, got " + chartCount);
  await page.locator(".salary-history-expanded .history-line-chart").hover({ position: { x: 480, y: 120 } });
  await page.locator(".salary-history-expanded .chart-hover-detail").waitFor({ timeout: 10_000 });
  await page.screenshot({ path: outputDir + "/fcpe-history-chart.png", fullPage: true });

  if (pageErrors.length) throw new Error("Browser page errors: " + JSON.stringify(pageErrors));
  console.log(JSON.stringify({
    status: "passed",
    productionBaseUrl: baseUrl,
    fortuneoVisibleRows: isinValues.length,
    fortuneoUniqueValidIsins: uniqueIsins.size,
    fortuneoSearchEmpty: searchValue === "",
    fortuneoSrriFilter: srriValue,
    fortuneoAllProductsFilterActive: allProductsActive,
    fcpeRiskRows: 68,
    fcpeHistoryChartRendered: chartCount === 1,
    fcpeChartHoverInteractive: true,
    pageErrors
  }, null, 2));
} finally {
  await browser.close();
}

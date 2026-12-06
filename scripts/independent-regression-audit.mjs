import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const fail = message => {
  console.error(`INDEPENDENT AUDIT FAILED: ${message}`);
  process.exitCode = 1;
};
const pass = message => console.log(`INDEPENDENT AUDIT PASS: ${message}`);
const read = path => {
  if (!existsSync(path)) {
    fail(`Required file missing: ${path}`);
    return "";
  }
  return readFileSync(path, "utf8");
};

const pkg = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));
const versionSource = read("src/lib/app-version.ts");
const worker = read("src/worker.ts");
const amundi = read("src/lib/amundi-adjusted-history.ts");
const amundiTests = read("src/lib/amundi-adjusted-history.test.ts");
const ci = read(".github/workflows/ci.yml");

if (pkg.version !== lock.version || pkg.version !== lock.packages?.[""]?.version) {
  fail("package.json and package-lock.json versions do not match.");
} else pass(`package versions synchronized (${pkg.version})`);

if (!versionSource.includes(`APP_VERSION = "${pkg.version}"`)) {
  fail("APP_VERSION is not synchronized with package.json.");
} else pass("runtime application version synchronized");

for (const [label, source, patterns] of [
  ["Amundi adjusted-NAV source", amundi, [
    /countervalorisedAdjustedNAV/i,
    /reconcileAmundiAdjustedNavReturns/,
    /checkedPeriods/,
    /tolerancePp/
  ]],
  ["Worker history integration", worker, [
    /parseAmundiAdjustedNavHistory/,
    /reconcileAmundiAdjustedNavReturns/,
    /amundi_countervalorised_adjusted_nav/
  ]],
  ["Amundi regression tests", amundiTests, [
    /rejects duplicate dates/i,
    /all four chart horizons/i,
    /blocks certification/i
  ]],
  ["existing CI smoke coverage", ci, [
    /api\/market\/history/,
    /countervalorisedAdjustedNAV/,
    /checkedPeriods/
  ]]
]) {
  const missing = patterns.filter(pattern => !pattern.test(source));
  if (missing.length) fail(`${label}: missing required guardrail(s): ${missing.map(String).join(", ")}`);
  else pass(label);
}

for (const scriptName of ["typecheck", "test", "build"]) {
  if (!pkg.scripts?.[scriptName]) fail(`package script is missing: ${scriptName}`);
}
if (["typecheck", "test", "build"].every(name => Boolean(pkg.scripts?.[name]))) {
  pass("typecheck, test and production build scripts are available");
}

let changed = [];
try {
  const base = process.env.GITHUB_BASE_REF;
  if (base) {
    execFileSync("git", ["fetch", "origin", base, "--depth=1"], { stdio: "ignore" });
    changed = execFileSync("git", ["diff", "--name-only", `origin/${base}...HEAD`], { encoding: "utf8" })
      .split("\n").filter(Boolean);
  } else {
    changed = execFileSync("git", ["diff", "--name-only", "HEAD^...HEAD"], { encoding: "utf8" })
      .split("\n").filter(Boolean);
  }
} catch (error) {
  console.error("Could not determine changed files; refusing to silently skip change/test coupling.", error);
  process.exit(1);
}

if (changed.includes("src/lib/amundi-adjusted-history.ts")
  && !changed.includes("src/lib/amundi-adjusted-history.test.ts")) {
  fail("Amundi adjusted-history logic changed without a corresponding test-file change.");
} else {
  pass("critical Amundi logic changes are coupled to regression-test changes");
}

if (changed.includes("src/worker.ts") && !changed.some(path => path.endsWith(".test.ts"))) {
  fail("Worker logic changed without any TypeScript regression-test change.");
} else {
  pass("Worker changes include regression tests, or Worker logic is unchanged");
}

if (process.exitCode) process.exit(process.exitCode);
console.log("Independent regression audit completed successfully.");

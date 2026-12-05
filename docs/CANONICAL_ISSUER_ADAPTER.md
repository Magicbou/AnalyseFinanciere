# Canonical issuer adapter — staged integration

## Purpose
The existing issuer feeds use the legacy Amundi catalogue row shape. This adapter is an additive, non-runtime migration step: existing endpoints and UI continue to use their current contract until a separately reviewed migration is approved.

## Data rules
- A valid ISIN identifies a fund/share class; it does not identify a trading listing.
- Fortuneo is a distributor in its current feed. Its rows are retained as distributor availability and never assigned as the issuer.
- A ticker without a verified MIC remains an unresolved listing candidate. It is not exposed as a confirmed listing.
- Trading currency is not inferred from a share/base currency field.
- Only a source-provided TER is mapped to ongoingChargesPct.
- Identity evidence records source URL, retrieval timestamp and evidence type. Product-page evidence is kept separately from catalogue evidence.
- Invalid ISINs, invalid provenance and conflicting issuer claims are quarantined; no silent issuer overwrite occurs.
- No NAV, performance, SRRI, MIC, trading currency or AV/PEA eligibility is fabricated.

## Independent validation
Every change is checked by separate GitHub-hosted workflows:
1. Independent Code Review: CodeQL security-extended analysis, read-only and no merge/deploy permissions.
2. Independent Test Agent: focused adversarial adapter tests, full Vitest suite, TypeScript, dependency audit and production build.
3. Existing Independent Regression Gate: repository-wide regression policy and exact patch-version checks.

These automated controls supplement, but do not replace, a separate architectural review. Any finding or failed test blocks merge.

## Rollout
1. Canonicalize existing partial feeds in parallel without changing live endpoints.
2. Compare canonical product counts, rejected rows and evidence coverage against each legacy feed.
3. Add source-specific contracts for MIC, ticker, share currency, NAV, performance and eligibility.
4. Only after per-issuer reconciliation, migrate one read path at a time behind an explicit compatibility boundary.
5. Preserve Amundi and employee-savings baselines throughout; no production deployment before independent sign-off.


## First isolated implementation — 2026-12-05
- Added `src/lib/issuer-catalog-canonical.ts` as a pure adapter over the existing partial feed records.
- Added adversarial tests for invalid ISIN, source URL protocol, duplicate evidence, conflicting issuer claims, conflicting TER, distributor/issuer separation and missing MIC.
- The adapter is not called by any API route or UI. It is an isolated migration seam only.
- Validation on commit `310228daa4c1681541641cc68d417df2236c4eb6`:
  - InvestPilot CI: success (typecheck, full test suite, build and Worker/static smoke tests).
  - Independent Regression Gate: success.
  - Independent Test Agent: success (targeted contract tests and full suite).
  - Independent Code Review (CodeQL security-extended): success; SARIF uploaded. A successful analysis run is not interpreted as proof that no findings exist; any published alert must be triaged before merge.
- PR remains draft and no runtime integration or deployment has occurred.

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

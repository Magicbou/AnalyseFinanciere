# Independent regression review policy

## Purpose

This repository uses a separate CI workflow as an independent regression gate. The gate is deliberately separate from the build/deploy workflow and runs on its own GitHub Actions job.

## Mandatory review scope for every pull request

The reviewer must assess both the changed code and the existing behavior that could be affected:

1. Data integrity: source provenance, units, currency, dates, missing values, duplicates, ordering, stale values and explicit unavailable states.
2. Financial calculations: independently recompute returns from the exact displayed series; verify 1, 3, 5 and 10-year windows, endpoint selection, compounding and rounding.
3. Amundi: preserve the distinction between official NAV and adjusted NAV. For the Amundi total-return chart, use the official `countervalorisedAdjustedNAV` series and reconcile all four horizons against official cumulative-performance metrics. Never silently fall back to raw Yahoo prices when validation fails.
4. Issuer isolation: changes for one provider must not alter another issuer's mapping, source, eligibility or display.
5. Portfolio and savings features: verify valuation, risk, performance, contract eligibility and historical views remain available.
6. Storage and quotas: identify every D1 write path; avoid introducing unnecessary writes or unbounded refreshes.
7. Failure behavior: test missing, malformed, duplicated, stale and unavailable upstream data. Invalid data must be rejected or explicitly marked unavailable, never fabricated.
8. Security and dependencies: inspect secrets, unsafe parsing, injection risks, dependency vulnerabilities and permissions.
9. Deployment: confirm version alignment, build artifacts, Worker compatibility and post-deploy health/data checks.

## Decision rules

- Any confirmed data corruption, incorrect financial calculation, security blocker or loss of an existing feature is a BLOCK.
- A failed mandatory test or an unexplained mismatch is a BLOCK.
- Findings must include file/path, line or test, reproduction evidence, severity and a proposed correction.
- Do not approve based only on a successful build.
- The reviewer must not edit code, push commits, merge the PR or deploy production.
- If evidence is insufficient, report NEEDS INVESTIGATION rather than guessing.

## Separation of duties

The implementation author and the independent reviewer are separate roles. The independent GitHub Actions gate is deterministic; it does not pretend to be an AI reviewer and does not require a paid model/API. A future AI reviewer may supplement this gate, but it must never replace the deterministic tests and must have no write or deployment permissions.

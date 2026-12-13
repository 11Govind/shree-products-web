# Regression report

Fixes made on branch `qa/phase-0-audit`, each retested, then the full suite rerun.

| Defect | Fix | Targeted retest | Result |
| --- | --- | --- | --- |
| QA-001 lockfile | Pin `@types/node@^22.20.8` | `npm ci` in a clean copy; CI | Passed (CI run 49082820079) |
| QA-002 headers | `web/public/_headers`; Worker `withPageHeaders()` | SEC-01, SEO-03, SEO-04 | Passed |
| QA-003 body size | `readJson()` 8 KB limit → 413 | API-21 | Passed |
| QA-004 missing files | `not_found_handling: "none"`; Worker 404 for file paths, app shell for routes; `robots.txt` | SEO-01, SEO-02, SEO-03 | Passed |
| QA-005 cart refresh | `cartStorage.ts` (localStorage, validated) | UI-05 + 3 unit tests | Passed |
| QA-006 font | Bundle Anek Latin (OFL) | UI-08, screenshots | Passed |
| QA-007 favicon | `favicon.svg` from brand mark | Lighthouse | Passed (best practices 100) |
| QA-008 status codes | Route table; 405 + Allow; HEAD | API-04, API-22 | Passed |
| QA-009 API headers | Frame and CSP headers on API | SEC-03 | Passed |
| QA-010 memo | Memoised product lists | UI-03, UI-04 | Passed |
| QA-011 runtime crash (introduced by QA-003 fix) | Stop exporting constant | Full E2E | Passed |

## Full reruns

| Run | Unit | E2E | Notes |
| --- | --- | --- | --- |
| Baseline (before fixes) | 24/24 | 31/39 passed, 8 failed | `qa/evidence/e2e-baseline-before-fixes.txt` |
| After first fixes | — | Worker failed to start (QA-011) | Caught by E2E, not by typecheck |
| After QA-011 | 27/27 | 38/39 (SEO-01 still failing) | Led to moving the app fallback into the Worker |
| After fallback change | 27/27 | 39/40 (UI-08) | Real 404 exposed the missing font (QA-006) |
| Final | 27/27 | 40/40 | `qa/evidence/unit-and-build-final.txt`, `qa/evidence/e2e-final-regression.txt` |

No existing behaviour was removed. Prices, delivery rule and nudge text are unchanged (API-10, API-11, UI-03 identical before and after).

# QA bug report

Branch `qa/phase-0-audit`, based on `phase-0-setup` (commit c6c48b7). Tested 13 Dec 2026.

**Environment for all items:** Ubuntu container, Node 22.23.5, npm 10.9.9, Wrangler 4.173.1 (`wrangler dev`, local Miniflare D1 seeded by `migrations/`), Google Chrome via Playwright 1.66.0. No staging or production environment exists yet.

Severity follows the brief: P0 critical, P1 high, P2 medium, P3 low.

## Summary

| ID | Module | Severity | Title | Status | Retest |
| --- | --- | --- | --- | --- | --- |
| QA-001 | Build / CI | P1 | `npm ci` fails: lockfile out of sync | Fixed (c6c48b7) | Passed in CI run 49082820079 |
| QA-002 | Static hosting | P1 | Pages served without security headers (regression from live site) | Fixed | Passed (SEC-01, SEO-03, SEO-04) |
| QA-003 | API | P2 | Request bodies of any size accepted and parsed | Fixed | Passed (API-21) |
| QA-004 | Static hosting / SEO | P2 | Missing files return 200 with the app's HTML | Fixed | Passed (SEO-01, SEO-02) |
| QA-005 | Cart (web) | P2 | Cart lost on page refresh | Fixed | Passed (UI-05) |
| QA-006 | Static assets | P3 | Brand font file missing; failure was hidden by QA-004 | Fixed | Passed (UI-08, Lighthouse) |
| QA-007 | Static assets | P3 | No favicon (console error) | Fixed | Passed (Lighthouse best practices 100) |
| QA-008 | API | P3 | Wrong method returns 404; HEAD on GET routes returns 404 | Fixed | Passed (API-04, API-22) |
| QA-009 | API | P3 | API responses lack frame protection / CSP | Fixed | Passed (SEC-03) |
| QA-010 | Web | P3 | Product lists recomputed on every render | Fixed | Unit + E2E regression passed |
| QA-011 | Worker | P1 (found during fixing) | Worker failed to start after a fix exported a constant | Fixed before commit | Passed (all 40 E2E) |
| QA-012 | Product presentation | P2 | Vegetarian mark from the live site missing | Fixed | UI-01 |
| QA-013 | Security | P2 | No rate limiting on API | Fixed for orders, tracking and admin sign-in | SEC-23 (sign-in) |

No P0 defects were found in the code that exists. Most features in the QA brief are **not built yet**; they are listed as "Not implemented" in QA_TEST_RESULTS.md, not as defects.

## Details

### QA-001 · Build / CI · P1 · `npm ci` fails
- **Preconditions:** PR #1 opened.
- **Steps:** GitHub Actions runs `npm ci`.
- **Expected:** install succeeds.
- **Actual:** `EUSAGE ... lock file's @types/node@18.19.130 does not satisfy @types/node@26.6.12` (CI log, run 49082651719).
- **Root cause:** the lockfile resolved `@types/node` 18, outside the peer ranges of Vite (`^20.19 || >=22.12`) and Vitest (`^22 || >=24`). Local `npm install` tolerated it; `npm ci` does not.
- **Fix:** pinned `@types/node@^22.20.8` and regenerated the lockfile; verified with `npm ci` in a clean copy.
- **Retest:** CI run 49082820079 passed.

### QA-002 · Static hosting · P1 · Missing security headers
- **Steps:** `curl -sI http://localhost:8787/`
- **Expected:** the same headers the live site sends (CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies).
- **Actual:** only `Content-Type` and `Cache-Control` (evidence: `qa/evidence/baseline-api.txt`).
- **Business impact:** would remove clickjacking and script-injection protection the current site already has.
- **Root cause:** no `_headers` file; app routes served by the Worker had no headers either.
- **Fix:** `web/public/_headers` for static files; `withPageHeaders()` in the Worker for page routes. A test checks both CSPs are identical.
- **Retest:** SEC-01, SEO-03, SEO-04 passed.

### QA-003 · API · P2 · Unbounded request body
- **Steps:** POST a 2 MB JSON body to `/api/cart/quote`.
- **Expected:** rejected early.
- **Actual:** 200, body parsed and priced (baseline evidence).
- **Impact:** wastes the free plan's 10 ms CPU per request; easy abuse.
- **Fix:** `readJson()` refuses over 8 KB by `Content-Length` and by actual size → 413.
- **Retest:** API-21 passed.

### QA-004 · Static hosting / SEO · P2 · Missing files return the app page
- **Steps:** GET `/robots.txt`, `/sitemap.xml`, `/fonts/anek-latin.woff2`.
- **Expected:** a real file or 404.
- **Actual:** 200 `text/html` (index.html) for all three.
- **Impact:** search engines read HTML as robots.txt; broken assets are invisible.
- **Root cause:** `not_found_handling: "single-page-application"` serves index.html before the Worker runs.
- **Fix:** `not_found_handling: "none"`; the Worker returns 404 for file-like paths and the app shell for page routes. Added `web/public/robots.txt` (pre-launch `Disallow: /`).
- **Retest:** SEO-01, SEO-02, SEO-03 passed.

### QA-005 · Cart · P2 · Cart lost on refresh
- **Steps:** add 1 banana + 1 chikku; reload.
- **Expected:** cart kept (the live site keeps it in `sessionStorage`).
- **Actual:** quantities reset to 0 (screenshot in Playwright artifacts of the baseline run).
- **Fix:** `web/src/cartStorage.ts` stores SKU → quantity in `localStorage`, validates on load, caps at 20, never stores prices.
- **Retest:** UI-05 and 3 new unit tests passed.

### QA-006 · P3 · Brand font missing
- **Actual:** `/fonts/anek-latin.woff2` did not exist; once QA-004 was fixed it showed as a 404 console error (UI-08 failed).
- **Fix:** bundle Anek Latin (OFL-1.1) from `@fontsource-variable/anek-latin`; its latin-ext file includes ₹.
- **Retest:** UI-08 passed; screenshots show the brand font.

### QA-007 · P3 · No favicon
- **Actual:** `/favicon.ico` 404 logged in Lighthouse.
- **Fix:** `web/public/favicon.svg` from the brand mark and a `<link rel="icon">`.
- **Retest:** Lighthouse best practices 100.

### QA-008 · P3 · Wrong status codes
- **Actual:** GET `/api/cart/quote` → 404; HEAD `/api/products` → 404.
- **Fix:** route table; 405 with `Allow`; HEAD answered for GET routes.
- **Retest:** API-04, API-22 passed.

### QA-009 · P3 · API headers
- **Fix:** API responses add `X-Frame-Options: DENY` and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
- **Retest:** SEC-03 passed.

### QA-010 · P3 · Needless recomputation
- **Root cause:** `active` was a new array on every render, so the summary `useMemo` never cached.
- **Fix:** memoised `active` and `comingSoon`.

### QA-011 · P1 · Worker failed to start (introduced and caught during fixing)
- **Actual:** `Incorrect type for map entry 'MAX_BODY_BYTES'` from workerd; typecheck and unit tests did not catch it.
- **Root cause:** a Worker entry module may only export handlers.
- **Fix:** constant no longer exported. This is why the E2E suite (real runtime) is now in CI.

### QA-012 · P2 · Vegetarian mark missing (fixed)
The live site shows a green vegetarian mark on the hero and fruit photos. The new app and designs do not. To be added in phase 1 with product photos.

### QA-013 · P2 · No rate limiting (fixed for orders, tracking and admin sign-in)
Not needed for read-only catalogue calls; required before checkout, order lookup and reviews exist (Cloudflare rate-limiting rules or a Worker rate-limit binding; check free-plan availability before relying on it).

# QA test results

Executed 13 Dec 2026 on branch `qa/phase-0-audit`. Environment as in QA_BUG_REPORT.md: local Worker and local D1 only; no staging or production exists.

Status values: **Passed**, **Failed**, **Blocked** (cannot run: missing access or tooling), **Not tested**, **Not implemented** (the feature does not exist in the code yet, so there is nothing to test).

## Totals (final run, after fixes)

| Suite | Command | Executed | Passed | Failed |
| --- | --- | --- | --- | --- |
| Unit (Vitest) | `npm test` | 27 | 27 | 0 |
| API + DB integration and browser E2E (Playwright, Chrome) | `PW_CHANNEL=chrome npm run test:e2e` | 40 | 40 | 0 |
| Typecheck, build, local migrations | `npm run check`; `npm run db:reset:local` | 4 | 4 | 0 |
| Lighthouse (mobile, simulated throttling) | see PERFORMANCE_REPORT.md | 1 | 1 | 0 |
| Dependency audit | `npm audit` | 1 | 1 (0 vulnerabilities) | 0 |
| **Total** | | **73** | **73** | **0** |

Before fixes the same E2E suite ran 39 tests: 31 passed, 8 failed (`qa/evidence/e2e-baseline-before-fixes.txt`). Each failure became a defect in QA_BUG_REPORT.md.

Raw output: `qa/evidence/unit-and-build-final.txt`, `qa/evidence/e2e-final-regression.txt`, `qa/evidence/baseline-api.txt`, `qa/evidence/lighthouse-mobile.html`, screenshots in `qa/evidence/screenshots/`.

## Executed tests

### Catalogue and products

| ID | Test | Expected | Actual | Status |
| --- | --- | --- | --- | --- |
| API-01 | GET /api/health | 200 `{ok:true}` | as expected | Passed |
| API-02 | Product list matches the live site | Banana ₹120/100 g, Pineapple ₹160/100 g, Papaya ₹150/100 g, Chikku ₹100/50 g, ingredients as published; delivery ₹80, free from 4 | as expected | Passed |
| API-03 | Coming-soon items | Mango, Jackfruit, Pineapple jam with no packs | as expected | Passed |
| API-04 | HEAD /api/products | 200 | 404 before fix; 200 after | Passed (after QA-008) |
| UI-01 | All fruits shown with ingredients, pack, price | Text as published | as expected | Passed |
| UI-02 | Coming-soon listed without buy buttons | No buttons | as expected | Passed |
| UI-07 | Product API returns 503 | Error message shown | "Could not load products (503)" | Passed |
| — | Invalid product URL `/shop/does-not-exist` | Product page 404 | App shell loads (no product pages yet) | Not implemented |

### Cart and pricing

| ID | Test | Expected | Actual | Status |
| --- | --- | --- | --- | --- |
| API-10 | 2 banana + 1 pineapple | ₹400 + ₹80 = ₹480; nudge with ₹100 pack → ₹500 | as expected | Passed |
| API-11 | One of each | ₹530, free delivery | as expected | Passed |
| API-12 | Tampered price in request | Ignored; ₹120 used | as expected | Passed |
| API-13 | Empty cart | ₹0, no delivery | as expected | Passed |
| API-14–19 | Unknown SKU, SQL-like SKU, 21 packs, −1, 1.5, non-array | 400 with message | as expected | Passed |
| API-20 | Invalid JSON | 400 | as expected | Passed |
| API-21 | 20 KB body | 413 | 200 before fix; 413 after | Passed (after QA-003) |
| API-22 | GET on POST route | 405 + `Allow: POST` | 404 before; 405 after | Passed (after QA-008) |
| API-23 | Unknown API path | 404 JSON | as expected | Passed |
| UI-03 | Add/remove packs | Totals, delivery and nudge update; free at 4 packs; summary hides at 0 | as expected | Passed |
| UI-04 | Bounds | Never below 0 or above 20 | as expected | Passed |
| UI-05 | Refresh keeps cart | Quantities kept | lost before fix; kept after | Passed (after QA-005) |
| UI-06 | Keyboard only | Enter and Space operate buttons | as expected | Passed |
| unit | Pricing rules, rupee formatting (Indian grouping), nudge text, cart storage parsing | 27 assertions groups | all pass | Passed |

### Security, headers, SEO, accessibility, layout

| ID | Test | Status |
| --- | --- | --- |
| SEC-01 | Security headers on pages | Failed before fix; Passed after (QA-002) |
| SEC-02 | No CORS header for foreign origin | Passed |
| SEC-03 | API frame/CSP headers | Failed before; Passed after (QA-009) |
| SEO-01 | Missing file → 404 | Failed before; Passed after (QA-004) |
| SEO-02 | robots.txt is text and blocks indexing pre-launch | Failed before; Passed after |
| SEO-03/04 | Page routes load app with identical CSP | Passed |
| UI-08 | No console errors on load | Failed during fixing (missing font exposed); Passed after QA-006 |
| A11Y-01 | One h1, `lang="en-IN"`, all buttons named | Passed |
| A11Y-02 | Visible focus on quantity buttons | Passed |
| LAY-360x800, 390x844, 412x915, 768x1024, 1366x768 | No sideways scroll; every button ≥ 44 × 44 px; screenshot | Passed (5) |

## Not implemented (nothing to test yet)

Checkout and order creation; duplicate-order prevention; order ID generation; order confirmation; order history and tracking; manual UPI payment instructions and "mark paid"; payment gateway (not chosen; deferred by the owner); cancellations and refunds; stock reservation and oversell protection; admin login, product, inventory, order, shipping and review management; customer reviews and verified-purchase checks; image upload to R2; email/WhatsApp notifications (owner chose WhatsApp links only); individual product pages.

The database schema for these exists (`migrations/0001_init.sql`) and its constraints were applied successfully, but no code path writes orders, payments or reviews yet.

## Blocked

| Area | Reason |
| --- | --- |
| Staging/production tests, Cloudflare D1/R2 permissions, custom domain and SSL, real free-tier usage | No Cloudflare account connected to this project yet |
| D1 backup and restore (Time Travel) | Needs a remote D1 database; not available locally |
| Firefox, Safari, Edge | Only Google Chrome is installed in the test environment; CI installs Chromium only |
| Load testing | No staging environment; local Miniflare numbers would not reflect Cloudflare's network |

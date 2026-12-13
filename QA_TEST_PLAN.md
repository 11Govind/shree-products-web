# QA test plan

## Application map (as built, 13 Dec 2026)

| Layer | What exists | Evidence |
| --- | --- | --- |
| Frontend | React 19 + Vite + TypeScript single page: product list, +/− cart, totals, coming-soon list | `web/src/` |
| Backend | One Cloudflare Worker: `GET /api/health`, `GET /api/products`, `POST /api/cart/quote`; serves the app shell for page routes and 404 for missing files | `worker/src/index.ts` |
| Shared logic | Pricing: ₹80 delivery, free from 4 packs, nudge text, rupee formatting | `shared/pricing.ts` |
| Database | D1 (SQLite): 13 tables, CHECK and UNIQUE constraints, seed of the live catalogue | `migrations/` |
| Storage | R2 binding `IMAGES` declared, not used yet | `wrangler.jsonc` |
| Auth | None yet (plan: Cloudflare Access for admin) | — |
| Payments | None (owner chose manual UPI; gateway deferred) | README |
| Integrations | WhatsApp links only (planned) | README |
| Config | No environment variables or secrets yet; D1 id is a placeholder until a Cloudflare account is connected | `wrangler.jsonc` |
| CI | Typecheck, unit tests, build, local migrations, Playwright E2E | `.github/workflows/ci.yml` |

Hard-coded values to move to settings later: none in code paths; delivery fee and threshold already come from the `settings` table (with the same defaults in `shared/pricing.ts`). No TODO/FIXME comments found.

## Strategy

1. **Unit (Vitest):** pure logic: pricing, validation, cart storage. Fast, run on every push.
2. **API + database integration (Playwright `request`):** the real Worker against a fresh local D1 built from the migrations, so schema, seed and SQL are exercised together.
3. **Browser E2E (Playwright):** customer journeys at phone size, keyboard use, failure states, console errors.
4. **Layout and accessibility:** five viewports from the brief, touch-target size, headings, names, focus.
5. **Security checks:** headers, CORS, input validation, body limits, secret scan, `npm audit`.
6. **Performance:** Lighthouse mobile; bundle and API timings.
7. **Staging (when it exists):** the same E2E suite pointed at a `*.workers.dev` preview with test data only; backup/restore on a separate test database.

Rules: test data only; no real payments; nothing against production; no load tests on free-tier hosting.

## Test inventory

Implemented tests are listed with results in QA_TEST_RESULTS.md (67 automated: 27 unit, 40 E2E). Planned tests per future phase, to be written with the feature:

| Phase | Area | Planned tests |
| --- | --- | --- |
| 1 | Product pages | Each slug renders; unknown slug 404; meta tags and Product JSON-LD; photos with alt text and sizes; vegetarian mark |
| 2 | Admin access | Admin pages and `/api/admin/*` refuse requests without a valid Access token; customers cannot reach admin; no public route creates admins; expired token rejected |
| 2 | Product management | Create, edit, price change, deactivate, invalid data rejected; old orders keep their prices after a price change |
| 2 | Inventory | Restock/adjust logged; `on_hand` never below `reserved`; stock tracking switch |
| 3 | Checkout | Valid order; each missing field; invalid mobile (`[6-9]` + 9 digits) and pincode; double-click and refresh create one order (idempotency key); product deactivated while in cart; stock changes mid-checkout; two buyers for the last pack (one succeeds) |
| 3 | Orders | Unguessable order code; items and prices copied; totals equal sum; customer cannot read another order without code + mobile |
| 3 | Manual UPI | Customer-submitted UTR or screenshot never marks Paid; only admin action does, and it is logged |
| 3 | Rate limits | Checkout, lookup and review endpoints throttle bursts |
| 4 | Shipping | Status moves forward only; India Post number format; tracking page shows timeline; invalid number rejected |
| 5 | Reviews | Only delivered orders; token single use and expiry; one review per product per order; moderation; only approved shown on the right product; photo type/size limits |
| Gateway (later) | Payments | Server-side order creation; signature and webhook verification; failed, pending, duplicate, delayed, out-of-order events; amount tampering; browser closed mid-payment |
| All | Cross-browser | Chrome, Firefox, Safari (WebKit), Edge in CI (add Playwright projects) |
| Staging | Ops | D1 Time Travel restore on a test database; free-tier usage after a day of test traffic |

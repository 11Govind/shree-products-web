# shree-products-web

Online store for **Shree Phalamruta** dried fruit, made by Shree Products in Honnavar, Karnataka.

This repository replaces the current one-page site at https://shree-products.com. The live site is not changed by anything here until the owner approves a cut-over.

## Decisions so far

| Topic | Decision |
| --- | --- |
| Hosting | Cloudflare free plan: one Worker serving the React build as static assets and the API under `/api`, D1 (SQL) and R2 (images) |
| Payments | Manual UPI for now: the customer pays the shop's UPI ID, the owner marks the order Paid in the admin. A payment gateway can be added later; the `payments` tables are already in the schema |
| WhatsApp | `wa.me` links only, as on today's site. No automated messages |
| Domain | Renewed by the owner |
| Delivery rule | India Post, ₹80, free from 4 packs (same as today) |

## Layout

```
web/          React + Vite frontend (TypeScript)
worker/       Cloudflare Worker: /api routes, validation
shared/       Code used by both, e.g. pricing rules (with tests)
migrations/   D1 schema and catalogue seed (real data from the live site)
scripts/      snapshot-live-site.mjs: copies the live site into legacy/
legacy/       Snapshot of the current site (fill with `npm run snapshot:live`)
```

## Getting started

Needs Node 22.

```sh
npm install
npm run snapshot:live        # once: save the current site into legacy/ and commit it
npm run db:migrate:local     # create the local database with the four fruits
npm run dev                  # build the frontend and start the Worker at http://localhost:8787
npm run check                # typecheck, unit tests and build
npm run test:e2e             # browser + API tests against a local Worker and D1
```

During frontend work, `npm run dev:web` gives hot reload and forwards `/api` to a running `wrangler dev`.

## Quality reports

QA_TEST_PLAN.md, QA_TEST_RESULTS.md, QA_BUG_REPORT.md, SECURITY_REPORT.md, PERFORMANCE_REPORT.md, REGRESSION_REPORT.md, PRODUCTION_READINESS.md and TEST_EXECUTION_GUIDE.md, with raw evidence in `qa/evidence/`.

## API (phase 0)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness check |
| GET | `/api/products` | Active and coming-soon products with packs, prices, stock status and the delivery rule |
| POST | `/api/cart/quote` | Re-prices a cart on the server from the database. Prices sent by the browser are ignored. Bodies over 8 KB get 413 |

The full endpoint plan (checkout, orders, tracking, reviews, admin) is in the architecture assessment.

## Preview deployment

The store deploys to a private preview address, `https://shree-products-preview.<your-subdomain>.workers.dev`. It never replaces or changes the live site on shree-products.com:

- The Worker has no routes or custom domain. `scripts/check-preview-only.mjs` stops any deploy if one is added.
- The preview database is a separate D1 database, `shree-products-preview`.
- Search engines are blocked (`noindex` header, `robots.txt`).

`.github/workflows/deploy-preview.yml` deploys on every merge to `main` (or by hand from the Actions tab) once two repository secrets exist:

| Secret | Where to get it |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard → Workers & Pages → Account ID (right-hand side) |
| `CLOUDFLARE_API_TOKEN` | My Profile → API Tokens → Create Token → Custom token with **Account → Workers Scripts: Edit**, **Account → D1: Edit**, **Account → Account Settings: Read**, limited to your account. No zone or Pages permissions. |

On the first run it creates the D1 database and loads the catalogue. Going live on shree-products.com is a separate, later step that needs explicit approval.

Secrets are never committed. Local secrets go in `.dev.vars`, which is git-ignored.

## Orders and admin

- An order is saved in D1 (`orders`, `order_items`, `order_status_history`) before the customer goes to WhatsApp.
- The back office is at `/admin`. It needs a Worker secret named `ADMIN_PASSWORD` (12 or more characters), set in
  Cloudflare under Workers & Pages › shree-products-preview › Settings › Variables and Secrets. Without it the
  admin stays closed. Changing it signs everyone out.
- If an order email fails, the Orders page says so until the next one is sent.
- New-order emails need two Worker secrets: `ALERT_EMAIL` (where to send them) and `RESEND_API_KEY` (from a free Resend
  account opened with that same address). Add both as secrets, not plain variables: a deploy removes plain variables
  that are not in `wrangler.jsonc`. The email has no customer details.
- For local use: `npx wrangler dev --var ADMIN_PASSWORD:any-long-local-password`.
- Ordering, tracking and wrong passwords are rate limited per visitor.

## Roadmap

- **Done:** storefront in the live site's design, cart, checkout with manual UPI, confirmation, tracking, and the
  admin (orders, prices, in stock / sold out).
- **Before go-live:** copy the photos into `web/public/images` and change `PHOTO_BASE` in `web/src/content.ts`
  (the preview loads them from the live site); privacy, returns and delivery-time text; remove noindex.
- **Later:** verified reviews, counted stock, payment gateway.

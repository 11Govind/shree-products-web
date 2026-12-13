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

## Before the first deploy

1. A Cloudflare account in the business's name.
2. `npx wrangler d1 create shree-products` and put the returned id in `wrangler.jsonc`.
3. `npx wrangler r2 bucket create shree-products-images`.
4. `npx wrangler d1 migrations apply shree-products --remote`.
5. Deploy to a `*.workers.dev` preview first. The custom domain moves only after the owner approves.

Secrets are never committed. Local secrets go in `.dev.vars`, which is git-ignored.

## Roadmap

- **Phase 0 (this):** project structure, schema, catalogue API, server-side pricing, CI.
- **Phase 1:** React port of the approved design: home, shop, product pages, cart.
- **Phase 2:** admin (Cloudflare Access) for products, stock and settings.
- **Phase 3:** checkout with manual UPI, order codes, confirmation, WhatsApp link.
- **Phase 4:** shipping status, India Post number, tracking page.
- **Phase 5:** verified reviews with moderation.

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

From December 2026, before the current design (run `npm run test:all` for today's results): QA_TEST_PLAN.md, QA_TEST_RESULTS.md, QA_BUG_REPORT.md, SECURITY_REPORT.md, PERFORMANCE_REPORT.md, REGRESSION_REPORT.md, PRODUCTION_READINESS.md and TEST_EXECUTION_GUIDE.md, with raw evidence in `qa/evidence/`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness check |
| GET | `/api/products` | Active and coming-soon products with packs, prices, stock status and the delivery rule |
| POST | `/api/orders` | Saves an order. The server works out the price; prices from the browser are ignored. Bodies over 8 KB get 413 |
| POST | `/api/orders/track`, `/api/orders/cancel` | Need the order number and the mobile number. Cancelling works until the owner confirms |
| GET, POST | `/api/reviews` | Approved reviews; a new review for a delivered order, with one optional photo |
| POST | `/api/count` | Adds one to an anonymous daily total |
| | `/api/admin/...` | Today, orders, prices, reviews, analytics. Need a sign-in |

## Pages

`worker/src/page.ts` sends every page with its own title, description, sharing card, product data and readable text, and the fruits
and prices inside it. React then takes over. Unknown addresses answer 404. Facts such as the address and FSSAI number are in
`shared/facts.ts`.

Search engines may list pages only when the address is exactly `shree-products.com`. Any other address, such as the preview, answers `noindex`.

## Preview deployment

The store deploys to a private preview address, `https://shree-products-preview.<your-subdomain>.workers.dev`. It never replaces or changes the live site on shree-products.com:

- The Worker has no routes or custom domain. `scripts/check-preview-only.mjs` stops any deploy if one is added.
- The preview database is a separate D1 database, `shree-products-preview`.
- Search engines are told not to list it (`noindex`).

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
- Steps: placed, confirmed by the owner, paid, packed, sent, delivered. The customer can cancel or correct an order until it is confirmed.
- To change a phone number or address, the customer asks on WhatsApp (link on the tracking page) and the owner edits it in the admin,
  until the parcel is sent.
- `/admin` opens Today: what waits for the owner, and since when. An order is called late after the days in `LATE_AFTER_DAYS` (`shared/orders.ts`).
- Orders are listed 25 at a time by the server, with search, days and sorting over all orders. Payment is shown apart from where the parcel is.
  The download holds the orders in the list, with or without names and addresses.
- Marking an order paid saves when, and asks first if no UPI reference is typed or if it is already on another order.
- Delivered is the last step. A refund is recorded apart from the steps, once, for all or part of the total, with a reason. The owner sends the money.
- WhatsApp messages are in `web/src/admin/messages.ts`. The owner can change the text before WhatsApp opens; nothing is sent by the site.
- `/admin/orders/<number>/label` and `/bill` are for printing. The bill is not a GST tax invoice.
- Analytics counts money by the day an order was placed, so it matches the list and the download for the same days. Only orders marked paid
  count as sales. Visits come from `daily_counts` (once per browser tab, days in India) and must not be divided into orders.
- Prices and stock has a switch per fruit. Off shows "Out of stock" in the shop and refuses orders for it. Every price, stock and review change is kept with its time.
- A review can have one photo. The browser makes it small, the server accepts only JPEG up to 300 KB and removes hidden data such as
  the location, and it is stored in D1 (`review_photos`). It shows only after approval, and can be deleted on its own.
- An order can have one photo at any step (`order_photos`). It shows on the tracking page and at `/photo/<random>`, which
  the WhatsApp message links to. A new photo gets a new link. WhatsApp links cannot attach a picture, so the link shows as a preview.
- The message for a confirmed order has the UPI ID and a link to `/pay/<order number>/<amount>`, which shows a code to scan and opens a UPI app.
  The page works only while that order waits for that amount: not before it is confirmed, and not once it is paid or cancelled.
  The UPI ID is `UPI_ID` in `shared/payment.ts`. It is a made-up one for now, and the page says so.
- "Remove customer details" on a finished order deletes the name, phone and address and keeps what was sold.
- No email is sent for a new order. The owner looks at the Orders page, and customers are asked to send their order on WhatsApp.
- For local use: `npx wrangler dev --var ADMIN_PASSWORD:any-long-local-password`.
- Ordering, tracking and wrong passwords are rate limited per visitor.

## Design

The look comes from the pouch: leaf green, the buttery yellow of its label and round lettering (Baloo Tamma 2 with Anek Latin, both under the Open Font
License in `web/public/fonts/OFL.txt`; the files hold only the letters the shop uses, including four Kannada words). A new Kannada word
needs a new font file under a new name, because browsers keep fonts for a year. Each fruit has one solid colour. The bowl photos are the shop's own photos with the background removed.

## Backups

D1 keeps its own history (Time Travel). To see the moments that can be restored, and to go back to one:

```sh
npx wrangler d1 time-travel info shree-products-preview
npx wrangler d1 time-travel restore shree-products-preview --timestamp=<time>   # replaces the whole database: orders since then are lost
```

On the free plan that reaches back 7 days, so also press Download on the Orders page once a week and keep the file somewhere safe.

## Going live, and going back

Not done yet, and only with the owner's approval.

1. Put the real UPI ID in `shared/payment.ts` and pay ₹1 to it once. The owner reads the policy pages and places one test order.
2. Note the current settings of the live Cloudflare Pages project and keep that project.
3. Create a separate production Worker and D1 database, apply the migrations, set the secrets.
4. Move the `shree-products.com` custom domain from the Pages project to the production Worker.
5. Check the home page, one order, tracking and `/sitemap.xml`; then add the site to Google Search Console.

To go back, move the custom domain to the Pages project again. Orders already placed stay in D1 and in the admin on the Worker's own address.

## Later

Payment gateway, Turnstile, counted stock, gift packs, a Kannada version.

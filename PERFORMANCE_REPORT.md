# Performance report

Measured 13 Dec 2026 on the local build (`wrangler dev`, Miniflare). Local numbers show relative cost, not real-world latency over Cloudflare's network.

## Lighthouse 12.8.2, mobile form factor, simulated throttling

Command: `CHROME_PATH=/usr/bin/google-chrome npx lighthouse@12 http://localhost:8789/ --chrome-flags="--headless=new --no-sandbox"`. Full report: `qa/evidence/lighthouse-mobile.html`.

| Metric | Result | Good threshold |
| --- | --- | --- |
| Performance score | 99 | ≥ 90 |
| Accessibility score | 100 | ≥ 90 |
| Best practices score | 100 (96 before the favicon fix) | ≥ 90 |
| SEO score | 63, expected: indexing is deliberately blocked before launch (`noindex`, `Disallow: /`) | ≥ 90 after launch |
| First Contentful Paint | 1.6 s | ≤ 1.8 s |
| Largest Contentful Paint | 1.6 s | ≤ 2.5 s |
| Total Blocking Time (lab stand-in for INP) | 0 ms | ≤ 200 ms |
| Cumulative Layout Shift | 0 | ≤ 0.1 |
| Total page weight | 159 KiB | — |

INP needs real user interaction data; it cannot be measured in a lab run. Measure it with Cloudflare Web Analytics after launch.

## Bundle

| File | Size | Gzip |
| --- | --- | --- |
| JavaScript (React 19 + app) | 229 KB | 73 KB |
| CSS | 2.7 KB | 1.2 KB |
| Fonts (Anek Latin, 3 subsets, loaded only when characters need them) | 12–45 KB each | already compressed |

## API timings (local, 5 runs each)

| Endpoint | Times |
| --- | --- |
| GET /api/products | 4.6–6.5 ms |
| POST /api/cart/quote | 4.9–6.9 ms |

Each request runs at most two D1 queries over 7 products and 4 packs; well within the free plan's 10 ms CPU limit per request.

## Caching

- Hashed build files under `/assets/` are cached for a year (`immutable`).
- `/api/products` is cacheable for 60 seconds; quotes are `no-store`.
- Static files do not run the Worker and do not count toward the 100,000 requests a day on the free plan.

## Not measured

- Product photos: none are in the app yet. When added, serve AVIF/WebP at 800 and 1600 px with width and height set, as the live site does today.
- Real-network latency, load testing and free-tier usage: need a staging deployment.

## Recommendations

1. Keep React but prerender product pages at build time in phase 1 so the first paint does not wait for `/api/products`.
2. Preload only the Latin font subset used above the fold.
3. Re-run Lighthouse in CI against the staging URL once it exists.

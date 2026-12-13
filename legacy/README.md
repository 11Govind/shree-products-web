# Legacy site snapshot

This folder holds a copy of the public website at https://shree-products.com as it was before the rebuild. It is the reference for the new React site and a fallback if the rebuild ever needs to be rolled back.

## How to fill it

The original source code is not available, so the snapshot is taken from the public site:

```sh
npm run snapshot:live
```

This downloads the HTML, CSS, JavaScript, fonts, photos, `favicon.svg`, `robots.txt` and `sitemap.xml` into `legacy/site/` and writes `legacy/manifest.json` with a SHA-256 hash for each file. Only public files are fetched and nothing on the live site is changed. Commit the result.

## What the live site is (observed 13 Dec 2026)

- One static page built with Vite. The script is plain TypeScript compiled to about 10.5 KB of JavaScript (an HTML comment references `src/hero.ts`), with no framework.
- Hosted on Cloudflare Pages (the page carries Cloudflare's "Pages Analytics" snippet).
- Product data, the delivery rule (₹80, free from 4 packs) and the WhatsApp order message are all built in the browser.
- The brand mark is an inline SVG symbol (`#logo-mark`) redrawn from the printed pouch, plus a vegetarian mark (`#veg-mark`). Both are reused in the new site.

The full assessment is in the project's "Reverse engineering and free-tier architecture assessment" document.

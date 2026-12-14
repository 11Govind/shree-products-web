# Test execution guide

Needs Node 22 (see `.nvmrc`).

## Everything, as CI runs it

```sh
npm ci
npm run test:all        # typecheck + unit tests + build + Playwright suite
```

## Individual suites

```sh
npm run typecheck                  # TypeScript, web and worker
npm test                           # Vitest unit tests (shared/, worker/, web/)
npm run build                      # production build into web/dist
npm run db:reset:local             # fresh local D1 from migrations/ (deletes .wrangler/state only)
npm run test:e2e                   # Playwright: starts its own local Worker on port 8788
npx playwright test --project=api  # only API + database tests
npx playwright test -g "UI-05"     # one test by id
npx playwright show-report qa/playwright-report
```

Playwright needs a browser. Either:

- `npx playwright install chromium` (downloads Playwright's Chromium; CI does this), or
- `PW_CHANNEL=chrome npm run test:e2e` to use an installed Google Chrome.

The E2E web server always resets the local database first, so tests start from the seeded catalogue.

## Lighthouse

```sh
npm run db:reset:local && npm run build
npx wrangler dev --port 8789 &
npx lighthouse@12 http://localhost:8789/ --view
```

## Staging (once a Cloudflare account is connected)

Point the suite at a preview deployment with test data only:

1. Deploy to a `*.workers.dev` preview (never the live domain).
2. Seed a separate D1 database for staging.
3. Run Playwright with `baseURL` set to the preview URL and `webServer` disabled.
4. Never run tests, load tests or restores against the production database.

## Where results go

- `qa/playwright-report/`: HTML report (git-ignored; uploaded as a CI artifact).
- `qa/playwright-artifacts/`: screenshots and traces (git-ignored).
- `qa/evidence/`: outputs and screenshots kept as QA evidence (committed).

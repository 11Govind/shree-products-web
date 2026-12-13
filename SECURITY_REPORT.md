# Security report

Scope: code on branch `qa/phase-0-audit` and the local runtime. Authorised, non-destructive checks only; no production system was touched. Guidance: OWASP Top 10 and ASVS level 1 items that apply to the code that exists.

## Summary

No critical or high-severity vulnerabilities remain in the implemented code. One high item (missing security headers, QA-002) was found and fixed. Most OWASP risk areas (authentication, access control, payments, uploads) have **no code yet** and must be reviewed when they are built.

## Findings

| ID | Finding | Severity | Location | Status |
| --- | --- | --- | --- | --- |
| SEC-F1 | Pages served without CSP, HSTS, X-Frame-Options, nosniff, referrer and permissions policies (the live site has them) | High | static assets, Worker page routes | Fixed (QA-002) |
| SEC-F2 | Unbounded request bodies parsed by the API | Medium | `POST /api/cart/quote` | Fixed (QA-003), 8 KB limit, 413 |
| SEC-F3 | No rate limiting | Medium | all `/api/*` | Open; required before checkout/lookup/reviews |
| SEC-F4 | API responses lacked frame protection and CSP | Low | `worker/src/index.ts` | Fixed (QA-009) |
| SEC-F5 | Missing files returned 200 HTML, hiding errors | Low | assets config | Fixed (QA-004) |

### Reproduction (SEC-F1)
`curl -sI http://localhost:8787/` before the fix returned only `Content-Type` and `Cache-Control`. After: CSP `default-src 'self'; script-src 'self'; … frame-ancestors 'none'; object-src 'none'`, HSTS, `X-Frame-Options: DENY`, `nosniff`, `strict-origin-when-cross-origin`, `Permissions-Policy` blocking camera, microphone, geolocation, payment, USB. Tests SEC-01, SEO-03, SEO-04.

## Checks performed

| Area | Result | Evidence |
| --- | --- | --- |
| SQL injection | All queries are constant SQL with no string-built input; SKUs validated by `^[a-z0-9-]{1,40}$` before use | Code review; API-15 |
| XSS | React escapes all rendered values; no `dangerouslySetInnerHTML`; CSP has no `unsafe-inline` for scripts or styles | Code review; SEC-01 |
| Price tampering | Server re-prices from D1; browser prices ignored | API-12 |
| CORS | No `Access-Control-Allow-Origin` sent; other sites cannot read API responses | SEC-02 |
| Secrets in code or bundle | None exist. A grep for api keys, secrets, tokens, passwords, Razorpay and private-key patterns across the repo and `web/dist` matched only the words "tokens" in comments and the `review_tokens` table name. `.dev.vars` and `.env*` are git-ignored | grep, code review |
| Error leakage | 500 responses return a generic message; logs contain only the path and error message, no request bodies or personal data | `worker/src/index.ts` |
| Dependency vulnerabilities | `npm audit`: 0 vulnerabilities | `npm audit` output |
| Cart storage | Only SKU and quantity stored in `localStorage`; validated on load; no personal data | `web/src/cartStorage.ts`, unit tests |
| Database constraints | CHECK constraints on money, quantities (1–20), stock (`on_hand ≥ reserved ≥ 0`), ratings (1–5), statuses; unique order code, payment ids, webhook event id, one review per product per order | `migrations/0001_init.sql`, applied locally |

## Not assessable yet (no code)

Authentication and session management; admin authorisation (plan: Cloudflare Access + JWT check on every admin call); IDOR on orders (plan: order code + mobile); CSRF on state-changing endpoints; payment and webhook verification; file uploads to R2; customer data exposure in admin; D1 and R2 access policies in a real account. Each must be reviewed and tested before the feature ships; tests are listed in QA_TEST_PLAN.md.

## Manual UPI note

With manual UPI, nothing a customer submits (a UTR number or screenshot) may set an order to Paid. Only an authenticated admin action, after checking the bank app, may do so, and it must be logged in `order_status_history`. This is a requirement for phase 3.

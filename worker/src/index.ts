// Cloudflare Worker: serves /api/* and the pages. Built files, photos and
// fonts are sent straight from the ASSETS binding: they do not run this code
// or count toward the free plan's daily requests (see wrangler.jsonc).

import { readPayPath } from "../../shared/payment";
import * as admin from "./admin";
import * as reports from "./reports";
import { listProducts } from "./catalogue";
import { countEvent } from "./counts";
import { HttpError, json, type Env } from "./http";
import { addReview, cancelOrder, listReviews, placeOrder, reviewPhoto, trackOrder } from "./orders";
import { orderPhoto, renderPage, robots, sitemap } from "./page";
import { qrResponse } from "./qr";

// Pages are sent by this Worker. web/public/_headers covers the static files.
const PAGE_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src https://www.instagram.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
};

function withPageHeaders(response: Response, url: URL): Response {
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries(PAGE_HEADERS)) out.headers.set(k, v);
  // Not on a local http:// test server, where Safari would then load nothing.
  if (url.protocol === "https:") out.headers.append("content-security-policy", "upgrade-insecure-requests");
  return out;
}

type Handler = (request: Request, env: Env, param: string) => Promise<Response>;

// Path pattern -> method -> handler. HEAD is answered for every GET route.
// Every /api/admin route except login goes through admin.guard.
const ROUTES: Array<[RegExp, Record<string, Handler>]> = [
  [/^\/api\/health$/, { GET: async () => json({ ok: true }) }],
  [/^\/api\/products$/, { GET: (_request, env) => listProducts(env) }],
  [/^\/api\/orders$/, { POST: placeOrder }],
  [/^\/api\/orders\/track$/, { POST: trackOrder }],
  [/^\/api\/orders\/cancel$/, { POST: cancelOrder }],
  [/^\/api\/reviews$/, { GET: listReviews, POST: addReview }],
  [/^\/api\/reviews\/([0-9a-f-]{36})\/photo$/, { GET: reviewPhoto }],
  [/^\/api\/admin\/reviews\/([0-9a-f-]{36})\/photo$/, { GET: admin.guard(admin.reviewPhoto) }],
  [/^\/api\/count$/, { POST: countEvent }],
  [/^\/api\/admin\/login$/, { POST: admin.login }],
  [/^\/api\/admin\/logout$/, { POST: admin.logout }],
  [/^\/api\/admin\/session$/, { GET: admin.guard(reports.waiting) }],
  [/^\/api\/admin\/today$/, { GET: admin.guard(reports.today) }],
  [/^\/api\/admin\/orders$/, { GET: admin.guard(admin.listOrders) }],
  [/^\/api\/admin\/orders\.csv$/, { GET: admin.guard(admin.exportOrders) }],
  [/^\/api\/admin\/orders\/([A-Z0-9-]{1,20})$/, { GET: admin.guard(admin.getOrder), PATCH: admin.guard(admin.editOrder) }],
  [/^\/api\/admin\/orders\/([A-Z0-9-]{1,20})\/status$/, { POST: admin.guard(admin.moveOrder) }],
  [/^\/api\/admin\/orders\/([A-Z0-9-]{1,20})\/customer$/, { PATCH: admin.guard(admin.editCustomer) }],
  [/^\/api\/admin\/orders\/([A-Z0-9-]{1,20})\/photo$/, { PUT: admin.guard(admin.setOrderPhoto) }],
  [/^\/api\/admin\/orders\/([A-Z0-9-]{1,20})\/confirm$/, { POST: admin.guard(admin.confirmOrder) }],
  [/^\/api\/admin\/orders\/([A-Z0-9-]{1,20})\/remove-details$/, { POST: admin.guard(admin.removeDetails) }],
  [/^\/api\/admin\/reviews$/, { GET: admin.guard(admin.listAllReviews) }],
  [/^\/api\/admin\/reviews\/([0-9a-f-]{36})$/, { PATCH: admin.guard(admin.moderateReview) }],
  [/^\/api\/admin\/analytics$/, { GET: admin.guard(reports.analytics) }],
  [/^\/api\/admin\/variants$/, { GET: admin.guard(admin.listVariants) }],
  [/^\/api\/admin\/variants\/([a-z0-9-]{1,40})$/, { PATCH: admin.guard(admin.editVariant) }],
];

// An address with an extension, such as /favicon.svg, is a file, not a page.
const LOOKS_LIKE_FILE = /\/[^/]+\.[A-Za-z0-9]{1,8}$/;

/** Phones like to start with a capital letter: "/Admin" is /admin. Order numbers are capitals. */
const tidyPath = (path: string): string => path.toLowerCase().replace(/^\/{2,}/, "/").replace(/^(\/order\/|\/pay\/|\/admin\/orders\/)([a-z0-9-]+)/, (_, start: string, code: string) => start + code.toUpperCase());

async function handlePage(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" } });
  }
  if (url.pathname === "/robots.txt") return robots(url);
  if (url.pathname === "/sitemap.xml") return sitemap(env, url);
  if (url.pathname === "/index.html") return Response.redirect(new URL("/", url).href, 301);
  const photo = /^\/photo\/([0-9a-f]{32})\.jpg$/.exec(url.pathname)?.[1];
  if (photo) return orderPhoto(env, photo);
  const path = tidyPath(url.pathname);
  const payment = readPayPath(path.replace(/\.png$/, ""));
  if (payment && url.pathname.endsWith(".png")) return qrResponse(env, payment);
  if (!payment && LOOKS_LIKE_FILE.test(url.pathname)) {
    const file = await env.ASSETS.fetch(request);
    return file.status === 404 ? new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } }) : file;
  }
  // The address is joined as text: resolving "//other.site/x" as a link would leave this site.
  if (path !== url.pathname) return Response.redirect(url.origin + path + url.search, 301);
  return renderPage(request, env, url);
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  for (const [pattern, methods] of ROUTES) {
    const match = pattern.exec(url.pathname);
    if (!match) continue;
    const method = request.method === "HEAD" && methods.GET ? "GET" : request.method;
    const handler = methods[method];
    if (!handler) {
      const allow = Object.keys(methods).flatMap((m) => (m === "GET" ? ["GET", "HEAD"] : [m])).join(", ");
      return json({ error: "Method not allowed." }, 405, { allow });
    }
    // Changes are accepted only from this site's own pages.
    const origin = request.headers.get("origin");
    if (method !== "GET" && origin && origin !== url.origin) return json({ error: "Not allowed." }, 403);
    const response = await handler(request, env, match[1] ?? "");
    return request.method === "HEAD" ? new Response(null, response) : response;
  }
  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      try {
        return withPageHeaders(await handlePage(request, env, url), url);
      } catch (error) {
        console.error("page_failed", url.pathname, String(error));
        return new Response("Please try again in a minute.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "60" } });
      }
    }

    try {
      return await handleApi(request, env, url);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error("api_error", url.pathname, error instanceof Error ? error.message : String(error));
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

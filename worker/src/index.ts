// Cloudflare Worker: serves /api/* and hands every other request to the
// static React build (the ASSETS binding). Static asset requests do not run
// this code and do not count toward the Workers free-plan request quota.

import * as admin from "./admin";
import { cartQuote, listProducts } from "./catalogue";
import { HttpError, json, type Env } from "./http";
import { placeOrder, trackOrder } from "./orders";

// The same headers web/public/_headers sets on static files, for the app
// shell when it is served by the Worker for a page route.
const PAGE_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://shree-products.com; font-src 'self'; connect-src 'self'; frame-src https://www.instagram.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  // Pre-launch: keep search engines out of the preview. Remove at go-live.
  "x-robots-tag": "noindex, nofollow",
};

function withPageHeaders(response: Response): Response {
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries(PAGE_HEADERS)) out.headers.set(k, v);
  return out;
}

type Handler = (request: Request, env: Env, param: string, ctx: ExecutionContext) => Promise<Response>;

// Path pattern -> method -> handler. HEAD is answered for every GET route.
// Every /api/admin route except login goes through admin.guard.
const ROUTES: Array<[RegExp, Record<string, Handler>]> = [
  [/^\/api\/health$/, { GET: async () => json({ ok: true }) }],
  [/^\/api\/products$/, { GET: (_request, env) => listProducts(env) }],
  [/^\/api\/cart\/quote$/, { POST: cartQuote }],
  [/^\/api\/orders$/, { POST: (request, env, _param, ctx) => placeOrder(request, env, ctx) }],
  [/^\/api\/orders\/track$/, { POST: trackOrder }],
  [/^\/api\/admin\/login$/, { POST: admin.login }],
  [/^\/api\/admin\/logout$/, { POST: admin.logout }],
  [/^\/api\/admin\/session$/, { GET: admin.guard(async () => json({ ok: true })) }],
  [/^\/api\/admin\/orders$/, { GET: admin.guard(admin.listOrders) }],
  [/^\/api\/admin\/orders\.csv$/, { GET: admin.guard(admin.exportOrders) }],
  [/^\/api\/admin\/orders\/([A-Z0-9-]{1,20})$/, { GET: admin.guard(admin.getOrder), PATCH: admin.guard(admin.editOrder) }],
  [/^\/api\/admin\/orders\/([A-Z0-9-]{1,20})\/status$/, { POST: admin.guard(admin.moveOrder) }],
  [/^\/api\/admin\/variants$/, { GET: admin.guard(admin.listVariants) }],
  [/^\/api\/admin\/variants\/([a-z0-9-]{1,40})$/, { PATCH: admin.guard(admin.editVariant) }],
];

// A request for a missing file (anything with an extension, e.g. /robots.txt
// or a font) must get a real 404, not the app's index.html.
const LOOKS_LIKE_FILE = /\/[^/]+\.[A-Za-z0-9]{1,8}$/;

async function handleApi(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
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
    const response = await handler(request, env, match[1] ?? "", ctx);
    return request.method === "HEAD" ? new Response(null, response) : response;
  }
  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      // Only reached when no static file matched the path.
      if (LOOKS_LIKE_FILE.test(url.pathname)) {
        return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
      }
      // Page routes such as /shop/dried-papaya load the single-page app.
      const app = await env.ASSETS.fetch(new Request(new URL("/", url), { headers: request.headers }));
      return withPageHeaders(app);
    }

    try {
      return await handleApi(request, env, ctx, url);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error("api_error", url.pathname, error instanceof Error ? error.message : String(error));
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

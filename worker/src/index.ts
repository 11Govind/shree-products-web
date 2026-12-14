// Cloudflare Worker: serves /api/* and hands every other request to the
// static React build (the ASSETS binding). Static asset requests do not run
// this code and do not count toward the Workers free-plan request quota.

import { DEFAULT_DELIVERY, quote, type DeliverySettings, type PricedLine } from "../../shared/pricing";
import { parseQuoteRequest } from "./validate";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
}

interface CatalogueRow {
  product_id: string;
  slug: string;
  name: string;
  short_name: string;
  short_description: string;
  ingredients: string;
  nothing_added: number;
  status: "active" | "coming_soon";
  sort_order: number;
  sku: string | null;
  pack_label: string | null;
  weight_g: number | null;
  price_paise: number | null;
  in_stock: number | null;
}

const API_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "referrer-policy": "strict-origin-when-cross-origin",
};

/** Largest request body the API accepts. A full cart is well under 2 KB. */
const MAX_BODY_BYTES = 8 * 1024;

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Reads a JSON body, refusing anything over MAX_BODY_BYTES before parsing it. */
async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw new HttpError(413, "Request is too large.");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new HttpError(413, "Request is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Body must be JSON.");
  }
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...API_HEADERS, ...extra } });
}

async function deliverySettings(db: D1Database): Promise<DeliverySettings> {
  const { results } = await db
    .prepare("SELECT key, value FROM settings WHERE key IN ('delivery_fee_paise', 'free_delivery_from_packs')")
    .all<{ key: string; value: string }>();
  const map = new Map(results.map((r) => [r.key, Number(r.value)]));
  return {
    deliveryFeePaise: map.get("delivery_fee_paise") ?? DEFAULT_DELIVERY.deliveryFeePaise,
    freeFromPacks: map.get("free_delivery_from_packs") ?? DEFAULT_DELIVERY.freeFromPacks,
  };
}

// A pack is in stock when it is active and either stock is not tracked
// (today's behaviour) or there is unreserved stock left.
const CATALOGUE_SQL = `
  SELECT p.id AS product_id, p.slug, p.name, p.short_name, p.short_description, p.ingredients,
         p.nothing_added, p.status, p.sort_order,
         v.sku, v.pack_label, v.weight_g, v.price_paise,
         CASE WHEN v.id IS NULL THEN NULL
              WHEN v.active = 1 AND (i.track_stock = 0 OR i.on_hand - i.reserved > 0) THEN 1
              ELSE 0 END AS in_stock
  FROM products p
  LEFT JOIN variants v ON v.product_id = p.id
  LEFT JOIN inventory i ON i.variant_id = v.id
  WHERE p.status IN ('active', 'coming_soon')
  ORDER BY p.sort_order, v.price_paise`;

async function listProducts(env: Env): Promise<Response> {
  const [{ results }, delivery] = await Promise.all([
    env.DB.prepare(CATALOGUE_SQL).all<CatalogueRow>(),
    deliverySettings(env.DB),
  ]);
  const products = new Map<string, Record<string, unknown> & { variants: unknown[] }>();
  for (const row of results) {
    let product = products.get(row.product_id);
    if (!product) {
      product = {
        slug: row.slug,
        name: row.name,
        shortName: row.short_name,
        shortDescription: row.short_description,
        ingredients: row.ingredients,
        nothingAdded: row.nothing_added === 1,
        status: row.status,
        variants: [],
      };
      products.set(row.product_id, product);
    }
    if (row.sku) {
      product.variants.push({
        sku: row.sku,
        packLabel: row.pack_label,
        weightG: row.weight_g,
        pricePaise: row.price_paise,
        inStock: row.in_stock === 1,
      });
    }
  }
  return json({ products: [...products.values()], delivery }, 200, { "cache-control": "public, max-age=60" });
}

async function cartQuote(request: Request, env: Env): Promise<Response> {
  const parsed = parseQuoteRequest(await readJson(request));
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  const { results } = await env.DB.prepare(CATALOGUE_SQL).all<CatalogueRow>();
  const sellable = results.filter((r) => r.status === "active" && r.sku && r.in_stock === 1);
  const bySku = new Map(sellable.map((r) => [r.sku as string, r]));

  const lines: PricedLine[] = [];
  for (const { sku, quantity } of parsed.value) {
    const row = bySku.get(sku);
    if (!row) return json({ error: `Not available: ${sku}` }, 400);
    lines.push({
      sku,
      name: row.name,
      packLabel: row.pack_label as string,
      unitPricePaise: row.price_paise as number,
      quantity,
    });
  }
  const cheapest = sellable.length > 0 ? Math.min(...sellable.map((r) => r.price_paise as number)) : null;
  return json(quote(lines, cheapest, await deliverySettings(env.DB)), 200, { "cache-control": "no-store" });
}

// The same headers web/public/_headers sets on static files, for the app
// shell when it is served by the Worker for a page route.
const PAGE_HEADERS: Record<string, string> = {
  "content-security-policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src https://www.instagram.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests",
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

type Handler = (request: Request, env: Env) => Promise<Response>;

// Route table: path -> method -> handler. HEAD is answered for every GET route.
const ROUTES: Record<string, Record<string, Handler>> = {
  "/api/health": { GET: async () => json({ ok: true }, 200, { "cache-control": "no-store" }) },
  "/api/products": { GET: (_request, env) => listProducts(env) },
  "/api/cart/quote": { POST: cartQuote },
};

// A request for a missing file (anything with an extension, e.g. /robots.txt
// or a font) must get a real 404, not the app's index.html.
const LOOKS_LIKE_FILE = /\/[^/]+\.[A-Za-z0-9]{1,8}$/;

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const methods = ROUTES[url.pathname];
  if (!methods) return json({ error: "Not found." }, 404);
  const method = request.method === "HEAD" && methods.GET ? "GET" : request.method;
  const handler = methods[method];
  if (!handler) {
    const allow = Object.keys(methods).flatMap((m) => (m === "GET" ? ["GET", "HEAD"] : [m])).join(", ");
    return json({ error: "Method not allowed." }, 405, { allow });
  }
  const response = await handler(request, env);
  return request.method === "HEAD" ? new Response(null, response) : response;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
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
      return await handleApi(request, env, url);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error("api_error", url.pathname, error instanceof Error ? error.message : String(error));
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

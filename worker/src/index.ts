// Cloudflare Worker: serves /api/* and hands every other request to the
// static React build (the ASSETS binding). Static asset requests do not run
// this code and do not count toward the Workers free-plan request quota.

import { DEFAULT_DELIVERY, quote, type DeliverySettings, type PricedLine } from "../../shared/pricing";
import { parseQuoteRequest } from "./validate";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  IMAGES: R2Bucket;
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
  "referrer-policy": "strict-origin-when-cross-origin",
};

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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Body must be JSON." }, 400);
  }
  const parsed = parseQuoteRequest(body);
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    try {
      if (url.pathname === "/api/health" && request.method === "GET") {
        return json({ ok: true }, 200, { "cache-control": "no-store" });
      }
      if (url.pathname === "/api/products" && request.method === "GET") return await listProducts(env);
      if (url.pathname === "/api/cart/quote" && request.method === "POST") return await cartQuote(request, env);
      return json({ error: "Not found." }, 404);
    } catch (error) {
      console.error("api_error", url.pathname, error instanceof Error ? error.message : String(error));
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

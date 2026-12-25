// Products and prices from D1. The only place prices are read for orders.

import { DEFAULT_DELIVERY, quote, type DeliverySettings, type PricedLine, type Quote } from "../../shared/pricing";
import type { ShopText } from "../../shared/orders";
import { HttpError, json, type Env } from "./http";
import { parseQuoteRequest } from "./validate";

export interface ProductData {
  slug: string;
  name: string;
  shortName: string;
  shortDescription: string;
  ingredients: string;
  howToEnjoy: string;
  storageNote: string;
  nothingAdded: boolean;
  status: "active" | "coming_soon";
  variants: Array<{ sku: string; packLabel: string; weightG: number; pricePaise: number; inStock: boolean }>;
}
export interface CatalogueData {
  products: ProductData[];
  delivery: DeliverySettings;
  shop: ShopText;
}

interface CatalogueRow {
  product_id: string;
  slug: string;
  name: string;
  short_name: string;
  short_description: string;
  ingredients: string;
  how_to_enjoy: string;
  storage_note: string;
  nothing_added: number;
  status: "active" | "coming_soon";
  sort_order: number;
  variant_id: string | null;
  sku: string | null;
  pack_label: string | null;
  weight_g: number | null;
  price_paise: number | null;
  in_stock: number | null;
}

const TEXT_KEYS = { delivery_time_text: "deliveryTime", returns_policy_text: "returnsPolicy", grievance_name: "grievanceName", grievance_contact: "grievanceContact" } as const;

export async function shopSettings(db: D1Database): Promise<{ delivery: DeliverySettings; shop: ShopText }> {
  const { results } = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const map = new Map(results.map((r) => [r.key, r.value]));
  const number = (key: string, fallback: number) => {
    const value = Number(map.get(key) || Number.NaN);
    return Number.isInteger(value) && value >= 0 ? value : fallback;
  };
  const shop = Object.fromEntries(Object.entries(TEXT_KEYS).map(([key, name]) => [name, map.get(key) ?? ""])) as unknown as ShopText;
  return {
    delivery: {
      deliveryFeePaise: number("delivery_fee_paise", DEFAULT_DELIVERY.deliveryFeePaise),
      freeFromPacks: number("free_delivery_from_packs", DEFAULT_DELIVERY.freeFromPacks),
    },
    shop,
  };
}

/** Saves the owner's texts. Unknown names are ignored. */
export async function saveShopText(env: Env, body: Record<string, unknown>): Promise<void> {
  const changes = Object.entries(TEXT_KEYS).flatMap(([key, name]) => {
    const value = body[name];
    return typeof value === "string"
      ? [
          env.DB.prepare("INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(
            key,
            value.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().slice(0, 2000),
          ),
        ]
      : [];
  });
  if (changes.length > 0) await env.DB.batch(changes);
}

// A pack is in stock when it is active and either stock is not tracked
// (today's behaviour) or there is unreserved stock left.
const CATALOGUE_SQL = `
  SELECT p.id AS product_id, p.slug, p.name, p.short_name, p.short_description, p.ingredients, p.how_to_enjoy, p.storage_note,
         p.nothing_added, p.status, p.sort_order,
         v.id AS variant_id, v.sku, v.pack_label, v.weight_g, v.price_paise,
         CASE WHEN v.id IS NULL THEN NULL
              WHEN v.active = 1 AND (i.track_stock = 0 OR i.on_hand - i.reserved > 0) THEN 1
              ELSE 0 END AS in_stock
  FROM products p
  LEFT JOIN variants v ON v.product_id = p.id
  LEFT JOIN inventory i ON i.variant_id = v.id
  WHERE p.status IN ('active', 'coming_soon')
  ORDER BY p.sort_order, v.price_paise`;

/** Everything the shop needs to draw itself: also embedded in each page. */
export async function catalogue(env: Env): Promise<CatalogueData> {
  const [{ results }, { delivery, shop }] = await Promise.all([env.DB.prepare(CATALOGUE_SQL).all<CatalogueRow>(), shopSettings(env.DB)]);
  const products = new Map<string, ProductData>();
  for (const row of results) {
    let product = products.get(row.product_id);
    if (!product) {
      product = {
        slug: row.slug,
        name: row.name,
        shortName: row.short_name,
        shortDescription: row.short_description,
        ingredients: row.ingredients,
        howToEnjoy: row.how_to_enjoy,
        storageNote: row.storage_note,
        nothingAdded: row.nothing_added === 1,
        status: row.status,
        variants: [],
      };
      products.set(row.product_id, product);
    }
    if (row.sku) {
      product.variants.push({
        sku: row.sku,
        packLabel: row.pack_label as string,
        weightG: row.weight_g as number,
        pricePaise: row.price_paise as number,
        inStock: row.in_stock === 1,
      });
    }
  }
  return { products: [...products.values()], delivery, shop };
}

export async function listProducts(env: Env): Promise<Response> {
  return json(await catalogue(env), 200, { "cache-control": "public, max-age=60" });
}

interface PricedCart {
  quote: Quote;
  variantIds: Map<string, string>;
}

/** Prices a cart from the database. Prices sent by the browser are never read. */
export async function priceCart(env: Env, body: unknown): Promise<PricedCart> {
  const parsed = parseQuoteRequest(body);
  if (!parsed.ok) throw new HttpError(400, parsed.error);

  const [{ results }, { delivery }] = await Promise.all([env.DB.prepare(CATALOGUE_SQL).all<CatalogueRow>(), shopSettings(env.DB)]);
  const sellable = results.filter((r) => r.status === "active" && r.sku && r.in_stock === 1);
  const bySku = new Map(sellable.map((r) => [r.sku as string, r]));

  const lines: PricedLine[] = [];
  const variantIds = new Map<string, string>();
  for (const { sku, quantity } of parsed.value) {
    const row = bySku.get(sku);
    if (!row) {
      const name = results.find((r) => r.sku === sku)?.name;
      throw new HttpError(name ? 409 : 400, name ? `${name} is sold out for now.` : `Not available: ${sku}`);
    }
    variantIds.set(sku, row.variant_id as string);
    lines.push({
      sku,
      name: row.name,
      packLabel: row.pack_label as string,
      unitPricePaise: row.price_paise as number,
      quantity,
    });
  }
  const cheapest = sellable.length > 0 ? Math.min(...sellable.map((r) => r.price_paise as number)) : null;
  return { quote: quote(lines, cheapest, delivery), variantIds };
}

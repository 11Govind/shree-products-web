// Placing and tracking orders. Orders are saved in D1 before the customer is
// sent to WhatsApp, so an order is never lost if the message is not sent.

import { checkCustomer, normalisePhone, TRACK_STEPS, type Customer, type OrderLine, type OrderStatus, type Receipt } from "../../shared/orders";
import type { Quote } from "../../shared/pricing";
import { alertOwner } from "./alert";
import { priceCart } from "./catalogue";
import { countHit, HttpError, json, readJson, type Env } from "./http";
import { parseQuoteRequest, type QuoteRequestLine } from "./validate";

const PLACE_LIMIT = { name: "order", max: 30, windowSeconds: 3600 };
const TRACK_LIMIT = { name: "track", max: 40, windowSeconds: 900 };

// Same alphabet and shape as the live site's codes: SP-MMDD-XXXX.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function orderCode(now = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60_000).toISOString();
  let tail = "";
  while (tail.length < 4) {
    const byte = crypto.getRandomValues(new Uint8Array(1))[0] as number;
    if (byte < 248) tail += ALPHABET[byte % 31];
  }
  return `SP-${ist.slice(5, 7)}${ist.slice(8, 10)}-${tail}`;
}

interface OrderRow {
  id: string;
  code: string;
  status: OrderStatus;
  created_at: string;
  subtotal_paise: number;
  delivery_paise: number;
  total_paise: number;
  city: string;
  pincode: string;
  tracking_number: string | null;
}

export async function orderLines(env: Env, orderId: string): Promise<OrderLine[]> {
  const { results } = await env.DB.prepare(
    `SELECT v.sku, i.product_name AS name, i.pack_label AS packLabel, i.unit_price_paise AS unitPricePaise, i.quantity
     FROM order_items i JOIN variants v ON v.id = i.variant_id WHERE i.order_id = ?1 ORDER BY i.rowid`,
  )
    .bind(orderId)
    .all<OrderLine>();
  return results;
}

async function receipt(env: Env, row: OrderRow): Promise<Receipt> {
  return {
    code: row.code,
    status: row.status,
    createdAt: row.created_at,
    lines: await orderLines(env, row.id),
    subtotalPaise: row.subtotal_paise,
    deliveryPaise: row.delivery_paise,
    totalPaise: row.total_paise,
  };
}

interface SavedOrder extends OrderRow {
  customer_name: string;
  phone: string;
  address_line1: string;
  address_line2: string;
  state: string;
}

function sameDetails(saved: SavedOrder, lines: OrderLine[], customer: Customer, wanted: QuoteRequestLine[]): boolean {
  const packs = (list: Array<{ sku: string; quantity: number }>) =>
    list.filter((l) => l.quantity > 0).map((l) => `${l.sku}=${l.quantity}`).sort().join();
  return (
    saved.customer_name === customer.name && saved.phone === customer.phone && saved.address_line1 === customer.addressLine1 &&
    saved.address_line2 === customer.addressLine2 && saved.city === customer.city && saved.state === customer.state &&
    saved.pincode === customer.pincode && packs(lines) === packs(wanted)
  );
}

/** Everything about an order that has been checked and priced, ready to save. */
interface NewOrder {
  key: string;
  customer: Customer;
  quote: Quote;
  deliveryPaise: number;
  variantIds: Map<string, string>;
}

const findByKey = (env: Env, key: string) => env.DB.prepare("SELECT * FROM orders WHERE client_key = ?1").bind(key).first<SavedOrder>();

export async function placeOrder(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const body = await readJson(request);
  const key = body.clientKey;
  if (typeof key !== "string" || !/^[0-9a-f-]{36}$/.test(key)) throw new HttpError(400, "Missing order key.");
  const { customer, errors } = checkCustomer(body.customer);
  if (Object.keys(errors).length > 0) return json({ error: "Please check the highlighted details.", fields: errors }, 422);
  const wanted = parseQuoteRequest(body);
  if (!wanted.ok) throw new HttpError(400, wanted.error);

  // The same key again means the reply to an earlier try was lost. The same
  // details: return that order. Changed details: correct it.
  const isRepeatOf = async (saved: SavedOrder) => sameDetails(saved, await orderLines(env, saved.id), customer, wanted.value);
  const earlier = await findByKey(env, key);
  if (earlier && (await isRepeatOf(earlier))) return json({ order: await receipt(env, earlier) });

  await countHit(request, env, PLACE_LIMIT);

  const { quote, variantIds } = await priceCart(env, body);
  if (quote.packs === 0) throw new HttpError(400, "Your order is empty.");
  // The customer must have seen the price they are ordering at.
  if (body.expectedTotalPaise !== quote.totalPaise) {
    return json({ error: "A price has changed. Please check the new total and place the order again.", quote }, 409);
  }
  const order: NewOrder = { key, customer, quote, variantIds, deliveryPaise: quote.delivery.kind === "fee" ? quote.delivery.amountPaise : 0 };

  if (!earlier) {
    const source = typeof body.source === "string" && /^[a-z0-9_.-]{1,24}$/.test(body.source) ? body.source : null;
    if (await createOrder(env, order, source)) {
      const created = await receipt(env, await mustFind(env, key));
      ctx.waitUntil(alertOwner(env, created, "New", new URL(request.url).origin));
      return json({ order: created }, 201);
    }
  }
  // Either a retry, or the same order arrived twice at once and the other won.
  const saved = earlier ?? (await mustFind(env, key));
  if (!earlier && (await isRepeatOf(saved))) return json({ order: await receipt(env, saved) });
  await correctOrder(env, saved, order);
  const corrected = await receipt(env, await mustFind(env, key));
  ctx.waitUntil(alertOwner(env, corrected, "Corrected", new URL(request.url).origin));
  return json({ order: corrected });
}

async function mustFind(env: Env, key: string): Promise<SavedOrder> {
  const saved = await findByKey(env, key);
  if (!saved) throw new Error("order_not_saved");
  return saved;
}

/** Saves a new order. Returns false when an order with this key already exists. */
async function createOrder(env: Env, { key, customer, quote, deliveryPaise, variantIds }: NewOrder, source: string | null): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = crypto.randomUUID();
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO orders (id, code, client_key, customer_name, phone, address_line1, address_line2, city, state, pincode,
                               subtotal_paise, delivery_paise, total_paise, payment_mode, source_ref)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'manual_upi', ?14)`,
        ).bind(
          id, orderCode(), key, customer.name, customer.phone, customer.addressLine1, customer.addressLine2, customer.city,
          customer.state, customer.pincode, quote.subtotalPaise, deliveryPaise, quote.totalPaise, source,
        ),
        ...insertItems(env, id, quote.lines, variantIds),
        env.DB.prepare(
          "INSERT INTO order_status_history (id, order_id, from_status, to_status, actor) VALUES (?1, ?2, NULL, 'pending', 'customer')",
        ).bind(crypto.randomUUID(), id),
      ]);
      return true;
    } catch (error) {
      const message = String(error);
      if (message.includes("orders.client_key")) return false;
      if (!message.includes("orders.code")) throw error; // code already used: draw another
    }
  }
  throw new Error("order_not_saved");
}

/** Replaces the details of an order the owner has not acted on yet. */
async function correctOrder(env: Env, saved: SavedOrder, { customer, quote, deliveryPaise, variantIds }: NewOrder): Promise<void> {
  // Every statement acts only while the order is still new.
  const [updated] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE orders SET customer_name = ?2, phone = ?3, address_line1 = ?4, address_line2 = ?5, city = ?6, state = ?7, pincode = ?8,
         subtotal_paise = ?9, delivery_paise = ?10, total_paise = ?11, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?1 AND status = 'pending'`,
    ).bind(
      saved.id, customer.name, customer.phone, customer.addressLine1, customer.addressLine2, customer.city, customer.state,
      customer.pincode, quote.subtotalPaise, deliveryPaise, quote.totalPaise,
    ),
    env.DB.prepare("DELETE FROM order_items WHERE order_id = ?1 AND EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND status = 'pending')").bind(saved.id),
    ...insertItems(env, saved.id, quote.lines, variantIds),
    env.DB.prepare(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
       SELECT ?1, id, status, status, 'Order details corrected', 'customer' FROM orders WHERE id = ?2 AND status = 'pending'`,
    ).bind(crypto.randomUUID(), saved.id),
  ]);
  if (updated?.meta.changes !== 1) {
    throw new HttpError(409, `Order ${saved.code} is already being handled. Please message us on WhatsApp to change it.`);
  }
}

function insertItems(env: Env, orderId: string, lines: OrderLine[], variantIds: Map<string, string>): D1PreparedStatement[] {
  return lines.map((line) =>
    env.DB.prepare(
      `INSERT INTO order_items (order_id, variant_id, product_name, pack_label, unit_price_paise, quantity)
       SELECT id, ?2, ?3, ?4, ?5, ?6 FROM orders WHERE id = ?1 AND status = 'pending'`,
    ).bind(orderId, variantIds.get(line.sku) as string, line.name, line.packLabel, line.unitPricePaise, line.quantity),
  );
}

/** Needs both the order code and the mobile number it was placed with. */
export async function trackOrder(request: Request, env: Env): Promise<Response> {
  await countHit(request, env, TRACK_LIMIT);
  const body = await readJson(request);
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  const row = await env.DB.prepare("SELECT * FROM orders WHERE code = ?1 AND phone = ?2")
    .bind(code, normalisePhone(body.phone))
    .first<OrderRow>();
  if (!row) throw new HttpError(404, "No order matches that code and mobile number.");

  const { results } = await env.DB.prepare(
    `SELECT to_status AS status, MAX(at) AS at FROM order_status_history
     WHERE order_id = ?1 AND from_status IS NOT to_status GROUP BY to_status`,
  )
    .bind(row.id)
    .all<{ status: OrderStatus; at: string }>();
  const times = new Map(results.map((r) => [r.status, r.at]));
  times.set("pending", row.created_at); // undoing a payment must not move it
  const reached = TRACK_STEPS.indexOf(row.status);
  return json({
    order: await receipt(env, row),
    city: row.city,
    pincode: row.pincode,
    trackingNumber: row.tracking_number,
    closedAt: reached === -1 ? (times.get(row.status) ?? null) : null,
    steps: TRACK_STEPS.map((status, i) => ({ status, done: i <= reached, at: i <= reached ? (times.get(status) ?? null) : null })),
  });
}

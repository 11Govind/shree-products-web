// Placing and tracking orders. Orders are saved in D1 before the customer is
// sent to WhatsApp, so an order is never lost if the message is not sent.

import { checkCustomer, normalisePhone, TRACK_STEPS, type OrderLine, type OrderStatus, type Receipt } from "../../shared/orders";
import { priceCart } from "./catalogue";
import { countHit, HttpError, json, readJson, type Env } from "./http";

const PLACE_LIMIT = { name: "order", max: 30, windowSeconds: 3600 };
const TRACK_LIMIT = { name: "track", max: 40, windowSeconds: 900 };

// Same alphabet and shape as the live site's codes: SP-MMDD-XXXX.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function orderCode(now = new Date()): string {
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

export async function placeOrder(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const key = body.clientKey;
  if (typeof key !== "string" || !/^[0-9a-f-]{36}$/.test(key)) throw new HttpError(400, "Missing order key.");

  const existing = () => env.DB.prepare("SELECT * FROM orders WHERE client_key = ?1").bind(key).first<OrderRow>();
  const already = await existing();
  if (already) return json({ order: await receipt(env, already) });

  const { customer, errors } = checkCustomer(body.customer);
  if (Object.keys(errors).length > 0) return json({ error: "Please check the highlighted details.", fields: errors }, 422);

  await countHit(request, env, PLACE_LIMIT);

  const { quote, variantIds } = await priceCart(env, body);
  if (quote.packs === 0) throw new HttpError(400, "Your order is empty.");
  // The customer must have seen the price they are ordering at.
  if (body.expectedTotalPaise !== quote.totalPaise) {
    return json({ error: "A price has changed. Please check the new total and place the order again.", quote }, 409);
  }

  const delivery = quote.delivery.kind === "fee" ? quote.delivery.amountPaise : 0;
  const source = typeof body.source === "string" && /^[a-z0-9_.-]{1,24}$/.test(body.source) ? body.source : null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const id = crypto.randomUUID();
    const code = orderCode();
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO orders (id, code, client_key, customer_name, phone, address_line1, address_line2, city, state, pincode,
                               subtotal_paise, delivery_paise, total_paise, payment_mode, source_ref)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'manual_upi', ?14)`,
        ).bind(
          id, code, key, customer.name, customer.phone, customer.addressLine1, customer.addressLine2, customer.city,
          customer.state, customer.pincode, quote.subtotalPaise, delivery, quote.totalPaise, source,
        ),
        ...quote.lines.map((line) =>
          env.DB.prepare(
            `INSERT INTO order_items (order_id, variant_id, product_name, pack_label, unit_price_paise, quantity)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
          ).bind(id, variantIds.get(line.sku) as string, line.name, line.packLabel, line.unitPricePaise, line.quantity),
        ),
        env.DB.prepare(
          "INSERT INTO order_status_history (id, order_id, from_status, to_status, actor) VALUES (?1, ?2, NULL, 'pending', 'customer')",
        ).bind(crypto.randomUUID(), id),
      ]);
    } catch (error) {
      const message = String(error);
      if (message.includes("orders.client_key")) break; // the same order arrived twice at once
      if (message.includes("orders.code")) continue; // code already used: draw another
      throw error;
    }
    break;
  }
  const saved = await existing();
  if (!saved) throw new Error("order_not_saved");
  return json({ order: await receipt(env, saved) }, 201);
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
    "SELECT to_status AS status, MAX(at) AS at FROM order_status_history WHERE order_id = ?1 GROUP BY to_status",
  )
    .bind(row.id)
    .all<{ status: OrderStatus; at: string }>();
  const times = new Map(results.map((r) => [r.status, r.at]));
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

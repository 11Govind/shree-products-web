// Placing and tracking orders. Orders are saved in D1 before the customer is
// sent to WhatsApp, so an order is never lost if the message is not sent.

import { checkCustomer, normalisePhone, readOrderCode, TRACK_STEPS, type Customer, type OrderLine, type OrderStatus, type Receipt, type TrackStep } from "../../shared/orders";
import type { Payment } from "../../shared/payment";
import type { Quote } from "../../shared/pricing";
import { priceCart } from "./catalogue";
import { countHit, HttpError, json, readJson, type Env } from "./http";
import { cleanPhoto, MAX_PHOTO_BODY, photoResponse } from "./photo";
import { parseWantedPacks, type WantedPack } from "./validate";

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
  confirmed_at: string | null;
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

function sameDetails(saved: SavedOrder, lines: OrderLine[], customer: Customer, wanted: WantedPack[]): boolean {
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

export async function placeOrder(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const key = body.clientKey;
  if (typeof key !== "string" || !/^[0-9a-f-]{36}$/.test(key)) throw new HttpError(400, "Missing order key.");
  const { customer, errors } = checkCustomer(body.customer);
  if (Object.keys(errors).length > 0) return json({ error: "Please check the highlighted details.", fields: errors }, 422);
  const wanted = parseWantedPacks(body);
  if (!wanted.ok) throw new HttpError(400, wanted.error);

  // The same key again means the reply to an earlier try was lost. The same
  // details: return that order. Changed details: correct it.
  const isRepeatOf = async (saved: SavedOrder) => sameDetails(saved, await orderLines(env, saved.id), customer, wanted.value);
  const earlier = await findByKey(env, key);
  if (earlier && (await isRepeatOf(earlier))) return json({ order: await receipt(env, earlier) });

  await countHit(request, env, PLACE_LIMIT);

  const { quote, variantIds } = await priceCart(env, wanted.value);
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
      return json({ order: created }, 201);
    }
  }
  // Either a retry, or the same order arrived twice at once and the other won.
  const saved = earlier ?? (await mustFind(env, key));
  if (!earlier && (await isRepeatOf(saved))) return json({ order: await receipt(env, saved) });
  await correctOrder(env, saved, order);
  const corrected = await receipt(env, await mustFind(env, key));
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
       WHERE id = ?1 AND status = 'pending' AND confirmed_at IS NULL`,
    ).bind(
      saved.id, customer.name, customer.phone, customer.addressLine1, customer.addressLine2, customer.city, customer.state,
      customer.pincode, quote.subtotalPaise, deliveryPaise, quote.totalPaise,
    ),
    env.DB.prepare("DELETE FROM order_items WHERE order_id = ?1 AND EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND status = 'pending' AND confirmed_at IS NULL)").bind(saved.id),
    ...insertItems(env, saved.id, quote.lines, variantIds),
    env.DB.prepare(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
       SELECT ?1, id, status, status, 'Order details corrected', 'customer' FROM orders WHERE id = ?2 AND status = 'pending' AND confirmed_at IS NULL`,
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
       SELECT id, ?2, ?3, ?4, ?5, ?6 FROM orders WHERE id = ?1 AND status = 'pending' AND confirmed_at IS NULL`,
    ).bind(orderId, variantIds.get(line.sku) as string, line.name, line.packLabel, line.unitPricePaise, line.quantity),
  );
}

async function findByCodeAndPhone(env: Env, body: Record<string, unknown>): Promise<OrderRow> {
  const code = readOrderCode(body.code);
  const phone = normalisePhone(body.phone);
  // Orders whose details were removed have an empty phone, so an empty one must never match.
  const row = code && /^[6-9]\d{9}$/.test(phone)
    ? await env.DB.prepare("SELECT * FROM orders WHERE code = ?1 AND phone = ?2").bind(code, phone).first<OrderRow>()
    : null;
  if (!row) throw new HttpError(404, "No order matches that number and mobile number.");
  return row;
}

async function tracking(env: Env, row: OrderRow): Promise<Record<string, unknown>> {
  const [history, photo, items] = await Promise.all([
    env.DB.prepare(
      `SELECT to_status AS status, MAX(at) AS at FROM order_status_history
       WHERE order_id = ?1 AND from_status IS NOT to_status GROUP BY to_status`,
    )
      .bind(row.id)
      .all<{ status: OrderStatus; at: string }>(),
    env.DB.prepare("SELECT token FROM order_photos WHERE order_id = ?1").bind(row.id).first<{ token: string }>(),
    row.status === "delivered"
      ? env.DB.prepare(
          `SELECT DISTINCT p.slug, p.name, EXISTS (SELECT 1 FROM reviews r WHERE r.order_id = ?1 AND r.product_id = p.id) AS reviewed
           FROM order_items i JOIN variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id WHERE i.order_id = ?1 ORDER BY p.sort_order`,
        )
          .bind(row.id)
          .all<{ slug: string; name: string; reviewed: number }>()
      : null,
  ]);
  const times = new Map<string, string | null>(history.results.map((r) => [r.status, r.at]));
  times.set("placed", row.created_at);
  times.set("confirmed", row.confirmed_at);
  const closed = row.status === "cancelled" || row.status === "refunded";
  const reached = row.status === "pending" ? (row.confirmed_at ? 1 : 0) : TRACK_STEPS.indexOf(row.status as TrackStep);
  return {
    order: await receipt(env, row),
    confirmed: row.confirmed_at !== null,
    canCancel: row.status === "pending" && row.confirmed_at === null,
    city: row.city,
    pincode: row.pincode,
    trackingNumber: row.tracking_number,
    orderPhoto: photo?.token ?? null,
    closedAt: closed ? (times.get(row.status) ?? null) : null,
    steps: TRACK_STEPS.map((step, i) => ({ step, done: i <= reached, at: i <= reached ? (times.get(step) ?? null) : null })),
    reviewable: (items?.results ?? []).map((p) => ({ ...p, reviewed: p.reviewed === 1 })),
  };
}

/** Paid, cancelled, unknown and changed amounts all look the same from outside. */
export async function isAwaitingPayment(env: Env, { code, amountPaise }: Payment): Promise<boolean> {
  const sql = "SELECT 1 FROM orders WHERE code = ?1 AND total_paise = ?2 AND status = 'pending' AND confirmed_at IS NOT NULL";
  return (await env.DB.prepare(sql).bind(code, amountPaise).first()) !== null;
}

/** Needs both the order code and the mobile number it was placed with. */
export async function trackOrder(request: Request, env: Env): Promise<Response> {
  await countHit(request, env, TRACK_LIMIT);
  return json(await tracking(env, await findByCodeAndPhone(env, await readJson(request))));
}

/** A customer may cancel until the owner has confirmed the order. */
export async function cancelOrder(request: Request, env: Env): Promise<Response> {
  await countHit(request, env, TRACK_LIMIT);
  const body = await readJson(request);
  const row = await findByCodeAndPhone(env, body);
  const [, updated] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, actor)
       SELECT ?1, id, status, 'cancelled', 'customer' FROM orders WHERE id = ?2 AND status = 'pending' AND confirmed_at IS NULL`,
    ).bind(crypto.randomUUID(), row.id),
    env.DB.prepare(
      `UPDATE orders SET status = 'cancelled', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?1 AND status = 'pending' AND confirmed_at IS NULL`,
    ).bind(row.id),
  ]);
  const now = await findByCodeAndPhone(env, body);
  if (updated?.meta.changes !== 1) {
    if (now.status === "cancelled") return json(await tracking(env, now)); // a second tap, or a lost reply
    throw new HttpError(409, "We have already confirmed this order, so it can't be cancelled here. Please message us on WhatsApp.");
  }
  return json(await tracking(env, now));
}

const plain = (value: unknown, max: number): string =>
  typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim().slice(0, max) : "";

/** Only someone holding a delivered order can review, once per fruit. Shown after the owner approves it. */
export async function addReview(request: Request, env: Env): Promise<Response> {
  await countHit(request, env, TRACK_LIMIT);
  const body = await readJson(request, MAX_PHOTO_BODY);
  const row = await findByCodeAndPhone(env, body);
  if (row.status !== "delivered") throw new HttpError(409, "You can review an order once it has been delivered.");
  const { rating } = body;
  const firstName = plain(body.firstName, 40);
  if (!Number.isInteger(rating) || (rating as number) < 1 || (rating as number) > 5) throw new HttpError(400, "Choose 1 to 5 stars.");
  if (!firstName) throw new HttpError(400, "Please enter the first name to show with your review.");
  const photo = typeof body.photo === "string" ? cleanPhoto(body.photo) : undefined;
  if (photo === null) throw new HttpError(400, "That photo cannot be used. Please choose another, or send the review without one.");
  const id = crypto.randomUUID();
  const review = env.DB.prepare(
    `INSERT INTO reviews (id, order_id, product_id, rating, body, first_name)
     SELECT ?1, i.order_id, p.id, ?4, ?5, ?6 FROM order_items i JOIN variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
     WHERE i.order_id = ?2 AND p.slug = ?3 LIMIT 1 ON CONFLICT (order_id, product_id) DO NOTHING`,
  ).bind(id, row.id, plain(body.slug, 60), rating, plain(body.text, 1000), firstName);
  const [added] = await env.DB.batch([
    review,
    ...(photo ? [env.DB.prepare("INSERT INTO review_photos (review_id, jpeg) SELECT id, ?2 FROM reviews WHERE id = ?1").bind(id, photo)] : []),
  ]);
  if (added?.meta.changes !== 1) throw new HttpError(409, "You have already reviewed this fruit, or it was not in this order.");
  return json(await tracking(env, row), 201);
}

export async function listReviews(_request: Request, env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT r.id, p.slug, p.name AS product, r.rating, r.body AS text, r.first_name AS firstName, r.admin_reply AS reply, r.created_at AS at,
            EXISTS (SELECT 1 FROM review_photos f WHERE f.review_id = r.id) AS photo
     FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.status = 'approved' ORDER BY r.created_at DESC LIMIT 60`,
  ).all<{ photo: number }>();
  // Never kept by browsers: a review the owner hides must be gone at the next look.
  return json({ reviews: results.map((r) => ({ ...r, photo: r.photo === 1 })) });
}

/** The photo of a review that is shown in the shop. */
export async function reviewPhoto(_request: Request, env: Env, id: string): Promise<Response> {
  const row = await env.DB.prepare("SELECT f.jpeg FROM review_photos f JOIN reviews r ON r.id = f.review_id WHERE r.id = ?1 AND r.status = 'approved'").bind(id).first<{ jpeg: string }>();
  if (!row) throw new HttpError(404, "Not found.");
  return photoResponse(row.jpeg, "public, max-age=3600");
}

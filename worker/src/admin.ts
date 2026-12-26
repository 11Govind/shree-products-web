// The admin back office API. One owner password (a Worker secret), a session
// cookie the page's scripts cannot read, and a log line for every change.

import { ADDRESS_OPEN, canMove, checkCustomer, isOrderStatus, JOBS, normalisePhone, paymentName, readOrderCode, type Job, type OrderStatus } from "../../shared/orders";
import { addDays, dayStart, indiaDay, isDay } from "../../shared/dates";
import { formatRupees } from "../../shared/pricing";
import { cleanPhoto, MAX_PHOTO_BODY, photoResponse } from "./photo";
import { clearHits, countHit, hex, HttpError, json, readJson, sha256, type Env } from "./http";
import { orderLines } from "./orders";
import { JOB_SQL, SINCE_SQL } from "./reports";

const COOKIE = "__Host-shree_admin";
const SESSION_SECONDS = 12 * 60 * 60;
const MIN_PASSWORD = 12;
const LOGIN_LIMIT = { name: "login", max: 10, windowSeconds: 900 };
const PAGE_SIZE = 25;

type Handler = (request: Request, env: Env, param: string) => Promise<Response>;

function password(env: Env): string {
  const value = env.ADMIN_PASSWORD ?? "";
  if (value.length < MIN_PASSWORD) {
    throw new HttpError(503, `The admin is not set up yet. Add an ADMIN_PASSWORD secret of ${MIN_PASSWORD} or more characters.`);
  }
  return value;
}

const cookie = (value: string, maxAge: number) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;

function tokenFrom(request: Request): string {
  const match = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})(?:;|$)`).exec(request.headers.get("cookie") ?? "");
  return match?.[1] ?? "";
}

// The password is part of the hash, so changing it signs everyone out.
const sessionHash = (env: Env, token: string) => sha256(`${password(env)}:${token}`);

async function samePassword(given: string, expected: string): Promise<boolean> {
  const encode = (text: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const [a, b] = await Promise.all([encode(given), encode(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

export async function login(request: Request, env: Env): Promise<Response> {
  const expected = password(env);
  await countHit(request, env, LOGIN_LIMIT); // before the password is looked at
  const body = await readJson(request);
  const given = typeof body.password === "string" ? body.password : "";
  if (!(await samePassword(given, expected))) throw new HttpError(401, "That password is not right.");
  await clearHits(request, env, LOGIN_LIMIT);
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const now = Math.floor(Date.now() / 1000);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at < ?1").bind(now),
    env.DB.prepare("INSERT INTO admin_sessions (token_sha256, expires_at) VALUES (?1, ?2)").bind(await sessionHash(env, token), now + SESSION_SECONDS),
  ]);
  return json({ ok: true }, 200, { "set-cookie": cookie(token, SESSION_SECONDS) });
}

export async function logout(request: Request, env: Env): Promise<Response> {
  const token = tokenFrom(request);
  if (token) await env.DB.prepare("DELETE FROM admin_sessions WHERE token_sha256 = ?1").bind(await sessionHash(env, token)).run();
  return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
}

/** Lets a request through only with a live admin session. */
export function guard(handler: Handler): Handler {
  return async (request, env, param) => {
    const token = tokenFrom(request);
    const hash = await sessionHash(env, token);
    const session = token
      ? await env.DB.prepare("SELECT 1 AS ok FROM admin_sessions WHERE token_sha256 = ?1 AND expires_at > ?2")
          .bind(hash, Math.floor(Date.now() / 1000))
          .first()
      : null;
    if (!session) throw new HttpError(401, "Please sign in.");
    return handler(request, env, param);
  };
}

const text = (value: unknown, max: number): string | undefined =>
  typeof value === "string" ? value.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : undefined;

type Bind = string | number;

/** The orders the owner asked for: which list, what to search for, and which days. Used by the list and by the download, so the two always agree. */
function orderFilter(params: URLSearchParams): { everyJob: string; binds: Bind[]; job: string } {
  const typed = (params.get("q") ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  // An order number or phone number is found however it was copied, such as "+91 98765 43210".
  const search = readOrderCode(typed) ?? (/^[\d\s+()-]{4,}$/.test(typed) ? normalisePhone(typed) : typed);
  const where = ["1"];
  const binds: Bind[] = [];
  const bind = (value: Bind) => `?${binds.push(value)}`;
  if (search) {
    const like = `LIKE ${bind(`%${search.replace(/[\\%_]/g, "\\$&")}%`)} ESCAPE '\\'`;
    where.push(`(o.code ${like} OR o.phone ${like} OR o.customer_name ${like})`);
  }
  const [from, to] = [params.get("from"), params.get("to")];
  if (isDay(from)) where.push(`o.created_at >= ${bind(dayStart(from))}`);
  if (isDay(to)) where.push(`o.created_at < ${bind(dayStart(addDays(to, 1)))}`);
  // Fixed words only: nothing typed ever becomes part of the SQL.
  const job = JOBS.find((j) => j === params.get("show"));
  return { everyJob: where.join(" AND "), binds, job: job ? `${JOB_SQL} = '${job}'` : "1" };
}

const SORTS: Record<string, string> = { new: "o.created_at DESC, o.rowid DESC", old: "o.created_at, o.rowid", big: "o.total_paise DESC, o.rowid DESC" };

export async function listOrders(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const { everyJob, binds, job } = orderFilter(params);
  const page = Math.min(100_000, Math.max(1, Math.trunc(Number(params.get("page") ?? "1")) || 1));
  const [orders, counted] = await env.DB.batch([
    env.DB.prepare(
      `SELECT o.code, o.status, o.customer_name AS name, o.phone, o.city, o.total_paise AS totalPaise, o.refund_paise AS refundPaise, o.created_at AS createdAt,
              o.confirmed_at IS NOT NULL AS confirmed, o.shipped_at AS shippedAt, o.delivered_at AS deliveredAt, ${SINCE_SQL} AS since,
              (SELECT SUM(quantity) FROM order_items WHERE order_id = o.id) AS packs
       FROM orders o WHERE ${everyJob} AND ${job} ORDER BY ${SORTS[params.get("sort") ?? "new"] ?? SORTS.new} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    ).bind(...binds),
    env.DB.prepare(`SELECT ${JOB_SQL} AS job, COUNT(*) AS n, SUM(${job}) AS shown FROM orders o WHERE ${everyJob} GROUP BY 1`).bind(...binds),
  ]);
  const counts = Object.fromEntries(JOBS.map((j) => [j, 0])) as Record<Job, number>;
  let matching = 0;
  for (const row of (counted?.results ?? []) as Array<{ job: Job; n: number; shown: number }>) {
    counts[row.job] = row.n;
    matching += row.shown;
  }
  const rows = (orders?.results ?? []) as Array<{ confirmed: number }>;
  return json({ orders: rows.map((o) => ({ ...o, confirmed: o.confirmed === 1 })), counts, page, pages: Math.max(1, Math.ceil(matching / PAGE_SIZE)), matching });
}

const ORDER_SQL = `SELECT id, code, status, customer_name AS name, phone, address_line1 AS addressLine1, address_line2 AS addressLine2,
  city, state, pincode, subtotal_paise AS subtotalPaise, delivery_paise AS deliveryPaise, total_paise AS totalPaise,
  payment_reference AS paymentReference, tracking_number AS trackingNumber, admin_note AS adminNote, source_ref AS source,
  confirmed_at AS confirmedAt, details_removed_at AS detailsRemovedAt, created_at AS createdAt,
  paid_at AS paidAt, shipped_at AS shippedAt, delivered_at AS deliveredAt,
  refunded_at AS refundedAt, refund_paise AS refundPaise, refund_reason AS refundReason, refund_reference AS refundReference FROM orders WHERE code = ?1`;

type AdminOrder = { id: string; status: OrderStatus } & Record<string, unknown>;

async function findOrder(env: Env, code: string): Promise<AdminOrder> {
  const order = await env.DB.prepare(ORDER_SQL).bind(code).first<AdminOrder>();
  if (!order) throw new HttpError(404, "No such order.");
  return order;
}

export async function getOrder(_request: Request, env: Env, code: string): Promise<Response> {
  const { id, ...order } = await findOrder(env, code);
  const [lines, photo, history, customer, sameReference] = await Promise.all([
    orderLines(env, id),
    env.DB.prepare("SELECT token FROM order_photos WHERE order_id = ?1").bind(id).first<{ token: string }>(),
    env.DB.prepare(
      'SELECT from_status AS "from", to_status AS "to", note, actor, at FROM order_status_history WHERE order_id = ?1 ORDER BY at DESC, rowid DESC',
    )
      .bind(id)
      .all(),
    // Orders whose customer details were removed have an empty phone, and belong to no one.
    order.phone
      ? env.DB.prepare(
          `SELECT COUNT(*) AS orders, SUM(paid_at IS NOT NULL) AS paid, COALESCE(SUM(CASE WHEN paid_at IS NOT NULL THEN total_paise - COALESCE(refund_paise, 0) END), 0) AS spentPaise,
                  MAX(CASE WHEN code != ?2 THEN created_at END) AS lastOther FROM orders WHERE phone = ?1`,
        )
          .bind(order.phone, code)
          .first()
      : null,
    ordersWithReference(env, order.paymentReference as string | null, code),
  ]);
  return json({ ...order, lines, orderPhoto: photo?.token ?? null, history: history.results, customer, sameReference });
}

/** Other orders with the same UPI reference. One payment can be for two orders, but it is usually a slip. */
async function ordersWithReference(env: Env, reference: string | null, code: string): Promise<string[]> {
  if (!reference) return [];
  const { results } = await env.DB.prepare("SELECT code FROM orders WHERE payment_reference = ?1 AND code != ?2 ORDER BY created_at DESC LIMIT 5").bind(reference, code).all<{ code: string }>();
  return results.map((r) => r.code);
}

interface Details {
  paymentReference: string | null;
  trackingNumber: string | null;
  adminNote: string | null;
  /** Names of the details that differ from what is saved, for the history. */
  changed: string;
}

/** Reads the editable details. null means "not sent": keep what is saved. */
function readDetails(body: Record<string, unknown>, order: AdminOrder): Details {
  const paymentReference = text(body.paymentReference, 60) ?? null;
  const trackingNumber = text(body.trackingNumber, 40) ?? null;
  const adminNote = text(body.adminNote, 1000) ?? null;
  const changed = [
    ["payment reference", paymentReference, order.paymentReference],
    ["tracking number", trackingNumber, order.trackingNumber],
    ["private note", adminNote, order.adminNote],
  ]
    .filter(([, sent, saved]) => sent !== null && sent !== (saved ?? ""))
    .map(([name]) => name)
    .join(", ");
  return { paymentReference, trackingNumber, adminNote, changed: changed && `Changed: ${changed}` };
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

const CHANGED = "This order was changed somewhere else. Reload it and try again.";

/** Saves the details typed beside the button that was pressed. Uses ?1 to ?3. */
const SAVE_DETAILS = `payment_reference = COALESCE(?1, payment_reference), tracking_number = COALESCE(?2, tracking_number),
  admin_note = COALESCE(?3, admin_note), updated_at = ${NOW}`;
const detailBinds = (d: Details) => [d.paymentReference, d.trackingNumber, d.adminNote];

/** Moves an order to its next step, with a history line, or changes nothing. */
export async function moveOrder(request: Request, env: Env, code: string): Promise<Response> {
  const body = await readJson(request);
  const { from, to } = body;
  if (!isOrderStatus(from) || !isOrderStatus(to) || !canMove(from, to)) throw new HttpError(400, "That change is not allowed.");
  const order = await findOrder(env, code);
  const details = readDetails(body, order);
  // Both statements act only on the order as the admin saw it: same step, same total, and still with an address.
  const total = body.totalPaise ?? order.totalPaise;
  const reference = details.paymentReference ?? (order.paymentReference as string | null);
  if (from === "pending" && to === "paid" && body.sameReferenceOk !== true) {
    const others = await ordersWithReference(env, reference, code);
    if (others.length > 0) return json({ error: `This UPI reference is already on ${others.join(" and ")}.`, fields: { paymentReference: others.join(", ") } }, 409);
  }
  const refund = to === "refunded" ? readRefund(body, order.totalPaise as number) : null;
  const money = refund ? `${formatRupees(refund.paise)} sent back` : to === "paid" && from === "pending" ? `${formatRupees(order.totalPaise as number)} received` : "";
  const note = [money, details.changed].filter(Boolean).join(". ");
  const [, updated] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
       SELECT ?1, id, status, ?2, ?3, 'admin' FROM orders WHERE id = ?4 AND status = ?5 AND total_paise = ?6 AND details_removed_at IS NULL`,
    ).bind(crypto.randomUUID(), to, note, order.id, from, total),
    env.DB.prepare(
      `UPDATE orders SET ${SAVE_DETAILS}, status = ?4,
         confirmed_at = CASE WHEN ?4 IN ('paid', 'processing', 'shipped') THEN COALESCE(confirmed_at, ${NOW}) ELSE confirmed_at END,
         paid_at = CASE WHEN ?4 = 'pending' THEN NULL WHEN ?6 = 'pending' AND ?4 = 'paid' THEN ${NOW} ELSE paid_at END,
         shipped_at = CASE WHEN ?4 = 'shipped' AND ?6 != 'delivered' THEN ${NOW} WHEN ?4 IN ('pending', 'paid', 'processing') THEN NULL ELSE shipped_at END,
         delivered_at = CASE WHEN ?4 = 'delivered' THEN ${NOW} WHEN ?4 = 'shipped' THEN NULL ELSE delivered_at END,
         refund_paise = ?8, refund_reason = ?9, refund_reference = ?10, refunded_at = CASE WHEN ?8 IS NOT NULL THEN ${NOW} END
       WHERE id = ?5 AND status = ?6 AND total_paise = ?7 AND details_removed_at IS NULL`,
    ).bind(...detailBinds(details), to, order.id, from, total, refund?.paise ?? null, refund?.reason ?? null, refund?.reference ?? null),
  ]);
  if (updated?.meta.changes !== 1) throw new HttpError(409, CHANGED);
  return getOrder(request, env, code);
}

/** What was sent back: all of it unless a smaller amount was typed. */
function readRefund(body: Record<string, unknown>, totalPaise: number): { paise: number; reason: string; reference: string } {
  const paise = body.refundPaise ?? totalPaise;
  if (!Number.isInteger(paise) || (paise as number) < 100 || (paise as number) > totalPaise) throw new HttpError(400, `Enter an amount between ₹1 and ${formatRupees(totalPaise)}.`);
  return { paise: paise as number, reason: text(body.refundReason, 200) ?? "", reference: text(body.refundReference, 60) ?? "" };
}

export async function editOrder(request: Request, env: Env, code: string): Promise<Response> {
  const order = await findOrder(env, code);
  const details = readDetails(await readJson(request), order);
  if (details.changed) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE orders SET ${SAVE_DETAILS} WHERE id = ?4`).bind(...detailBinds(details), order.id),
      env.DB.prepare(
        `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
         SELECT ?1, id, status, status, ?2, 'admin' FROM orders WHERE id = ?3`,
      ).bind(crypto.randomUUID(), details.changed, order.id),
    ]);
  }
  return getOrder(request, env, code);
}

/** Changes who an order goes to, until the parcel has been sent. */
export async function editCustomer(request: Request, env: Env, code: string): Promise<Response> {
  const { customer: c, errors } = checkCustomer(await readJson(request));
  if (Object.keys(errors).length > 0) return json({ error: "Please check the highlighted details.", fields: errors }, 422);
  const order = await findOrder(env, code);
  const open = `status IN (${ADDRESS_OPEN.map((s) => `'${s}'`).join(", ")}) AND details_removed_at IS NULL`;
  const [updated] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE orders SET customer_name = ?2, phone = ?3, address_line1 = ?4, address_line2 = ?5, city = ?6, state = ?7, pincode = ?8, updated_at = ${NOW}
       WHERE id = ?1 AND ${open}`,
    ).bind(order.id, c.name, c.phone, c.addressLine1, c.addressLine2, c.city, c.state, c.pincode),
    env.DB.prepare(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
       SELECT ?1, id, status, status, 'Name, phone or address changed', 'admin' FROM orders WHERE id = ?2 AND ${open}`,
    ).bind(crypto.randomUUID(), order.id),
  ]);
  if (updated?.meta.changes !== 1) throw new HttpError(409, "The address can be changed only until the parcel is sent.");
  return getOrder(request, env, code);
}

/** Accepts a new order. From here on the customer can no longer change or cancel it online. */
export async function confirmOrder(request: Request, env: Env, code: string): Promise<Response> {
  const body = await readJson(request);
  const order = await findOrder(env, code);
  const details = readDetails(body, order);
  const total = body.totalPaise ?? null; // must be sent: confirming agrees to it
  const [, updated] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
       SELECT ?1, id, status, status, 'Order confirmed', 'admin' FROM orders WHERE id = ?2 AND status = 'pending' AND confirmed_at IS NULL AND total_paise = ?3`,
    ).bind(crypto.randomUUID(), order.id, total),
    env.DB.prepare(
      `UPDATE orders SET ${SAVE_DETAILS}, confirmed_at = ${NOW} WHERE id = ?4 AND status = 'pending' AND confirmed_at IS NULL AND total_paise = ?5`,
    ).bind(...detailBinds(details), order.id, total),
  ]);
  if (updated?.meta.changes !== 1) throw new HttpError(409, CHANGED);
  return getOrder(request, env, code);
}

/** Removes who the customer is and where they live. What was sold, and for how much, stays for the accounts. */
export async function removeDetails(request: Request, env: Env, code: string): Promise<Response> {
  const order = await findOrder(env, code);
  const [updated] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE orders SET customer_name = 'Removed', phone = '', email = NULL, address_line1 = '', address_line2 = '', city = '', state = '', pincode = '000000',
         tracking_number = NULL, admin_note = '', refund_reason = NULL, client_key = NULL, details_removed_at = ${NOW}, updated_at = ${NOW}
       WHERE id = ?1 AND status IN ('delivered', 'cancelled', 'refunded') AND details_removed_at IS NULL`,
    ).bind(order.id),
    env.DB.prepare(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
       SELECT ?1, id, status, status, 'Customer details removed', 'admin' FROM orders WHERE id = ?2 AND details_removed_at IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM order_status_history WHERE order_id = ?2 AND note = 'Customer details removed')`,
    ).bind(crypto.randomUUID(), order.id),
    env.DB.prepare(
      "DELETE FROM review_photos WHERE review_id IN (SELECT r.id FROM reviews r JOIN orders o ON o.id = r.order_id WHERE o.id = ?1 AND o.details_removed_at IS NOT NULL)",
    ).bind(order.id),
    env.DB.prepare("DELETE FROM order_photos WHERE order_id = (SELECT id FROM orders WHERE id = ?1 AND details_removed_at IS NOT NULL)").bind(order.id),
    env.DB.prepare("UPDATE reviews SET first_name = 'Customer' WHERE order_id = (SELECT id FROM orders WHERE id = ?1 AND details_removed_at IS NOT NULL)").bind(order.id),
  ]);
  if (updated?.meta.changes !== 1) throw new HttpError(409, "Details can be removed once an order is delivered, cancelled or refunded.");
  return getOrder(request, env, code);
}

/** Adds, replaces or removes the photo of the order, at any step. A new photo gets a new link; the old one stops working. */
export async function setOrderPhoto(request: Request, env: Env, code: string): Promise<Response> {
  const { photo } = await readJson(request, MAX_PHOTO_BODY);
  const order = await findOrder(env, code);
  const clean = typeof photo === "string" ? cleanPhoto(photo) : null;
  if (photo !== null && !clean) throw new HttpError(400, "That photo cannot be used. Please choose another.");
  const note = (text: string) =>
    env.DB.prepare(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
       SELECT ?1, id, status, status, ?2, 'admin' FROM orders WHERE id = ?3 AND changes() > 0`,
    ).bind(crypto.randomUUID(), text, order.id);
  const [changed] = await env.DB.batch(
    clean
      ? [
          env.DB.prepare(
            `INSERT INTO order_photos (order_id, token, jpeg)
             SELECT id, ?2, ?3 FROM orders WHERE id = ?1 AND details_removed_at IS NULL
             ON CONFLICT (order_id) DO UPDATE SET token = excluded.token, jpeg = excluded.jpeg, created_at = ${NOW}`,
          ).bind(order.id, hex(crypto.getRandomValues(new Uint8Array(16))), clean),
          note("Photo added"),
        ]
      : [env.DB.prepare("DELETE FROM order_photos WHERE order_id = ?1").bind(order.id), note("Photo removed")],
  );
  if (clean && changed?.meta.changes !== 1) throw new HttpError(409, "The customer details of this order were removed, so a photo cannot be added.");
  return getOrder(request, env, code);
}

export async function listAllReviews(_request: Request, env: Env): Promise<Response> {
  const [{ results }, changes] = await Promise.all([env.DB.prepare(
    `SELECT r.id, p.slug, p.name AS product, r.rating, r.body AS text, r.first_name AS firstName, r.admin_reply AS reply, r.created_at AS at, r.moderated_at AS moderatedAt, r.status, o.code,
            EXISTS (SELECT 1 FROM review_photos f WHERE f.review_id = r.id) AS photo
     FROM reviews r JOIN products p ON p.id = r.product_id JOIN orders o ON o.id = r.order_id ORDER BY r.status = 'pending' DESC, r.created_at DESC LIMIT 200`,
    ).all<{ photo: number }>(),
    env.DB.prepare(
      `SELECT r.first_name || ' on ' || p.name AS name, c.change, c.at FROM review_changes c JOIN reviews r ON r.id = c.review_id JOIN products p ON p.id = r.product_id
       ORDER BY c.at DESC, c.rowid DESC LIMIT 20`,
    ).all(),
  ]);
  return json({ reviews: results.map((r) => ({ ...r, photo: r.photo === 1 })), changes: changes.results });
}

/** The photo of any review, also before it is approved. */
export async function reviewPhoto(_request: Request, env: Env, id: string): Promise<Response> {
  const row = await env.DB.prepare("SELECT jpeg FROM review_photos WHERE review_id = ?1").bind(id).first<{ jpeg: string }>();
  if (!row) throw new HttpError(404, "Not found.");
  return photoResponse(row.jpeg, "private, no-store");
}

/** Approving shows a review; its words and stars can never be edited here. */
export async function moderateReview(request: Request, env: Env, id: string): Promise<Response> {
  const body = await readJson(request);
  if (body.status !== undefined && body.status !== "approved" && body.status !== "rejected") throw new HttpError(400, "Choose show or hide.");
  const reply = text(body.reply, 500);
  const change = [
    body.status === "approved" && "Shown in the shop",
    body.status === "rejected" && "Hidden",
    reply !== undefined && (reply ? "Reply saved" : "Reply removed"),
    body.removePhoto === true && "Photo deleted",
  ].filter(Boolean).join(", ");
  if (!change) throw new HttpError(400, "Choose what to change.");
  const [done] = await env.DB.batch([
    env.DB.prepare(`UPDATE reviews SET status = COALESCE(?1, status), admin_reply = CASE WHEN ?2 IS NULL THEN admin_reply ELSE NULLIF(?2, '') END, moderated_at = ${NOW} WHERE id = ?3`)
      .bind(body.status ?? null, reply ?? null, id),
    env.DB.prepare("INSERT INTO review_changes (id, review_id, change, actor) SELECT ?1, id, ?2, 'admin' FROM reviews WHERE id = ?3").bind(crypto.randomUUID(), change, id),
    ...(body.removePhoto === true ? [env.DB.prepare("DELETE FROM review_photos WHERE review_id = ?1").bind(id)] : []),
  ]);
  if (done?.meta.changes !== 1) throw new HttpError(404, "No such review.");
  return listAllReviews(request, env);
}

/** Quotes a CSV cell and stops spreadsheets running it as a formula. */
export function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

const EXPORT_BATCH = 1000;
const EXPORT_BATCHES = 40; // the free plan allows 50 database calls per request

const PERSONAL = ["Name", "Phone", "Address 1", "Address 2", "City", "State", "PIN code"];

/** The chosen orders as a spreadsheet file. `names=0` leaves out who the customers are, for sharing the sales with someone else. */
export async function exportOrders(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const { everyJob, binds, job } = orderFilter(params);
  const named = params.get("names") !== "0";
  const head = ["Order", "Placed (India time)", "Status", "Payment", ...(named ? PERSONAL : []), "Items", "Subtotal", "Delivery", "Total", "Refund", "Payment reference", "Tracking number", "Paid", "Shipped", "Delivered"];
  const india = (column: string) => `strftime('%Y-%m-%d %H:%M', o.${column}, '+330 minutes')`;
  const lines = [head.map(csvCell).join(",")];
  let before = Number.MAX_SAFE_INTEGER;
  for (let batch = 0; ; batch++) {
    if (batch === EXPORT_BATCHES) {
      lines.push(csvCell(`Only the newest ${EXPORT_BATCH * EXPORT_BATCHES} orders are in this file.`));
      break;
    }
    const { results } = await env.DB.prepare(
      `SELECT o.rowid AS row, o.total_paise AS totalPaise, o.refund_paise AS refundPaise, o.code, ${india("created_at")} AS placed, o.status, '' AS payment,
              ${named ? "o.customer_name, o.phone, o.address_line1, o.address_line2, o.city, o.state, o.pincode," : ""}
              (SELECT group_concat(quantity || ' x ' || product_name || ' ' || pack_label, '; ') FROM order_items WHERE order_id = o.id) AS items,
              o.subtotal_paise / 100.0 AS subtotal, o.delivery_paise / 100.0 AS delivery, o.total_paise / 100.0 AS total, o.refund_paise / 100.0 AS refund,
              o.payment_reference, o.tracking_number, ${india("paid_at")} AS paid, ${india("shipped_at")} AS shipped, ${india("delivered_at")} AS delivered
       FROM orders o WHERE ${everyJob} AND ${job} AND o.rowid < ?${binds.length + 1} ORDER BY o.rowid DESC LIMIT ${EXPORT_BATCH}`,
    )
      .bind(...binds, before)
      .all<{ row: number; status: OrderStatus; totalPaise: number; refundPaise: number | null } & Record<string, unknown>>();
    for (const { row, totalPaise, refundPaise, ...cells } of results) {
      cells.payment = paymentName({ status: cells.status, totalPaise, refundPaise });
      lines.push(Object.values(cells).map(csvCell).join(","));
      before = row;
    }
    if (results.length < EXPORT_BATCH) break;
  }
  return new Response(`\ufeff${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="shree-orders-${indiaDay()}${named ? "" : "-without-names"}.csv"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function listVariants(_request: Request, env: Env): Promise<Response> {
  const [variants, changes] = await Promise.all([
    env.DB.prepare(
      `SELECT v.sku, p.slug, p.name, v.pack_label AS packLabel, v.price_paise AS pricePaise, v.active, (SELECT MAX(at) FROM variant_changes WHERE variant_id = v.id) AS changedAt
       FROM variants v JOIN products p ON p.id = v.product_id ORDER BY p.sort_order, v.price_paise`,
    ).all<{ active: number }>(),
    env.DB.prepare(
      `SELECT p.name, c.change, c.at FROM variant_changes c JOIN variants v ON v.id = c.variant_id JOIN products p ON p.id = v.product_id
       ORDER BY c.at DESC, c.rowid DESC LIMIT 20`,
    ).all(),
  ]);
  return json({ variants: variants.results.map((v) => ({ ...v, active: v.active === 1 })), changes: changes.results });
}

export async function editVariant(request: Request, env: Env, sku: string): Promise<Response> {
  const { pricePaise, active } = await readJson(request);
  if (pricePaise !== undefined && (!Number.isInteger(pricePaise) || (pricePaise as number) < 100 || (pricePaise as number) > 1_000_000)) {
    throw new HttpError(400, "Enter a price between ₹1 and ₹10,000.");
  }
  if (active !== undefined && typeof active !== "boolean") throw new HttpError(400, "Choose in stock or out of stock.");
  const old = await env.DB.prepare("SELECT id, price_paise, active FROM variants WHERE sku = ?1").bind(sku).first<{ id: string; price_paise: number; active: number }>();
  if (!old) throw new HttpError(404, "No such pack.");

  const changes: string[] = [];
  if (pricePaise !== undefined && pricePaise !== old.price_paise) {
    changes.push(`Price ${formatRupees(old.price_paise)} → ${formatRupees(pricePaise as number)}`);
  }
  if (active !== undefined && active !== (old.active === 1)) changes.push(active ? "In stock" : "Out of stock");
  if (changes.length > 0) {
    await env.DB.batch([
      env.DB.prepare("UPDATE variants SET price_paise = COALESCE(?1, price_paise), active = COALESCE(?2, active) WHERE id = ?3")
        .bind(pricePaise ?? null, active === undefined ? null : active ? 1 : 0, old.id),
      env.DB.prepare("INSERT INTO variant_changes (id, variant_id, change, actor) VALUES (?1, ?2, ?3, 'admin')")
        .bind(crypto.randomUUID(), old.id, changes.join(", ")),
    ]);
  }
  return listVariants(request, env);
}

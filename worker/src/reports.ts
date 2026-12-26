// What the owner sees at a glance: jobs that wait, and how the shop is doing.
// Money is always counted by the day an order was placed, so that every figure
// here matches the orders list and the download for the same days.
import { addDays, daysBetween, dayStart, indiaDay, isDay } from "../../shared/dates";
import { JOBS, LATE_AFTER_DAYS, type Job } from "../../shared/orders";
import { HttpError, json, type Env } from "./http";

/** Which of the owner's lists an order is in. The same rule as jobOf(). */
export const JOB_SQL = "CASE WHEN o.status = 'pending' THEN CASE WHEN o.confirmed_at IS NULL THEN 'new' ELSE 'awaiting' END ELSE o.status END";

/** Since when an order has been waiting there. */
export const SINCE_SQL = `CASE ${JOB_SQL} WHEN 'new' THEN o.created_at WHEN 'awaiting' THEN o.confirmed_at WHEN 'shipped' THEN o.shipped_at ELSE o.paid_at END`;

const OPEN: Job[] = ["new", "awaiting", "paid", "processing", "shipped"];

/** The two numbers in the menu. */
export async function waiting(_request: Request, env: Env): Promise<Response> {
  const row = await env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM orders WHERE status = 'pending' AND confirmed_at IS NULL) AS orders, (SELECT COUNT(*) FROM reviews WHERE status = 'pending') AS reviews",
  ).first();
  return json(row);
}

export async function today(_request: Request, env: Env): Promise<Response> {
  const day = indiaDay();
  const start = dayStart(day);
  const month = dayStart(`${day.slice(0, 8)}01`);
  const late = `CASE ${JOB_SQL} ${OPEN.map((j) => `WHEN '${j}' THEN ${SINCE_SQL} < '${new Date(Date.now() - LATE_AFTER_DAYS[j]! * 86_400_000).toISOString()}'`).join(" ")} END`;
  const [jobs, totals, reviews, out] = await env.DB.batch([
    env.DB.prepare(
      `SELECT ${JOB_SQL} AS job, COUNT(*) AS n, MIN(${SINCE_SQL}) AS oldest, COALESCE(SUM(${late}), 0) AS late, SUM(total_paise) AS paise
       FROM orders o WHERE o.status IN ('pending', 'paid', 'processing', 'shipped') GROUP BY 1`,
    ),
    env.DB.prepare(
      `SELECT COALESCE(SUM(created_at >= ?1), 0) AS ordersToday,
              COALESCE(SUM(CASE WHEN paid_at >= ?1 THEN total_paise END), 0) AS receivedToday,
              COALESCE(SUM(CASE WHEN paid_at >= ?2 THEN total_paise END), 0) AS receivedMonth,
              COALESCE(SUM(delivered_at >= ?2), 0) AS deliveredMonth
       FROM orders`,
    ).bind(start, month),
    env.DB.prepare("SELECT COUNT(*) AS n, MIN(created_at) AS oldest FROM reviews WHERE status = 'pending'"),
    env.DB.prepare("SELECT p.name FROM variants v JOIN products p ON p.id = v.product_id WHERE v.active = 0 ORDER BY p.sort_order"),
  ]);
  const rows = (jobs?.results ?? []) as Array<{ job: Job }>;
  return json({
    day,
    jobs: JOBS.flatMap((j) => rows.filter((r) => r.job === j)),
    totals: totals?.results[0],
    reviews: reviews?.results[0],
    outOfStock: ((out?.results ?? []) as Array<{ name: string }>).map((r) => r.name),
  });
}

const PAID = "o.paid_at IS NOT NULL"; // also when part or all of it was sent back later
const LONGEST = 1100; // days: three years

export async function analytics(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const to = params.get("to") ?? indiaDay();
  const from = params.get("from") ?? addDays(to, -29);
  if (!isDay(from) || !isDay(to) || from > to) throw new HttpError(400, "Choose a first day and a last day after it.");
  const days = daysBetween(from, to);
  if (days > LONGEST) throw new HttpError(400, "Choose three years or less.");
  const range = [dayStart(from), dayStart(addDays(to, 1))] as const;
  const before = [dayStart(addDays(from, -days)), range[0]] as const;
  const inRange = "o.created_at >= ?1 AND o.created_at < ?2";

  const summary = (dates: readonly [string, string]) =>
    env.DB.prepare(
      `SELECT COUNT(*) AS placed, COALESCE(SUM(${PAID}), 0) AS paid, COALESCE(SUM(o.status = 'pending'), 0) AS unpaid,
              COALESCE(SUM(o.status = 'cancelled'), 0) AS cancelled, COALESCE(SUM(o.status = 'refunded'), 0) AS refunded,
              COALESCE(SUM(CASE WHEN ${PAID} THEN o.subtotal_paise END), 0) AS fruitPaise,
              COALESCE(SUM(CASE WHEN ${PAID} THEN o.delivery_paise END), 0) AS deliveryPaise,
              COALESCE(SUM(o.refund_paise), 0) AS refundPaise
       FROM orders o WHERE ${inRange}`,
    ).bind(...dates);

  const [now, then, byDay, fruits, customers, speed, events, since] = await env.DB.batch([
    summary(range),
    summary(before),
    env.DB.prepare(
      `SELECT date(o.created_at, '+330 minutes') AS day, COUNT(*) AS orders, COALESCE(SUM(CASE WHEN ${PAID} THEN o.total_paise - COALESCE(o.refund_paise, 0) END), 0) AS paise
       FROM orders o WHERE ${inRange} GROUP BY 1 ORDER BY 1`,
    ).bind(...range),
    env.DB.prepare(
      `SELECT i.product_name AS name, i.pack_label AS packLabel, SUM(i.quantity) AS packs, SUM(i.quantity * i.unit_price_paise) AS paise
       FROM order_items i JOIN orders o ON o.id = i.order_id WHERE ${inRange} AND ${PAID} GROUP BY i.variant_id ORDER BY packs DESC, paise DESC`,
    ).bind(...range),
    // An order is a repeat when the same phone number paid for an earlier one.
    env.DB.prepare(
      `SELECT COALESCE(SUM(earlier), 0) AS again, COUNT(*) - COALESCE(SUM(earlier), 0) AS first FROM (
         SELECT EXISTS (SELECT 1 FROM orders e WHERE e.phone = o.phone AND e.created_at < o.created_at AND e.paid_at IS NOT NULL) AS earlier
         FROM orders o WHERE ${inRange} AND ${PAID} AND o.phone != '')`,
    ).bind(...range),
    env.DB.prepare(
      `SELECT AVG(julianday(o.paid_at) - julianday(o.created_at)) AS toPay, AVG(julianday(o.shipped_at) - julianday(o.paid_at)) AS toShip,
              AVG(julianday(o.delivered_at) - julianday(o.shipped_at)) AS toDeliver
       FROM orders o WHERE ${inRange}`,
    ).bind(...range),
    env.DB.prepare("SELECT event, SUM(hits) AS n FROM daily_counts WHERE day BETWEEN ?1 AND ?2 GROUP BY event").bind(from, to),
    env.DB.prepare("SELECT MIN(day) AS day FROM daily_counts WHERE event = 'visit'"),
  ]);
  return json({
    from,
    to,
    now: now?.results[0],
    before: then?.results[0],
    days: byDay?.results,
    fruits: fruits?.results,
    customers: customers?.results[0],
    speed: speed?.results[0],
    visits: Object.fromEntries(((events?.results ?? []) as Array<{ event: string; n: number }>).map((r) => [r.event, r.n])),
    visitsSince: (since?.results[0] as { day: string | null } | undefined)?.day ?? null,
  });
}

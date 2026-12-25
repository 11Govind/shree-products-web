// Emails the owner when an order arrives. Sent through Resend's free plan.
// The email carries no customer details: those stay behind the admin sign-in.

import { formatRupees } from "../../shared/pricing";
import type { Receipt } from "../../shared/orders";
import type { Env } from "./http";

const alertsOn = (env: Env): boolean => Boolean(env.RESEND_API_KEY && env.ALERT_EMAIL);

export type AlertState = "off" | "failed" | "ok";

/** What the admin shows: "failed" until the next email goes out. */
export async function alertState(env: Env): Promise<AlertState> {
  if (!alertsOn(env)) return "off";
  const last = await env.DB.prepare("SELECT alert_status FROM orders WHERE alert_at IS NOT NULL ORDER BY alert_at DESC LIMIT 1").first<{ alert_status: string }>();
  return last?.alert_status === "failed" ? "failed" : "ok";
}

const record = (env: Env, code: string, status: "sent" | "failed") =>
  env.DB.prepare("UPDATE orders SET alert_status = ?1, alert_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE code = ?2").bind(status, code);

/** Never throws: a failed email must not affect the customer's order. */
export async function alertOwner(env: Env, order: Receipt, kind: "New" | "Corrected" | "Cancelled", origin: string): Promise<void> {
  if (!alertsOn(env)) return;
  const packs = order.lines.reduce((sum, l) => sum + l.quantity, 0);
  const text = [
    `${kind} order ${order.code}`,
    "",
    ...order.lines.map((l) => `${l.quantity} x ${l.name} (${l.packLabel})`),
    "",
    `Total: ${formatRupees(order.totalPaise)}`,
    "",
    `Open it: ${origin}/admin/orders/${order.code}`,
  ].join("\n");
  let problem = "";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: "Shree Products orders <onboarding@resend.dev>",
        to: [env.ALERT_EMAIL],
        subject: `${kind} order ${order.code}: ${packs} ${packs === 1 ? "pack" : "packs"}, ${formatRupees(order.totalPaise)}`,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) problem = `status ${res.status}`;
  } catch (error) {
    problem = error instanceof Error ? error.message : String(error);
  }
  try {
    if (!problem) {
      await record(env, order.code, "sent").run();
      return;
    }
    console.error("order_alert_failed", order.code, problem);
    await env.DB.batch([
      record(env, order.code, "failed"),
      env.DB.prepare(
        `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
         SELECT ?1, id, status, status, ?2, 'system' FROM orders WHERE code = ?3`,
      ).bind(crypto.randomUUID(), `Email alert could not be sent (${problem})`, order.code),
    ]);
  } catch (error) {
    console.error("order_alert_not_recorded", order.code, String(error));
  }
}

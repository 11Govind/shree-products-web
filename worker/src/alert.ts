// Emails the owner when an order arrives. Sent through Resend's free plan.
// The email carries no customer details: those stay behind the admin sign-in.

import { formatRupees } from "../../shared/pricing";
import type { Receipt } from "../../shared/orders";
import type { Env } from "./http";

export const alertsOn = (env: Env): boolean => Boolean(env.RESEND_API_KEY && env.ALERT_EMAIL);

/** Never throws: a failed email must not affect the customer's order. */
export async function alertOwner(env: Env, order: Receipt, kind: "New" | "Corrected", origin: string): Promise<void> {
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
    if (!res.ok) throw new Error(`status ${res.status}`);
  } catch (error) {
    console.error("order_alert_failed", order.code, error instanceof Error ? error.message : String(error));
    // Shown in the order's history, so a broken alert does not go unnoticed.
    await env.DB.prepare(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
       SELECT ?1, id, status, status, 'Email alert could not be sent', 'system' FROM orders WHERE code = ?2`,
    )
      .bind(crypto.randomUUID(), order.code)
      .run()
      .catch(() => undefined);
  }
}

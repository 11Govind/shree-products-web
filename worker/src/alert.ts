// Emails the owner when an order arrives. Sent through Resend's free plan.
// The email carries no customer details: those stay behind the admin sign-in.

import { formatRupees } from "../../shared/pricing";
import type { Receipt } from "../../shared/orders";
import type { Env } from "./http";

/** The names of the Cloudflare secrets that are not set. */
const missing = (env: Env): string[] => (["ALERT_EMAIL", "RESEND_API_KEY"] as const).filter((name) => !env[name]?.trim());

export interface AlertState {
  state: "off" | "failed" | "ok";
  missing: string[];
}

/** What the admin shows: "failed" until the next email goes out. */
export async function alertState(env: Env): Promise<AlertState> {
  const names = missing(env);
  if (names.length > 0) return { state: "off", missing: names };
  const last = await env.DB.prepare("SELECT alert_status FROM orders WHERE alert_at IS NOT NULL ORDER BY alert_at DESC LIMIT 1").first<{ alert_status: string }>();
  return { state: last?.alert_status === "failed" ? "failed" : "ok", missing: [] };
}

/** Sends to the owner through Resend. Returns what went wrong, or null. Never throws. */
async function send(env: Env, subject: string, text: string): Promise<{ status: number; message: string } | null> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY?.trim()}`, "content-type": "application/json" },
      body: JSON.stringify({ from: "Shree Products orders <onboarding@resend.dev>", to: [env.ALERT_EMAIL?.trim()], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return null;
    const { message } = await res.json<{ message?: unknown }>().catch(() => ({ message: "" }));
    return { status: res.status, message: typeof message === "string" ? message : "" };
  } catch (error) {
    return { status: 0, message: error instanceof Error ? error.message : String(error) };
  }
}

/** One email now, with the reason in plain words if it is refused. Only the signed-in owner sees the answer. */
export async function sendTest(env: Env, origin: string): Promise<string | null> {
  const names = missing(env);
  if (names.length > 0) return `${names.join(" and ")} ${names.length === 1 ? "is" : "are"} not set in Cloudflare.`;
  const problem = await send(env, "Test: order emails work", `This is a test from your shop's admin.\n\nNew orders will arrive like this one: ${origin}/admin`);
  if (!problem) return null;
  if (/own email address/i.test(problem.message)) return "Resend sends free test emails only to the address you signed up to Resend with. Set ALERT_EMAIL in Cloudflare to that same address.";
  if (/api key/i.test(problem.message) || problem.status === 401) return "Resend does not accept the key. Make a new API key in Resend and save it as RESEND_API_KEY in Cloudflare.";
  if (problem.status === 422) return "Resend does not accept the address. Check ALERT_EMAIL in Cloudflare for a spelling mistake.";
  if (problem.status === 429) return "Resend's free limit is used up for now. Try again tomorrow.";
  return `Resend answered: ${problem.message || `error ${problem.status}`}`;
}

const record = (env: Env, code: string, status: "sent" | "failed") =>
  env.DB.prepare("UPDATE orders SET alert_status = ?1, alert_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE code = ?2").bind(status, code);

/** Never throws: a failed email must not affect the customer's order. */
export async function alertOwner(env: Env, order: Receipt, kind: "New" | "Corrected" | "Cancelled", origin: string): Promise<void> {
  if (missing(env).length > 0) return;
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
  const problem = await send(env, `${kind} order ${order.code}: ${packs} ${packs === 1 ? "pack" : "packs"}, ${formatRupees(order.totalPaise)}`, text);
  try {
    if (!problem) {
      await record(env, order.code, "sent").run();
      return;
    }
    console.error("order_alert_failed", order.code, problem.status);
    await env.DB.batch([
      record(env, order.code, "failed"),
      env.DB.prepare(
        `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, actor)
         SELECT ?1, id, status, status, ?2, 'system' FROM orders WHERE code = ?3`,
      ).bind(crypto.randomUUID(), `Email alert could not be sent (${problem.status ? `status ${problem.status}` : problem.message})`, order.code),
    ]);
  } catch (error) {
    console.error("order_alert_not_recorded", order.code, String(error));
  }
}

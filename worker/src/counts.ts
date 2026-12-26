// Anonymous totals: how many visits reached each step. The browser sends an
// event name once per tab; no visitor id, cookie or address is stored.
import { indiaDay } from "../../shared/dates";
import { countHit, HttpError, json, readJson, type Env } from "./http";

const EVENTS = new Set(["visit", "home", "fruit", "add", "cart", "checkout", "order"]);
const LIMIT = { name: "count", max: 300, windowSeconds: 3600 };

export async function countEvent(request: Request, env: Env): Promise<Response> {
  const { event } = await readJson(request);
  if (typeof event !== "string" || !EVENTS.has(event)) throw new HttpError(400, "Unknown event.");
  await countHit(request, env, LIMIT);
  await env.DB.prepare("INSERT INTO daily_counts (day, event, hits) VALUES (?1, ?2, 1) ON CONFLICT (day, event) DO UPDATE SET hits = hits + 1")
    .bind(indiaDay(), event)
    .run();
  return json({ ok: true });
}

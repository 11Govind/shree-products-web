// Small HTTP helpers shared by every API route.

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  /** Worker secret set in the Cloudflare dashboard. Admin stays closed without it. */
  ADMIN_PASSWORD?: string;
  /** Worker secret for order emails. Without it no email is sent. */
  RESEND_API_KEY?: string;
  /** Worker secret: where order emails go. Kept out of the repository, which may be public. */
  ALERT_EMAIL?: string;
}

const API_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "referrer-policy": "strict-origin-when-cross-origin",
};

/** Largest request body the API accepts. A full order is well under 4 KB. */
const MAX_BODY_BYTES = 8 * 1024;

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Reads at most maxBytes, and stops as soon as more arrives, whatever size the sender claimed. */
async function readText(request: Request, maxBytes: number): Promise<string> {
  if (Number(request.headers.get("content-length") ?? "0") > maxBytes) throw new HttpError(413, "Request is too large.");
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += (value as Uint8Array).byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new HttpError(413, "Request is too large.");
    }
    text += decoder.decode(value as Uint8Array, { stream: true });
  }
}

/** Reads a JSON body, refusing anything over maxBytes before parsing it. */
export async function readJson(request: Request, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  const text = await readText(request, maxBytes);
  try {
    const body: unknown = JSON.parse(text);
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  } catch {
    throw new HttpError(400, "Body must be JSON.");
  }
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...API_HEADERS, ...extra } });
}

export const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

export interface Limit {
  name: string;
  max: number;
  windowSeconds: number;
}

/**
 * The network a visitor is counted by: the full address for IPv4, and the /64
 * for IPv6, because one IPv6 connection can use any address inside its /64.
 */
export function visitorNetwork(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1] as string;
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

async function bucketFor(request: Request, limit: Limit): Promise<{ bucket: string; expires: number }> {
  const now = Math.floor(Date.now() / 1000);
  const window = Math.floor(now / limit.windowSeconds);
  const network = visitorNetwork(request.headers.get("cf-connecting-ip") ?? "local");
  return { bucket: await sha256(`${limit.name}:${window}:${network}`), expires: (window + 1) * limit.windowSeconds };
}

/**
 * Counts one hit and refuses when the visitor is over the limit. Counting and
 * reading are one statement, so requests sent at the same moment cannot slip past.
 */
export async function countHit(request: Request, env: Env, limit: Limit): Promise<void> {
  const { bucket, expires } = await bucketFor(request, limit);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (bucket, hits, expires_at) VALUES (?1, 1, ?2)
     ON CONFLICT (bucket) DO UPDATE SET hits = hits + 1 RETURNING hits`,
  )
    .bind(bucket, expires)
    .first<{ hits: number }>();
  if (row?.hits === 1) {
    await env.DB.prepare("DELETE FROM rate_limits WHERE expires_at < ?1").bind(Math.floor(Date.now() / 1000)).run();
  }
  if ((row?.hits ?? 0) > limit.max) throw new HttpError(429, "Too many tries. Please wait a few minutes and try again.");
}

/** Starts a visitor's count again, after a correct sign-in. */
export async function clearHits(request: Request, env: Env, limit: Limit): Promise<void> {
  const { bucket } = await bucketFor(request, limit);
  await env.DB.prepare("DELETE FROM rate_limits WHERE bucket = ?1").bind(bucket).run();
}

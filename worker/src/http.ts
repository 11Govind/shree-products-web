// Small HTTP helpers shared by every API route.

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  /** Worker secret set in the Cloudflare dashboard. Admin stays closed without it. */
  ADMIN_PASSWORD?: string;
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

/** Reads a JSON body, refusing anything over MAX_BODY_BYTES before parsing it. */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw new HttpError(413, "Request is too large.");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new HttpError(413, "Request is too large.");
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

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface Limit {
  name: string;
  max: number;
  windowSeconds: number;
}

async function bucketFor(request: Request, limit: Limit): Promise<{ bucket: string; expires: number }> {
  const now = Math.floor(Date.now() / 1000);
  const window = Math.floor(now / limit.windowSeconds);
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  return { bucket: await sha256(`${limit.name}:${window}:${ip}`), expires: (window + 1) * limit.windowSeconds };
}

const tooMany = () => new HttpError(429, "Too many tries. Please wait a few minutes and try again.");

/** Counts one hit and refuses when the visitor is over the limit. */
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
  if ((row?.hits ?? 0) > limit.max) throw tooMany();
}

/** Refuses when already over the limit, without counting this request. */
export async function checkLimit(request: Request, env: Env, limit: Limit): Promise<void> {
  const { bucket } = await bucketFor(request, limit);
  const row = await env.DB.prepare("SELECT hits FROM rate_limits WHERE bucket = ?1").bind(bucket).first<{ hits: number }>();
  if ((row?.hits ?? 0) >= limit.max) throw tooMany();
}

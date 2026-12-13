import { MAX_QUANTITY_PER_LINE } from "../../shared/pricing";

export interface QuoteRequestLine {
  sku: string;
  quantity: number;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const SKU = /^[a-z0-9-]{1,40}$/;
const MAX_LINES = 20;

/** Validates the body of POST /api/cart/quote. Prices from the browser are never read. */
export function parseQuoteRequest(body: unknown): Parsed<QuoteRequestLine[]> {
  if (typeof body !== "object" || body === null || !Array.isArray((body as { lines?: unknown }).lines)) {
    return { ok: false, error: "Body must be an object with a lines array." };
  }
  const raw = (body as { lines: unknown[] }).lines;
  if (raw.length > MAX_LINES) return { ok: false, error: `At most ${MAX_LINES} lines.` };

  const merged = new Map<string, number>();
  for (const item of raw) {
    if (typeof item !== "object" || item === null) return { ok: false, error: "Each line must be an object." };
    const { sku, quantity } = item as { sku?: unknown; quantity?: unknown };
    if (typeof sku !== "string" || !SKU.test(sku)) return { ok: false, error: "Each line needs a valid sku." };
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0) {
      return { ok: false, error: "Quantity must be a whole number, 0 or more." };
    }
    const total = (merged.get(sku) ?? 0) + quantity;
    if (total > MAX_QUANTITY_PER_LINE) {
      return { ok: false, error: `At most ${MAX_QUANTITY_PER_LINE} packs of one kind per order.` };
    }
    merged.set(sku, total);
  }
  return { ok: true, value: [...merged].map(([sku, quantity]) => ({ sku, quantity })) };
}

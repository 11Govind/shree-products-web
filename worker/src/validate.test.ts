import { describe, expect, it } from "vitest";
import { parseQuoteRequest } from "./validate";

describe("parseQuoteRequest", () => {
  it("accepts a normal cart", () => {
    const r = parseQuoteRequest({ lines: [{ sku: "banana-100g", quantity: 2 }, { sku: "pineapple-100g", quantity: 1 }] });
    expect(r).toEqual({ ok: true, value: [{ sku: "banana-100g", quantity: 2 }, { sku: "pineapple-100g", quantity: 1 }] });
  });

  it("merges repeated skus", () => {
    const r = parseQuoteRequest({ lines: [{ sku: "banana-100g", quantity: 2 }, { sku: "banana-100g", quantity: 3 }] });
    expect(r).toEqual({ ok: true, value: [{ sku: "banana-100g", quantity: 5 }] });
  });

  it("ignores any price the browser sends", () => {
    const r = parseQuoteRequest({ lines: [{ sku: "banana-100g", quantity: 1, unitPricePaise: 1 }] });
    expect(r).toEqual({ ok: true, value: [{ sku: "banana-100g", quantity: 1 }] });
  });

  it.each([
    [null],
    [{}],
    [{ lines: "x" }],
    [{ lines: [{ sku: "BANANA", quantity: 1 }] }],
    [{ lines: [{ sku: "banana-100g", quantity: -1 }] }],
    [{ lines: [{ sku: "banana-100g", quantity: 1.5 }] }],
    [{ lines: [{ sku: "banana-100g", quantity: 21 }] }],
    [{ lines: [{ sku: "banana-100g", quantity: 15 }, { sku: "banana-100g", quantity: 6 }] }],
  ])("rejects %j", (body) => {
    expect(parseQuoteRequest(body).ok).toBe(false);
  });
});

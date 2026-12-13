import { describe, expect, it } from "vitest";
import { deliveryFor, formatRupees, freeDeliveryNudge, quote, type PricedLine } from "./pricing";

const banana: PricedLine = { sku: "banana-100g", name: "Dried Banana (Sukeli)", packLabel: "100 g", unitPricePaise: 12000, quantity: 0 };
const pineapple: PricedLine = { sku: "pineapple-100g", name: "Dried Pineapple", packLabel: "100 g", unitPricePaise: 16000, quantity: 0 };
const CHEAPEST = 10000; // chikku 50 g, ₹100

describe("formatRupees", () => {
  it("shows whole rupees without decimals", () => {
    expect(formatRupees(12000)).toBe("₹120");
    expect(formatRupees(53000)).toBe("₹530");
  });
  it("uses Indian digit grouping", () => {
    expect(formatRupees(12345600)).toBe("₹1,23,456");
  });
  it("shows paise when present", () => {
    expect(formatRupees(12050)).toBe("₹120.50");
  });
});

describe("deliveryFor", () => {
  it("charges nothing for an empty order", () => {
    expect(deliveryFor(0)).toEqual({ kind: "none" });
  });
  it("charges ₹80 below 4 packs", () => {
    expect(deliveryFor(1)).toEqual({ kind: "fee", amountPaise: 8000 });
    expect(deliveryFor(3)).toEqual({ kind: "fee", amountPaise: 8000 });
  });
  it("is free from 4 packs", () => {
    expect(deliveryFor(4)).toEqual({ kind: "free" });
    expect(deliveryFor(9)).toEqual({ kind: "free" });
  });
});

describe("freeDeliveryNudge", () => {
  it("is empty with no packs or once delivery is free", () => {
    expect(freeDeliveryNudge(0, 0, CHEAPEST)).toBe("");
    expect(freeDeliveryNudge(4, 53000, CHEAPEST)).toBe("");
  });
  it("counts packs still needed", () => {
    expect(freeDeliveryNudge(1, 12000, CHEAPEST)).toBe("3 more packs and delivery is free.");
    expect(freeDeliveryNudge(2, 24000, CHEAPEST)).toBe("2 more packs and delivery is free.");
  });
  it("shows the cheaper total when one pack away", () => {
    expect(freeDeliveryNudge(3, 40000, CHEAPEST)).toBe(
      "One more pack and delivery is free. With a ₹100 pack your total goes from ₹480 to ₹500.",
    );
  });
  it("falls back when nothing is in stock", () => {
    expect(freeDeliveryNudge(3, 40000, null)).toBe("One more pack and delivery is free.");
  });
});

describe("quote", () => {
  it("prices the example cart from the designs: 2 banana + 1 pineapple", () => {
    const q = quote([{ ...banana, quantity: 2 }, { ...pineapple, quantity: 1 }], CHEAPEST);
    expect(q.packs).toBe(3);
    expect(q.subtotalPaise).toBe(40000);
    expect(q.delivery).toEqual({ kind: "fee", amountPaise: 8000 });
    expect(q.totalPaise).toBe(48000);
  });
  it("prices one of each with free delivery (₹530)", () => {
    const lines: PricedLine[] = [
      { ...banana, quantity: 1 },
      { ...pineapple, quantity: 1 },
      { sku: "papaya-100g", name: "Dried Papaya", packLabel: "100 g", unitPricePaise: 15000, quantity: 1 },
      { sku: "chikku-50g", name: "Dried Chikku", packLabel: "50 g", unitPricePaise: 10000, quantity: 1 },
    ];
    const q = quote(lines, CHEAPEST);
    expect(q.totalPaise).toBe(53000);
    expect(q.delivery).toEqual({ kind: "free" });
    expect(q.nudge).toBe("");
  });
  it("drops zero-quantity lines", () => {
    const q = quote([{ ...banana, quantity: 0 }], CHEAPEST);
    expect(q.lines).toHaveLength(0);
    expect(q.totalPaise).toBe(0);
  });
});

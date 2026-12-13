// Pricing rules shared by the browser (to show totals) and the Worker (which is
// the only place totals are trusted). Money is always whole paise.
//
// The rules match the current live site: delivery by India Post is ₹80, and
// free when the order has 4 or more packs.

export interface DeliverySettings {
  deliveryFeePaise: number;
  freeFromPacks: number;
}

export const DEFAULT_DELIVERY: DeliverySettings = {
  deliveryFeePaise: 8000,
  freeFromPacks: 4,
};

export interface PricedLine {
  sku: string;
  name: string;
  packLabel: string;
  unitPricePaise: number;
  quantity: number;
}

export type Delivery = { kind: "none" } | { kind: "free" } | { kind: "fee"; amountPaise: number };

export interface Quote {
  lines: Array<PricedLine & { amountPaise: number }>;
  packs: number;
  subtotalPaise: number;
  delivery: Delivery;
  totalPaise: number;
  nudge: string;
}

export const MAX_QUANTITY_PER_LINE = 20;

export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  const text = Number.isInteger(rupees)
    ? rupees.toLocaleString("en-IN")
    : rupees.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `₹${text}`;
}

export function deliveryFor(packs: number, settings: DeliverySettings = DEFAULT_DELIVERY): Delivery {
  if (packs <= 0) return { kind: "none" };
  if (packs >= settings.freeFromPacks) return { kind: "free" };
  return { kind: "fee", amountPaise: settings.deliveryFeePaise };
}

/**
 * The line under the order summary. Same wording as the live site:
 * "2 more packs and delivery is free." or, one pack away, the cheapest
 * in-stock pack and how the total changes.
 */
export function freeDeliveryNudge(
  packs: number,
  subtotalPaise: number,
  cheapestInStockPaise: number | null,
  settings: DeliverySettings = DEFAULT_DELIVERY,
): string {
  if (packs <= 0 || packs >= settings.freeFromPacks) return "";
  const needed = settings.freeFromPacks - packs;
  if (needed > 1) return `${needed} more packs and delivery is free.`;
  if (cheapestInStockPaise === null) return "One more pack and delivery is free.";
  const now = subtotalPaise + settings.deliveryFeePaise;
  const after = subtotalPaise + cheapestInStockPaise;
  return `One more pack and delivery is free. With a ${formatRupees(cheapestInStockPaise)} pack your total goes from ${formatRupees(now)} to ${formatRupees(after)}.`;
}

export function quote(
  lines: PricedLine[],
  cheapestInStockPaise: number | null,
  settings: DeliverySettings = DEFAULT_DELIVERY,
): Quote {
  const priced = lines
    .filter((line) => line.quantity > 0)
    .map((line) => ({ ...line, amountPaise: line.unitPricePaise * line.quantity }));
  const packs = priced.reduce((sum, line) => sum + line.quantity, 0);
  const subtotalPaise = priced.reduce((sum, line) => sum + line.amountPaise, 0);
  const delivery = deliveryFor(packs, settings);
  const totalPaise = subtotalPaise + (delivery.kind === "fee" ? delivery.amountPaise : 0);
  return {
    lines: priced,
    packs,
    subtotalPaise,
    delivery,
    totalPaise,
    nudge: freeDeliveryNudge(packs, subtotalPaise, cheapestInStockPaise, settings),
  };
}

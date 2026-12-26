// Keeps the cart in localStorage so it survives a refresh or a closed tab
// (the live site used sessionStorage, which loses it when the tab closes).
// Only SKUs and quantities are stored; prices always come from the server.

import { MAX_QUANTITY_PER_LINE } from "../../shared/pricing";

export type Cart = Record<string, number>;

const KEY = "shree.cart.v1";
const SKU = /^[a-z0-9-]{1,40}$/;

/** Accepts only well-formed entries; anything else is dropped. */
export function parseCart(raw: string | null): Cart {
  if (!raw) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
  const cart: Cart = {};
  for (const [sku, qty] of Object.entries(data)) {
    if (SKU.test(sku) && Number.isInteger(qty) && (qty as number) > 0) {
      cart[sku] = Math.min(qty as number, MAX_QUANTITY_PER_LINE);
    }
  }
  return cart;
}

export function loadCart(): Cart {
  try {
    return parseCart(window.localStorage.getItem(KEY));
  } catch {
    return {}; // storage blocked (private mode, settings)
  }
}

const TOGETHER = "shree.together.v1";

/** The packs the discovery pack put in the cart, so that undoing it after a refresh takes out only those. */
export function loadTogether(): string[] {
  try {
    const kept: unknown = JSON.parse(window.sessionStorage.getItem(TOGETHER) ?? "[]");
    return Array.isArray(kept) ? kept.filter((sku): sku is string => typeof sku === "string") : [];
  } catch {
    return [];
  }
}

export function saveTogether(skus: string[]): void {
  try {
    window.sessionStorage.setItem(TOGETHER, JSON.stringify(skus));
  } catch {
    // Storage unavailable: it still works until the page is closed.
  }
}

/** Runs when another tab changes the cart. Returns a function that stops it. */
export function onCartChange(changed: (cart: Cart) => void): () => void {
  const listen = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) changed(loadCart());
  };
  window.addEventListener("storage", listen);
  return () => window.removeEventListener("storage", listen);
}

export function saveCart(cart: Cart): void {
  const kept = Object.fromEntries(Object.entries(cart).filter(([, q]) => q > 0));
  try {
    if (Object.keys(kept).length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Storage unavailable: the cart still works for this page view.
  }
}

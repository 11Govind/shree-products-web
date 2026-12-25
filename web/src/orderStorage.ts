// Remembers the details being typed and the last order, in this tab only.
import type { Customer, Receipt } from "../../shared/orders";

const DRAFT = "shree.checkout.v1";
const LAST = "shree.lastOrder.v1";
const KEY = "shree.checkoutKey.v1";
const SOURCE = "shreeSource";

function read<T>(key: string): T | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: the page still works without it.
  }
}

const EMPTY_CUSTOMER: Customer = { name: "", phone: "", addressLine1: "", addressLine2: "", city: "", state: "", pincode: "" };

export const loadDraft = (): Customer => ({ ...EMPTY_CUSTOMER, ...read<Partial<Customer>>(DRAFT) });
export const saveDraft = (customer: Customer): void => write(DRAFT, customer);

let currentKey: string | null = null;

/**
 * One key per order, kept until that order is confirmed. If a reply is lost,
 * trying again, even after leaving checkout, corrects the same order.
 */
export function checkoutKey(): string {
  currentKey ??= read<string>(KEY) ?? crypto.randomUUID();
  write(KEY, currentKey);
  return currentKey;
}

export interface LastOrder {
  receipt: Receipt;
  customer: Customer;
}
let lastOrder: LastOrder | null = null; // for browsers that block storage
export const loadLastOrder = (code: string): LastOrder | null => {
  const last = read<LastOrder>(LAST) ?? lastOrder;
  return last?.receipt?.code === code ? last : null;
};
/** Keeps the placed order for the thank-you page and forgets the form; the next order gets a new key. */
export function saveLastOrder(order: LastOrder): void {
  lastOrder = order;
  write(DRAFT, null);
  write(LAST, order);
  currentKey = null;
  write(KEY, null);
}

/** ?ref=instagram on the first page, kept for the order, as on the live site. */
export function rememberSource(): void {
  const ref = (new URLSearchParams(location.search).get("ref") ?? "").trim().toLowerCase();
  if (/^[a-z0-9_.-]{1,24}$/.test(ref)) write(SOURCE, ref);
}
export const loadSource = (): string => read<string>(SOURCE) ?? "";

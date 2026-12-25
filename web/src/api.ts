import type { DeliverySettings } from "../../shared/pricing";
import type { Customer, CustomerField, Receipt, Review, ShopText, TrackStep } from "../../shared/orders";

export interface Variant {
  sku: string;
  packLabel: string;
  weightG: number;
  pricePaise: number;
  inStock: boolean;
}

export interface Product {
  slug: string;
  name: string;
  shortName: string;
  shortDescription: string;
  ingredients: string;
  howToEnjoy: string;
  storageNote: string;
  nothingAdded: boolean;
  status: "active" | "coming_soon";
  variants: Variant[];
}

export interface Catalogue {
  products: Product[];
  delivery: DeliverySettings;
  shop: ShopText;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: Partial<Record<CustomerField, string>> = {},
  ) {
    super(message);
  }
}

/** How long to wait on a weak connection before letting the customer try again. */
const TIMEOUT_MS = 15_000;

/** Calls the API and turns every failure into a readable ApiError. */
export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal; fresh?: boolean } = {}): Promise<T> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    stop();
  }, TIMEOUT_MS);
  options.signal?.addEventListener("abort", stop);
  if (options.signal?.aborted) stop();

  let res: Response;
  let text: string;
  try {
    res = await fetch(path, {
      method: options.method ?? "GET",
      signal: controller.signal,
      cache: options.fresh ? "reload" : "default",
      headers: options.body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    text = await res.text();
  } catch (error) {
    if (options.signal?.aborted) throw error;
    if (timedOut) throw new ApiError(0, "This is taking too long. Please check your internet and try again.");
    throw new ApiError(0, "No connection. Please check your internet and try again.");
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", stop);
  }
  const data = parse(text) as (T & { error?: string; fields?: Partial<Record<CustomerField, string>> }) | null;
  if (!res.ok || data === null) throw new ApiError(res.status, data?.error ?? "Something went wrong. Please try again.", data?.fields);
  return data;
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const fetchCatalogue = (signal?: AbortSignal, fresh = false): Promise<Catalogue> => api("/api/products", { signal, fresh });

export interface PlaceOrder {
  clientKey: string;
  lines: Array<{ sku: string; quantity: number }>;
  customer: Customer;
  expectedTotalPaise: number;
  source: string;
}
export const placeOrder = (body: PlaceOrder): Promise<{ order: Receipt }> => api("/api/orders", { method: "POST", body });

export interface Tracking {
  order: Receipt;
  confirmed: boolean;
  canCancel: boolean;
  city: string;
  pincode: string;
  trackingNumber: string | null;
  closedAt: string | null;
  steps: Array<{ step: TrackStep; done: boolean; at: string | null }>;
  /** Fruits in a delivered order, for reviews. */
  reviewable: Array<{ slug: string; name: string; reviewed: boolean }>;
}
export const trackOrder = (code: string, phone: string): Promise<Tracking> => api("/api/orders/track", { method: "POST", body: { code, phone } });
export const cancelOrder = (code: string, phone: string): Promise<Tracking> => api("/api/orders/cancel", { method: "POST", body: { code, phone } });

export interface NewReview {
  code: string;
  phone: string;
  slug: string;
  rating: number;
  text: string;
  firstName: string;
}
export const sendReview = (body: NewReview): Promise<Tracking> => api("/api/reviews", { method: "POST", body });
export const fetchReviews = (signal?: AbortSignal): Promise<{ reviews: Review[] }> => api("/api/reviews", { signal });

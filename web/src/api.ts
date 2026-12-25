import type { DeliverySettings } from "../../shared/pricing";
import type { Customer, CustomerField, OrderStatus, Receipt } from "../../shared/orders";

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

/** Calls the API and turns every failure into a readable ApiError. */
export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal; fresh?: boolean } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? "GET",
      signal: options.signal,
      cache: options.fresh ? "reload" : "default",
      headers: options.body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(0, "No connection. Please check your internet and try again.");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string; fields?: Partial<Record<CustomerField, string>> }) | null;
  if (!res.ok || data === null) throw new ApiError(res.status, data?.error ?? "Something went wrong. Please try again.", data?.fields);
  return data;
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
  city: string;
  pincode: string;
  trackingNumber: string | null;
  closedAt: string | null;
  steps: Array<{ status: OrderStatus; done: boolean; at: string | null }>;
}
export const trackOrder = (code: string, phone: string): Promise<Tracking> => api("/api/orders/track", { method: "POST", body: { code, phone } });

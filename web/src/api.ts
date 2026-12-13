import type { DeliverySettings } from "../../shared/pricing";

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
  nothingAdded: boolean;
  status: "active" | "coming_soon";
  variants: Variant[];
}

export interface Catalogue {
  products: Product[];
  delivery: DeliverySettings;
}

export async function fetchCatalogue(signal?: AbortSignal): Promise<Catalogue> {
  const res = await fetch("/api/products", { signal, headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Could not load products (${res.status})`);
  return (await res.json()) as Catalogue;
}

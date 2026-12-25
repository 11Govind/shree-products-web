// What the Worker sends about the fruits, and the sentences built from it.
import type { ShopText } from "./orders";
import { formatRupees, type DeliverySettings } from "./pricing";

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

export interface Pack {
  product: Product;
  variant: Variant;
}

/** Everything that can be shown for sale, sold out or not. */
export const packsOf = ({ products }: Catalogue): Pack[] =>
  products.filter((p) => p.status === "active").flatMap((product) => product.variants.map((variant) => ({ product, variant })));

/** "Banana ₹120 (100 g), Pineapple ₹160 (100 g)" */
export const priceList = (packs: Pack[]): string =>
  packs.map(({ product, variant }) => `${product.shortName} ${formatRupees(variant.pricePaise)} (${variant.packLabel})`).join(", ");

export const deliveryRule = ({ deliveryFeePaise, freeFromPacks }: DeliverySettings): string =>
  `Delivery by India Post is ${formatRupees(deliveryFeePaise)}. Free when you order ${freeFromPacks} packs or more.`;

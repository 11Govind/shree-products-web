// Products and cart, shared by every shop page.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MAX_QUANTITY_PER_LINE, quote, type PricedLine, type Quote } from "../../shared/pricing";
import { ApiError, fetchCatalogue, type Catalogue, type Product, type Variant } from "./api";
import { count } from "./count";
import { loadCart, onCartChange, saveCart, type Cart } from "./cartStorage";

export interface Pack {
  product: Product;
  variant: Variant;
}

interface Shop {
  catalogue: Catalogue | null;
  error: string | null;
  packs: Pack[];
  comingSoon: Product[];
  /** Names of fruits that are in the cart but cannot be bought now. */
  soldOut: string[];
  cart: Cart;
  quote: Quote | null;
  setQuantity: (sku: string, quantity: number) => void;
  addOneOfEach: () => void;
  /** Takes back what addOneOfEach put in; packs chosen before it stay. */
  cancelOneOfEach: () => void;
  emptyCart: () => void;
  reload: () => Promise<void>;
}

const ShopContext = createContext<Shop | null>(null);

export function useShop(): Shop {
  const shop = useContext(ShopContext);
  if (!shop) throw new Error("useShop outside ShopProvider");
  return shop;
}

/** The fruits and prices the Worker put inside the page, if it could. */
function fromPage(): Catalogue | null {
  try {
    return JSON.parse(document.getElementById("shop-data")?.textContent ?? "null") as Catalogue | null;
  } catch {
    return null;
  }
}

export function ShopProvider({ children }: { children: ReactNode }) {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(fromPage);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<Cart>(loadCart);

  // A cart read from storage is never written back: by then another tab may
  // have saved a newer one.
  const fromStorage = useRef(new WeakSet<Cart>([cart]));
  useEffect(() => {
    if (!fromStorage.current.has(cart)) saveCart(cart);
  }, [cart]);
  useEffect(
    () =>
      onCartChange((stored) => {
        fromStorage.current.add(stored);
        setCart(stored);
      }),
    [],
  );

  const load = useCallback(async (signal?: AbortSignal, fresh = false) => {
    try {
      setCatalogue(await fetchCatalogue(signal, fresh));
      setError(null);
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof ApiError && e.status === 0 ? e.message : "Could not load the fruits. Please try again.");
    }
  }, []);

  const missing = catalogue === null;
  useEffect(() => {
    if (!missing) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, missing]);

  const packs = useMemo(
    () => (catalogue?.products ?? []).filter((p) => p.status === "active").flatMap((product) => product.variants.map((variant) => ({ product, variant }))),
    [catalogue],
  );
  const comingSoon = useMemo(() => (catalogue?.products ?? []).filter((p) => p.status === "coming_soon"), [catalogue]);

  const soldOut = useMemo(
    () => packs.filter((p) => !p.variant.inStock && (cart[p.variant.sku] ?? 0) > 0).map((p) => p.product.name),
    [packs, cart],
  );

  const priced = useMemo(() => {
    if (!catalogue) return null;
    const available = packs.filter((p) => p.variant.inStock);
    const lines: PricedLine[] = available.map(({ product, variant }) => ({
      sku: variant.sku,
      name: product.name,
      packLabel: variant.packLabel,
      unitPricePaise: variant.pricePaise,
      quantity: cart[variant.sku] ?? 0,
    }));
    const cheapest = available.length > 0 ? Math.min(...available.map((p) => p.variant.pricePaise)) : null;
    return quote(lines, cheapest, catalogue.delivery);
  }, [catalogue, packs, cart]);

  const setQuantity = useCallback((sku: string, quantity: number) => {
    if (quantity > 0) count("add");
    setCart((c) => ({ ...c, [sku]: Math.max(0, Math.min(MAX_QUANTITY_PER_LINE, quantity)) }));
  }, []);
  // The packs the last "one of each" added. Unknown after a refresh, when
  // cancelling takes one pack of every fruit out instead.
  const addedTogether = useRef<string[] | null>(null);
  const addOneOfEach = useCallback(() => {
    count("add");
    addedTogether.current = packs.filter((p) => p.variant.inStock && !(cart[p.variant.sku] ?? 0)).map((p) => p.variant.sku);
    setCart((c) => {
      const next = { ...c };
      for (const { variant } of packs) if (variant.inStock) next[variant.sku] = Math.max(1, next[variant.sku] ?? 0);
      return next;
    });
  }, [packs, cart]);
  const cancelOneOfEach = useCallback(() => {
    const skus = addedTogether.current ?? packs.map((p) => p.variant.sku);
    addedTogether.current = null;
    setCart((c) => {
      const next = { ...c };
      for (const sku of skus) next[sku] = Math.max(0, (next[sku] ?? 0) - 1);
      return next;
    });
  }, [packs]);
  const emptyCart = useCallback(() => {
    addedTogether.current = null;
    setCart({});
  }, []);
  const reload = useCallback(() => load(undefined, true), [load]);

  const value = useMemo(
    () => ({ catalogue, error, packs, comingSoon, soldOut, cart, quote: priced, setQuantity, addOneOfEach, cancelOneOfEach, emptyCart, reload }),
    [catalogue, error, packs, comingSoon, soldOut, cart, priced, setQuantity, addOneOfEach, cancelOneOfEach, emptyCart, reload],
  );
  return <ShopContext value={value}>{children}</ShopContext>;
}

/** "Dried Chikku is sold out for now." */
export const soldOutText = (names: string[]): string => `${names.join(" and ")} ${names.length === 1 ? "is" : "are"} sold out for now.`;

export const packCount = (n: number): string => `${n} ${n === 1 ? "pack" : "packs"}`;

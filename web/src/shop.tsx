// Products and cart, shared by every shop page.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MAX_QUANTITY_PER_LINE, quote, type PricedLine, type Quote } from "../../shared/pricing";
import { packsOf, type Catalogue, type Pack, type Product } from "../../shared/catalogue";
import { ApiError, fetchCatalogue } from "./api";
import { count } from "./count";
import { loadCart, loadTogether, onCartChange, saveCart, saveTogether, type Cart } from "./cartStorage";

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
  /** Adds one pack of every fruit that is in stock and not in the cart yet. */
  addOneOfEach: () => void;
  /** The packs addOneOfEach put in that are still there. */
  together: string[];
  /** Takes those out again; packs the customer chose stay. */
  undoOneOfEach: () => void;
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

  const packs = useMemo(() => (catalogue ? packsOf(catalogue) : []), [catalogue]);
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

  const [added, setAdded] = useState<string[]>(loadTogether);
  useEffect(() => saveTogether(added), [added]);
  const together = useMemo(() => added.filter((sku) => (cart[sku] ?? 0) > 0), [added, cart]);

  const setQuantity = useCallback((sku: string, quantity: number) => {
    if (quantity > 0) count("add");
    // A pack taken out by hand and chosen again is the customer's own choice.
    else setAdded((skus) => skus.filter((x) => x !== sku));
    setCart((c) => ({ ...c, [sku]: Math.max(0, Math.min(MAX_QUANTITY_PER_LINE, quantity)) }));
  }, []);
  const addOneOfEach = useCallback(() => {
    count("add");
    const skus = packs.filter((p) => p.variant.inStock && !(cart[p.variant.sku] ?? 0)).map((p) => p.variant.sku);
    setAdded([...together, ...skus]);
    setCart((c) => ({ ...c, ...Object.fromEntries(skus.map((sku) => [sku, Math.max(1, c[sku] ?? 0)])) }));
  }, [packs, cart, together]);
  const undoOneOfEach = useCallback(() => {
    setAdded([]);
    setCart((c) => ({ ...c, ...Object.fromEntries(together.map((sku) => [sku, Math.max(0, (c[sku] ?? 0) - 1)])) }));
  }, [together]);
  const emptyCart = useCallback(() => {
    setAdded([]);
    setCart({});
  }, []);
  const reload = useCallback(() => load(undefined, true), [load]);

  const value = useMemo(
    () => ({ catalogue, error, packs, comingSoon, soldOut, cart, quote: priced, setQuantity, addOneOfEach, together, undoOneOfEach, emptyCart, reload }),
    [catalogue, error, packs, comingSoon, soldOut, cart, priced, setQuantity, addOneOfEach, together, undoOneOfEach, emptyCart, reload],
  );
  return <ShopContext value={value}>{children}</ShopContext>;
}

/** "Dried Chikku is out of stock." */
export const soldOutText = (names: string[]): string => `${names.join(" and ")} ${names.length === 1 ? "is" : "are"} out of stock.`;

export const packCount = (n: number): string => `${n} ${n === 1 ? "pack" : "packs"}`;

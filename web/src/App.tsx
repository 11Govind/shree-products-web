// Phase 0 shell: proves the React app, the Worker API, D1 and the shared
// pricing rules work together. The full design (from the approved visual
// screens) is built in phase 1.

import { useEffect, useMemo, useState } from "react";
import { formatRupees, quote, type PricedLine } from "../../shared/pricing";
import { fetchCatalogue, type Catalogue } from "./api";
import { BrandMark } from "./BrandMark";
import { loadCart, saveCart, type Cart } from "./cartStorage";

export function App() {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<Cart>(loadCart);

  useEffect(() => saveCart(cart), [cart]);

  useEffect(() => {
    const controller = new AbortController();
    fetchCatalogue(controller.signal)
      .then(setCatalogue)
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load products");
      });
    return () => controller.abort();
  }, []);

  const active = useMemo(() => catalogue?.products.filter((p) => p.status === "active") ?? [], [catalogue]);
  const comingSoon = useMemo(() => catalogue?.products.filter((p) => p.status === "coming_soon") ?? [], [catalogue]);

  const summary = useMemo(() => {
    if (!catalogue) return null;
    const lines: PricedLine[] = [];
    let cheapest: number | null = null;
    for (const product of active) {
      for (const v of product.variants) {
        if (v.inStock) cheapest = cheapest === null ? v.pricePaise : Math.min(cheapest, v.pricePaise);
        const quantity = cart[v.sku] ?? 0;
        if (quantity > 0) {
          lines.push({ sku: v.sku, name: product.name, packLabel: v.packLabel, unitPricePaise: v.pricePaise, quantity });
        }
      }
    }
    return quote(lines, cheapest, catalogue.delivery);
  }, [catalogue, cart, active]);

  const change = (sku: string, delta: number) =>
    setCart((c) => ({ ...c, [sku]: Math.max(0, Math.min(20, (c[sku] ?? 0) + delta)) }));

  return (
    <>
      <header className="bar">
        <a className="brand" href="/">
          <BrandMark />
          <span>Shree Phalamruta</span>
        </a>
      </header>

      <main className="wrap">
        <h1>Four fruits. Every ingredient listed.</h1>
        {catalogue && (
          <p className="lede">
            Delivery by India Post is {formatRupees(catalogue.delivery.deliveryFeePaise)}. Free when you order{" "}
            {catalogue.delivery.freeFromPacks} packs or more.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {!catalogue && !error && <p>Loading…</p>}

        <ul className="fruits">
          {active.map((product) =>
            product.variants.map((v) => (
              <li key={v.sku} className="fruit">
                <h2>{product.name}</h2>
                <p className="ingredients">
                  <strong>Ingredients:</strong> {product.ingredients}.{product.nothingAdded ? " Nothing added." : ""}
                </p>
                <p className="price">
                  {formatRupees(v.pricePaise)} · {v.packLabel}
                </p>
                {v.inStock ? (
                  <div className="stepper">
                    <button type="button" onClick={() => change(v.sku, -1)} aria-label={`One pack less of ${product.shortName}`}>
                      −
                    </button>
                    <output aria-live="polite">{cart[v.sku] ?? 0}</output>
                    <button type="button" onClick={() => change(v.sku, 1)} aria-label={`One more pack of ${product.shortName}`}>
                      +
                    </button>
                  </div>
                ) : (
                  <p>Out of stock</p>
                )}
              </li>
            )),
          )}
        </ul>

        {summary && summary.packs > 0 && (
          <section className="summary" aria-live="polite">
            <p>
              Subtotal ({summary.packs} {summary.packs === 1 ? "pack" : "packs"}): {formatRupees(summary.subtotalPaise)}
            </p>
            <p>
              Delivery: {summary.delivery.kind === "fee" ? formatRupees(summary.delivery.amountPaise) : "Free"}
            </p>
            <p className="total">Total: {formatRupees(summary.totalPaise)}</p>
            {summary.nudge && <p>{summary.nudge}</p>}
          </section>
        )}

        {comingSoon.length > 0 && (
          <section>
            <h2>Coming next.</h2>
            <ul>
              {comingSoon.map((p) => (
                <li key={p.slug}>
                  <strong>{p.shortName}</strong>: {p.shortDescription}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}

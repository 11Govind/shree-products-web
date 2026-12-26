import { useEffect } from "react";
import { deliveryRule } from "../../../shared/catalogue";
import { PAGES } from "../../../shared/facts";
import { formatRupees } from "../../../shared/pricing";
import { count } from "../count";
import { AddFruits, LoadState, Quantity, Thumb, Totals } from "../parts";
import { focusOn, Link } from "../router";
import { usePageTitle } from "../head";
import { packCount, useShop } from "../shop";

export function CartPage() {
  const { catalogue, packs, cart, quote, setQuantity } = useShop();
  usePageTitle(PAGES["/cart"]!.title);
  useEffect(() => count("cart"), []);
  if (!catalogue || !quote) {
    return (
      <main className="page wrap">
        <h1>Your cart</h1>
        <LoadState />
      </main>
    );
  }
  const inCart = packs.filter((p) => (cart[p.variant.sku] ?? 0) > 0);
  if (inCart.length === 0) {
    return (
      <main className="page wrap">
        <h1>Your cart is empty.</h1>
        <div className="two">
          <section aria-labelledby="start-title">
            <h2 id="start-title" className="h-small">
              Start with a pack
            </h2>
            <AddFruits />
          </section>
          <aside className="panel">
            <p>{deliveryRule(catalogue.delivery)}</p>
            <Link className="btn" href="/#fruits">
              See all the fruits
            </Link>
            <p className="muted">
              Ordered already? <Link href="/track">Track your order</Link>
            </p>
          </aside>
        </div>
      </main>
    );
  }
  const more = packs.some((p) => p.variant.inStock && !(cart[p.variant.sku] ?? 0));
  const { freeFromPacks } = catalogue.delivery;
  return (
    <main className="page wrap">
      <h1>Your cart</h1>
      <div className="two">
        <div>
          {quote.packs > 0 && (
            <div className="meter">
              <p>{quote.packs >= freeFromPacks ? "Delivery is free on this order." : quote.nudge}</p>
              <progress max={freeFromPacks} value={Math.min(quote.packs, freeFromPacks)} aria-label={`${packCount(quote.packs)} of ${freeFromPacks} for free delivery`} />
            </div>
          )}
          <ul className="cart-lines">
            {inCart.map(({ product, variant }) => (
              <li key={variant.sku}>
                <Thumb slug={product.slug} />
                <div>
                  <p className="cart-name">
                    <Link href={`/fruit/${product.slug}`}>{product.name}</Link>
                    <strong className="num">{variant.inStock ? formatRupees(variant.pricePaise * (cart[variant.sku] ?? 0)) : ""}</strong>
                  </p>
                  <p className="muted num">
                    {variant.packLabel}, {formatRupees(variant.pricePaise)} each
                  </p>
                  <div className="cart-qty">
                    <Quantity product={product} variant={variant} />
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => {
                        setQuantity(variant.sku, 0);
                        // This row goes away: go on from the top of the cart.
                        requestAnimationFrame(() => focusOn(document.querySelector<HTMLElement>("main h1")!));
                      }}
                    >
                      Remove<span className="sr"> {product.shortName}</span>
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {more && (
            <section aria-labelledby="add-title">
              <h2 id="add-title" className="h-small">
                {quote.packs < freeFromPacks ? "Add another fruit" : "Also available"}
              </h2>
              <AddFruits />
            </section>
          )}
        </div>
        <aside className="panel" aria-label="Order total">
          {quote.packs > 0 ? (
            <>
              <Totals quote={quote} />
              <Link className="btn btn-wide" href="/checkout">
                {`Checkout, ${formatRupees(quote.totalPaise)}`}
              </Link>
              <p className="muted">Nothing to pay now. We confirm on WhatsApp, then you pay by UPI.</p>
            </>
          ) : (
            <p>Everything in your cart is out of stock.</p>
          )}
        </aside>
      </div>
    </main>
  );
}

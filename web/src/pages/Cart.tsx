import { useEffect } from "react";
import { PAGES } from "../../../shared/facts";
import { formatRupees } from "../../../shared/pricing";
import { count } from "../count";
import { LoadState, Quantity, Thumb, Totals } from "../parts";
import { Link, usePageTitle } from "../router";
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
      <main className="page wrap narrow">
        <h1>Your cart is empty.</h1>
        <p className="lede">Choose a fruit and it will show up here.</p>
        <Link className="btn" href="/#fruits">
          Choose your packs
        </Link>
      </main>
    );
  }
  const suggestions = packs.filter((p) => p.variant.inStock && !(cart[p.variant.sku] ?? 0));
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
                    <button type="button" className="text-link" onClick={() => setQuantity(variant.sku, 0)}>
                      Remove<span className="sr"> {product.shortName}</span>
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {suggestions.length > 0 && (
            <section aria-labelledby="add-title">
              <h2 id="add-title" className="h-small">
                {quote.packs < freeFromPacks ? "Add another fruit" : "Also available"}
              </h2>
              <ul className="suggest">
                {suggestions.map(({ product, variant }) => (
                  <li key={variant.sku}>
                    <Thumb slug={product.slug} />
                    <span>
                      <strong>{product.shortName}</strong>
                      <br />
                      <span className="muted num">
                        {formatRupees(variant.pricePaise)} for {variant.packLabel}
                      </span>
                    </span>
                    <button type="button" className="btn btn-small" onClick={() => setQuantity(variant.sku, 1)}>
                      Add<span className="sr"> {product.shortName}</span>
                    </button>
                  </li>
                ))}
              </ul>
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

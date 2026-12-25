import { formatRupees } from "../../../shared/pricing";
import { FruitPhoto, isPackPhoto, LoadState, Quantity, Totals } from "../parts";
import { Link } from "../router";
import { packCount, useShop } from "../shop";

export function CartPage() {
  const { catalogue, packs, cart, quote, setQuantity } = useShop();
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
          <div className="meter">
            <p>{quote.packs >= freeFromPacks ? "Delivery is free on this order." : quote.nudge}</p>
            <progress max={freeFromPacks} value={Math.min(quote.packs, freeFromPacks)} aria-label={`${packCount(quote.packs)} of ${freeFromPacks} for free delivery`} />
          </div>
          <ul className="cart-lines">
            {inCart.map(({ product, variant }) => (
              <li key={variant.sku}>
                <span className={`thumb${isPackPhoto(product.slug) ? " thumb-pack" : ""}`}>
                  <FruitPhoto slug={product.slug} sizes="120px" thumb />
                </span>
                <div>
                  <p className="cart-name">
                    <Link href={`/fruit/${product.slug}`}>{product.name}</Link>
                    <strong className="num">{variant.inStock ? formatRupees(variant.pricePaise * (cart[variant.sku] ?? 0)) : ""}</strong>
                  </p>
                  <p className="muted num">
                    {variant.packLabel} · {formatRupees(variant.pricePaise)} each
                  </p>
                  <div className="cart-qty">
                    <Quantity product={product} variant={variant} />
                    <button type="button" className="text-link" aria-label={`Remove ${product.shortName}`} onClick={() => setQuantity(variant.sku, 0)}>
                      Remove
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
                    <span className={`thumb${isPackPhoto(product.slug) ? " thumb-pack" : ""}`}>
                      <FruitPhoto slug={product.slug} sizes="80px" thumb />
                    </span>
                    <span>
                      <strong>{product.shortName}</strong>
                      <br />
                      <span className="muted num">
                        {formatRupees(variant.pricePaise)} · {variant.packLabel}
                      </span>
                    </span>
                    <button type="button" className="btn btn-small" aria-label={`Add ${product.shortName} to order`} onClick={() => setQuantity(variant.sku, 1)}>
                      Add
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside className="panel" aria-label="Order total">
          <Totals quote={quote} />
          {quote.packs > 0 ? (
            <Link className="btn btn-wide" href="/checkout">
              Checkout · {formatRupees(quote.totalPaise)}
            </Link>
          ) : (
            <p>Everything in your cart is sold out for now.</p>
          )}
          <p className="muted">Nothing to pay now. We confirm on WhatsApp, then you pay by UPI.</p>
        </aside>
      </div>
    </main>
  );
}

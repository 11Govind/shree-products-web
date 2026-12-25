// Pieces used on more than one page.
import { useRef, type ReactNode } from "react";
import { formatRupees, MAX_QUANTITY_PER_LINE, type Quote } from "../../shared/pricing";
import { waLink, type OrderLine } from "../../shared/orders";
import { BrandMark } from "./BrandMark";
import { FSSAI, INSTAGRAM, MESSAGES, PHOTO_BASE, PHOTOS, WHATSAPP } from "./content";
import { Link } from "./router";
import { packCount, useShop, type Pack } from "./shop";

export function VegMark() {
  return (
    <svg className="veg" role="img" aria-label="Vegetarian" viewBox="0 0 24 24">
      <rect x="1.5" y="1.5" width="21" height="21" fill="#fff" stroke="#0A7A34" strokeWidth="3" />
      <circle cx="12" cy="12" r="5.5" fill="#0A7A34" />
    </svg>
  );
}

export function WhatsApp({ text, className, children }: { text: string; className: string; children: ReactNode }) {
  return (
    <a className={className} href={waLink(WHATSAPP, text)} target="_blank" rel="noopener">
      {children}
    </a>
  );
}

export function FruitPhoto({ slug, sizes, thumb = false, eager = false }: { slug: string; sizes: string; thumb?: boolean; eager?: boolean }) {
  const photo = PHOTOS[slug];
  if (!photo) return null;
  const file = photo.pack ? "chikku-pack" : photo.key;
  const large = !photo.pack && !thumb;
  const set = (ext: string) => `${PHOTO_BASE}/${file}-800.${ext} 800w${large ? `, ${PHOTO_BASE}/${file}-1600.${ext} 1600w` : ""}`;
  return (
    <picture>
      <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
      <img
        src={`${PHOTO_BASE}/${file}-800.jpg`}
        srcSet={set("jpg")}
        sizes={sizes}
        alt={thumb ? "" : photo.alt}
        width={photo.pack ? 800 : 1600}
        height={photo.pack ? 1078 : 1066}
        loading={eager ? "eager" : "lazy"}
      />
    </picture>
  );
}

export const isPackPhoto = (slug: string): boolean => PHOTOS[slug]?.pack === true;
export const fruitColour = (slug: string): string => `fruit-${PHOTOS[slug]?.key ?? "banana"}`;

/** The small square photo beside a fruit's name. */
export function Thumb({ slug, sizes }: { slug: string; sizes: string }) {
  return (
    <span className={`thumb${isPackPhoto(slug) ? " thumb-pack" : ""}`}>
      <FruitPhoto slug={slug} sizes={sizes} thumb />
    </span>
  );
}

export function PackFacts({ product, variant }: Pack) {
  return (
    <dl className="pack">
      <div>
        <dt>On the pack</dt>
        <dd className="pack-name">{product.name}</dd>
      </div>
      <div>
        <dt>Net weight</dt>
        <dd className="pack-v num">{variant.packLabel}</dd>
      </div>
      <div>
        <dt>Price</dt>
        <dd className="num">{formatRupees(variant.pricePaise)}</dd>
      </div>
    </dl>
  );
}

/** "Add to order", then − 2 packs +, as on the live site. */
export function Quantity({ product, variant }: Pack) {
  const { cart, setQuantity } = useShop();
  const plus = useRef<HTMLButtonElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const n = cart[variant.sku] ?? 0;
  if (!variant.inStock) return <p className="soldout">Sold out for now.</p>;

  // Keep keyboard focus on the control that replaces the one just used.
  const change = (to: number) => {
    setQuantity(variant.sku, to);
    if (n === 0) requestAnimationFrame(() => plus.current?.focus({ preventScroll: true }));
    if (to === 0) requestAnimationFrame(() => add.current?.focus({ preventScroll: true }));
  };
  if (n === 0) {
    return (
      <button ref={add} type="button" className="btn qty-add" aria-label={`Add ${product.shortName} to order`} onClick={() => change(1)}>
        Add to order
      </button>
    );
  }
  return (
    <div>
      <div className="qty-step" role="group" aria-label={`${product.shortName} packs in your order`}>
        <button type="button" className="qty-btn" aria-label={`One pack less of ${product.shortName}`} onClick={() => change(n - 1)} />
        <output className="qty-n num">{packCount(n)}</output>
        <button
          ref={plus}
          type="button"
          className="qty-btn qty-plus"
          aria-label={`One more pack of ${product.shortName}`}
          disabled={n >= MAX_QUANTITY_PER_LINE}
          onClick={() => change(n + 1)}
        />
      </div>
      {n >= MAX_QUANTITY_PER_LINE && (
        <p className="qty-max">
          {MAX_QUANTITY_PER_LINE} packs is the most per order. For more,{" "}
          <Link className="text-link" href="/#bulk">
            ask about a bulk order
          </Link>
          .
        </p>
      )}
    </div>
  );
}

/** "2 × Dried Banana (Sukeli), 100 g   ₹240", one row per pack, then any extra rows. */
export function OrderLines({ lines, children }: { lines: OrderLine[]; children?: ReactNode }) {
  return (
    <ul className="summary-lines">
      {lines.map((line) => (
        <li key={line.sku}>
          <span>
            {line.quantity} × {line.name}, {line.packLabel}
          </span>
          <span className="num">{formatRupees(line.unitPricePaise * line.quantity)}</span>
        </li>
      ))}
      {children}
    </ul>
  );
}

/** An error message read out as soon as it appears. Shows nothing when empty. */
export function Problem({ children }: { children: string }) {
  if (!children) return null;
  return (
    <p className="problem" role="alert">
      {children}
    </p>
  );
}

export function Totals({ quote }: { quote: Quote }) {
  return (
    <dl className="totals">
      <div>
        <dt>Subtotal, {packCount(quote.packs)}</dt>
        <dd className="num">{formatRupees(quote.subtotalPaise)}</dd>
      </div>
      <div>
        <dt>Delivery by India Post</dt>
        <dd className="num">{quote.delivery.kind === "fee" ? formatRupees(quote.delivery.amountPaise) : "Free"}</dd>
      </div>
      <div className="totals-total">
        <dt>Total</dt>
        <dd className="num">{formatRupees(quote.totalPaise)}</dd>
      </div>
    </dl>
  );
}

export function Header() {
  const { quote } = useShop();
  const n = quote?.packs ?? 0;
  return (
    <header className="bar">
      <div className="bar-inner">
        <Link href="/" className="brand" aria-label="Shree Phalamrtha, home">
          <BrandMark />
          <span>Shree Phalamrtha</span>
        </Link>
        <nav className="bar-links" aria-label="Sections">
          <Link href="/#fruits">Fruits</Link>
          <Link href="/#made">How it's made</Link>
          <Link href="/#bulk">Bulk orders</Link>
          <Link href="/#questions">Questions</Link>
          <Link href="/track">Track order</Link>
        </nav>
        <Link className="btn btn-small" href={n > 0 ? "/cart" : "/#fruits"} aria-label={n > 0 ? `Cart, ${packCount(n)}` : "Order"}>
          {n > 0 ? `Cart · ${n}` : "Order"}
        </Link>
      </div>
    </header>
  );
}

export function OrderBar() {
  const { quote } = useShop();
  if (!quote || quote.packs === 0) return null;
  return (
    <div className="orderbar">
      <p className="orderbar-sum num" aria-live="polite">
        {packCount(quote.packs)} · {formatRupees(quote.subtotalPaise)}
      </p>
      <Link href="/cart" className="btn btn-invert btn-small">
        View cart and order
      </Link>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-inner">
        <div className="brand">
          <BrandMark size={30} />
          <span>Shree Phalamrtha</span>
        </div>
        <address className="footer-facts">
          Made and sold by Shree Products
          <br />
          Anneramnkeri, Salkod Post, Honnavar
          <br />
          Uttara Kannada, Karnataka 581334
          <br />
          FSSAI No. <span className="num">{FSSAI}</span>
        </address>
        <p className="footer-links">
          <a href={INSTAGRAM} target="_blank" rel="noopener">
            Instagram @_shree_products
          </a>
          <WhatsApp className="" text={MESSAGES.order}>
            WhatsApp
          </WhatsApp>
          <Link href="/track">Track an order</Link>
          <Link href="/#bulk">Bulk orders</Link>
        </p>
        <p className="footer-copy">© Shree Products</p>
      </div>
    </footer>
  );
}

export function LoadState() {
  const { catalogue, error, reload } = useShop();
  if (error && !catalogue) {
    return (
      <div className="load-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn" onClick={() => void reload()}>
          Try again
        </button>
      </div>
    );
  }
  return catalogue ? null : <p className="lede">Loading the fruits…</p>;
}
